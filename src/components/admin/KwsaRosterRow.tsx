/**
 * 🤝 진흥회 신청자 한 사람 — 누르면 펼쳐진다 (2026-12-08 · docs/features/80)
 *   접힘: 이름 · 번호 · 진행 6칸(브로제이 → 링크 문자 → 앱 가입 → 얼굴 출석 → 출입문 사진 → MOU 용품)
 *   펼침: 칸마다 말로 + 브로제이 3개월 등록(로봇) · MOU 용품 결제의 브로제이 자동 입력 상태(문서 82 로봇) + 단추(링크 보내기 · 글 복사 · 자동 · 빼기)
 *   왼쪽 동그라미 = 코치 확인 사진(누르면 크게) · 펼치면 「여기서 찍기」(지도자 홈 사진 창 그대로) · 「사진 부탁 보내기」(앱 알림)
 *   (2026-12-10 대표님 「진행회 회원 목록에 업로드한 사진도 확인할수있게」 — 얼굴 출석 등록은 사진을 남기지 않는다)
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { BellRing, Camera, ChevronDown, Copy, Loader2, Send, UserRound } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { BROJ_RUN_TIMES, brojEntryView, brojWhen, type BrojTone } from "@/lib/brojEntry";
import { KWSA_ROSTER_KEY, type KwsaAction } from "@/services/kwsaRosterService";
import LeaderPhotoSheet from "@/components/leader/LeaderPhotoSheet";
import {
  KWSA_BRANCH, buildLinkSms, canAskPhoto, canRemove, canSend, fmtPhone, koDate, mouNeedsDesk, programEnd, sendWhenKo, shortDate,
  type KwsaMou, type KwsaPhoto, type KwsaRow,
} from "../../../supabase/functions/_shared/kwsaLink.ts";

/** 옛 서버 답(사진 칸 없음)이어도 깨지지 않게 */
const NO_PHOTO: KwsaPhoto = { member: null, path: null, by: null, at: null, asked_at: null };
const photoOf = (r: KwsaRow): KwsaPhoto => r.photo ?? NO_PHOTO;

const TONE: Record<BrojTone, string> = {
  ok: "border-primary/30 bg-primary/10 text-primary",
  wait: "border-border bg-secondary text-muted-foreground",
  warn: "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-400",
  bad: "border-destructive/30 bg-destructive/10 text-destructive",
  muted: "border-border bg-transparent text-muted-foreground",
};
const TEXT: Record<BrojTone, string> = {
  ok: "text-primary",
  wait: "text-muted-foreground",
  warn: "text-amber-600",
  bad: "text-destructive",
  muted: "text-muted-foreground",
};

type Step = { key: string; label: string; tone: BrojTone; detail: string };
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const mouView = (m: KwsaMou) => brojEntryView(m.broj, { status: m.status, branch: KWSA_BRANCH, paidAt: m.paid_at });

/** 153OS 에 아직 없을 때 — 로봇(브로제이 자동 입력 · 매일 07:12 · 23:12)의 3개월 등록 결과 */
function regStep(r: KwsaRow): Step {
  const g = r.reg;
  const sync = "밤 0:05 동기화 뒤 앱 계정이 생기고 다음 날 아침 가입 링크 문자가 가요";
  if (g?.status === "done") return { key: "broj", label: "브로제이 넣음 · 연결 대기", tone: "wait", detail: `브로제이 3개월 등록 끝${g.at ? ` · ${brojWhen(g.at)}` : ""} — ${sync}${g.note ? ` (${g.note})` : ""}` };
  if (g?.status === "skipped") return { key: "broj", label: "브로제이에 이미 있음", tone: "wait", detail: `브로제이에 같은 등록이 있어서 건너뜀 — ${sync}${g.note ? ` (${g.note})` : ""}` };
  if (g?.status === "desk") return { key: "broj", label: "브로제이 · 데스크 확인", tone: "warn", detail: `로봇이 넣지 않았어요: ${g.note ?? "이유 모름"} — 데스크에서 넣고 아래 단추를 눌러 주세요` };
  if (g?.status === "failed") {
    return g.attempts >= 3
      ? { key: "broj", label: "브로제이 3번 실패", tone: "bad", detail: `로봇이 3번 실패했어요: ${g.note ?? ""} — 데스크에서 넣고 아래 단추를 눌러 주세요` }
      : { key: "broj", label: `브로제이 다시 시도 중 (${g.attempts}/3)`, tone: "warn", detail: `다음 회차(${BROJ_RUN_TIMES})에 다시 넣어요: ${g.note ?? ""}` };
  }
  if (!r.gender) return { key: "broj", label: "브로제이 · 성별 필요", tone: "warn", detail: "브로제이 등록에 성별이 필요해요 — 명단에서 빼고 성별을 골라 다시 넣어 주세요" };
  return { key: "broj", label: "브로제이 등록 대기", tone: "wait", detail: `매일 ${BROJ_RUN_TIMES} 로봇이 브로제이에 3개월 등록을 넣어요(계좌이체 162,000원)` };
}

export function rowSteps(r: KwsaRow): Step[] {
  const s: Step[] = [];
  if (r.broj === "ok") {
    s.push(r.covered
      ? { key: "broj", label: "브로제이 ✓", tone: "ok", detail: `브로제이 등록 · 앱 수강권 ~${r.membership_end ? shortDate(r.membership_end) : ""}` }
      : { key: "broj", label: "브로제이 · 기간 확인", tone: "warn", detail: `앱 계정은 있는데 수강권 끝 날짜가 ${r.membership_end ?? "없음"} — 브로제이 3개월 등록을 확인해 주세요` });
  } else if (r.broj === "os") {
    s.push({ key: "broj", label: "브로제이 · 연결 중", tone: "wait", detail: "브로제이 등록을 받았어요 · 앱 계정 만드는 중(30분 안)" });
  } else {
    s.push(regStep(r));
  }

  const n = r.link_send_count > 1 ? ` (${r.link_send_count}번째)` : "";
  if (r.link_status === "sent") s.push({ key: "link", label: "링크 ✓", tone: "ok", detail: `가입 링크 문자 보냄 · ${r.link_sent_at ? brojWhen(r.link_sent_at) : ""}${n}` });
  else if (r.link_status === "queued") s.push({ key: "link", label: "링크 보내는 중", tone: "wait", detail: `가입 링크 문자 예약${r.link_sched_at ? ` · ${sendWhenKo(new Date(r.link_sched_at), new Date())} 가요` : ""}${n}` });
  else if (r.link_status === "failed") s.push({ key: "link", label: "링크 실패", tone: "bad", detail: `문자 실패 · ${r.link_error ?? "이유 모름"} — 번호를 확인하고 다시 보내 주세요` });
  else if (r.link_status === "cancelled") s.push({ key: "link", label: "링크 취소", tone: "muted", detail: "예약했던 문자가 취소됐어요" });
  else if (r.auto_send) s.push({ key: "link", label: "링크 자동 대기", tone: "wait", detail: "브로제이 등록이 앱에 연결되면 가입 링크 문자가 자동으로 가요(8~21시)" });
  else s.push({ key: "link", label: "링크 아직", tone: "muted", detail: "자동 보내기 꺼짐 — 아래 단추로 보내 주세요" });

  s.push(r.joined
    ? { key: "join", label: "가입 ✓", tone: "ok", detail: "앱 가입 끝" }
    : { key: "join", label: "가입 전", tone: "muted", detail: "아직 앱에 가입하지 않았어요" });
  s.push(r.face
    ? { key: "face", label: "얼굴 ✓", tone: "ok", detail: "얼굴 출석 사진 등록 끝" }
    : { key: "face", label: "얼굴 전", tone: "muted", detail: "얼굴 출석 사진을 아직 올리지 않았어요" });
  const door: Record<KwsaRow["door"], Step> = {
    done: { key: "door", label: "출입문 ✓", tone: "ok", detail: "출입문(브로제이) 얼굴 사진 등록 끝" },
    received: { key: "door", label: "출입문 사진 받음", tone: "wait", detail: `사진을 받았어요 · 다음 회차(${BROJ_RUN_TIMES})에 브로제이에 올려요` },
    withdraw: { key: "door", label: "출입문 삭제 요청", tone: "warn", detail: "회원이 출입문 사진 삭제를 요청했어요" },
    none: { key: "door", label: "출입문 전", tone: "muted", detail: "출입문 얼굴 사진을 아직 보내지 않았어요" },
  };
  s.push(door[r.door]);

  const ph = photoOf(r);
  s.push(ph.path
    ? {
        key: "photo", label: "사진 ✓", tone: "ok",
        detail: `회원 확인 사진 있음 · ${ph.by === "self" ? "회원님이 직접 남김" : "데스크에서 찍음"}${ph.at ? ` · ${brojWhen(ph.at)}` : ""}`,
      }
    : {
        key: "photo", label: "사진 없음", tone: "muted",
        detail: r.face
          ? "얼굴 출석은 사진을 남기지 않아요(특징값만) — 회원 확인 사진을 따로 남겨야 여기 보여요"
          : "회원 확인 사진이 아직 없어요",
      });

  const paid = r.mou.filter((m) => m.status === "paid");
  if (r.mou.some(mouNeedsDesk)) s.push({ key: "mou", label: "용품 · 데스크 확인", tone: "warn", detail: "" });
  else if (paid.some((m) => mouView(m)?.tone === "wait")) s.push({ key: "mou", label: "용품 · 브로제이 대기", tone: "wait", detail: "" });
  else if (paid.length) s.push({ key: "mou", label: "용품 ✓", tone: "ok", detail: "" });
  else s.push({ key: "mou", label: "용품 없음", tone: "muted", detail: "MOU 용품은 고르지 않았어요(선택)" });
  return s;
}

const KwsaRosterRow = ({ row, busy, onAction, photoUrl = null }: {
  row: KwsaRow; busy: boolean; onAction: (a: KwsaAction) => void; photoUrl?: string | null;
}) => {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [shoot, setShoot] = useState(false);
  const steps = rowSteps(row);
  const end = programEnd(row.start_date);
  const ph = photoOf(row);
  const askOk = canAskPhoto({ joined: row.joined, photo: ph }, new Date());

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildLinkSms(row.name, row.start_date));
      toast.success("문자 글을 복사했어요");
    } catch {
      toast.error("복사하지 못했어요");
    }
  };

  return (
    <li className="rounded-2xl border border-border bg-card">
      <div className="flex items-start gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => (photoUrl ? setZoom(true) : setOpen(true))}
          aria-label={photoUrl ? `${row.name}님 사진 크게 보기` : `${row.name}님 사진 없음`}
          className={cn(
            "mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border bg-secondary active:scale-95",
            ph.path ? "border-primary/40" : "border-dashed border-border",
          )}
        >
          {photoUrl ? (
            <img src={photoUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : ph.path ? (
            <span className="h-full w-full animate-pulse bg-muted" aria-hidden />
          ) : (
            <UserRound className="h-6 w-6 text-muted-foreground" aria-hidden />
          )}
        </button>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-body font-black text-foreground">{row.name}</span>
            <span className="shrink-0 text-label tabular-nums text-muted-foreground">{fmtPhone(row.phone)}</span>
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
          </span>
          <span className="mt-2 flex flex-wrap gap-1">
            {steps.map((s) => (
              <span key={s.key} className={cn("rounded-full border px-2 py-0.5 text-micro font-bold", TONE[s.tone])}>{s.label}</span>
            ))}
          </span>
        </button>
      </div>

      {zoom && photoUrl && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${row.name}님 사진`}
          onClick={(e) => { e.stopPropagation(); setZoom(false); }}
          className="fixed inset-0 z-[130] flex flex-col items-center justify-center bg-black/80 p-6"
        >
          <img src={photoUrl} alt={`${row.name}님 회원 확인 사진`} className="aspect-square w-full max-w-sm rounded-3xl object-cover" />
          <p className="mt-4 text-body font-black text-white">{row.name}</p>
          <p className="mt-1 text-label text-white/70">우리 지점 지도진만 봐요 · 누르면 닫혀요</p>
        </div>,
        document.body,
      )}

      {ph.member && (
        <LeaderPhotoSheet
          open={shoot}
          onOpenChange={(v) => {
            setShoot(v);
            if (!v) void qc.invalidateQueries({ queryKey: KWSA_ROSTER_KEY });
          }}
          target={{ userId: ph.member, name: row.name, photoPath: ph.path }}
          photoUrl={photoUrl}
          layer="z-[130]"
        />
      )}

      {open && (
        <div className="space-y-3 border-t border-border px-4 pb-4 pt-3">
          <p className="text-label text-foreground">
            운동 기간 {koDate(row.start_date)} ~ {koDate(end)}
            {(row.gender || row.birth_date) && (
              <span className="block text-muted-foreground">{[row.gender, row.birth_date && `생년월일 ${row.birth_date}`].filter(Boolean).join(" · ")}</span>
            )}
            {row.note && <span className="block text-muted-foreground">메모 · {row.note}</span>}
          </p>
          <ul className="space-y-1.5">
            {steps.filter((s) => s.detail).map((s) => (
              <li key={s.key} className={cn("text-label", TEXT[s.tone])}>· {s.detail}</li>
            ))}
          </ul>

          {ph.member && (
            <div className="space-y-2 rounded-xl bg-secondary/60 p-3">
              <p className="text-label font-bold text-foreground">회원 확인 사진</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShoot(true)}
                  className="flex items-center gap-1.5 rounded-xl bg-foreground px-3 py-2 text-label font-bold text-background active:scale-95"
                >
                  <Camera className="h-4 w-4" /> {ph.path ? "다시 찍기 · 빼기" : "여기서 찍기"}
                </button>
                {!ph.path && row.joined && askOk && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onAction({ action: "photo_ask", phone: row.phone })}
                    className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-label font-bold text-foreground active:scale-95 disabled:opacity-50"
                  >
                    <BellRing className="h-4 w-4" /> {ph.asked_at ? "다시 부탁 보내기" : "사진 부탁 보내기"}
                  </button>
                )}
              </div>
              <p className="text-micro leading-relaxed text-muted-foreground">
                {ph.path
                  ? "출입문 얼굴 인식과 지도진 회원 확인에 쓰는 사진이에요. 우리 지점 지도진만 봐요."
                  : row.joined
                    ? `여기서 찍기: 회원님이 이 폰에서 동의를 읽고 누르면 바로 한 장(선릉은 출입문에도) · 사진 부탁: 회원님 앱에 알림이 가요${ph.asked_at ? ` (지난 부탁 ${brojWhen(ph.asked_at)}${askOk ? "" : " · 20시간 뒤 다시"})` : ""}`
                    : "여기서 찍기: 회원님이 이 폰에서 동의를 읽고 누르면 바로 한 장 · 앱에 가입하면 사진 부탁 알림도 보낼 수 있어요"}
              </p>
            </div>
          )}

          {row.broj === "none" && (row.reg?.status === "desk" || row.reg?.status === "failed") && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction({ action: "reg_resolve", phone: row.phone })}
              className="rounded-lg border border-border bg-card px-3 py-1.5 text-label font-bold text-foreground active:scale-95 disabled:opacity-50"
            >
              데스크가 브로제이에 3개월 등록을 넣었어요
            </button>
          )}

          {row.mou.length > 0 && (
            <div className="space-y-2 rounded-xl bg-secondary/60 p-3">
              <p className="text-label font-bold text-foreground">MOU 용품 · 브로제이 자동 입력</p>
              {row.mou.map((m) => {
                const v = mouView(m);
                return (
                  <div key={m.order_id} className="text-label">
                    <p className="text-foreground">
                      {m.name} · {won(m.amount)} · {brojWhen(m.paid_at)} 결제{m.status === "canceled" && " · 취소됨"}
                    </p>
                    {v && <p className={cn("font-bold", TEXT[v.tone])}>{v.label}</p>}
                    {v?.note && <p className="text-muted-foreground">{v.note}</p>}
                    {!v && <p className="text-muted-foreground">자동 입력 전 결제 · 데스크가 넣었는지 확인해 주세요</p>}
                    {v?.canResolve && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onAction({ action: "broj_resolve", phone: row.phone, order_id: m.order_id })}
                        className="mt-1 rounded-lg border border-border bg-card px-3 py-1.5 text-label font-bold text-foreground active:scale-95 disabled:opacity-50"
                      >
                        데스크가 브로제이에 넣었어요
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {canSend(row) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAction({ action: "send", phone: row.phone })}
                className="flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-label font-bold text-primary-foreground active:scale-95 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {row.link_status ? "다시 보내기" : "가입 링크 보내기"}
              </button>
            )}
            <button type="button" onClick={copy} className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-label font-bold text-foreground active:scale-95">
              <Copy className="h-4 w-4" /> 문자 글 복사
            </button>
            {!row.link_status && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAction({ action: "auto_send", phone: row.phone, on: !row.auto_send })}
                className="rounded-xl border border-border px-3 py-2 text-label font-bold text-foreground active:scale-95 disabled:opacity-50"
              >
                {row.auto_send ? "자동 보내기 끄기" : "자동 보내기 켜기"}
              </button>
            )}
            {canRemove(row) && (sure ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAction({ action: "remove", phone: row.phone })}
                className="rounded-xl bg-destructive px-3 py-2 text-label font-bold text-destructive-foreground active:scale-95 disabled:opacity-50"
              >
                정말 빼기
              </button>
            ) : (
              <button type="button" onClick={() => setSure(true)} className="rounded-xl px-3 py-2 text-label font-bold text-destructive active:scale-95">
                명단에서 빼기
              </button>
            ))}
          </div>
          {!canSend(row) && row.broj !== "ok" && (
            <p className="text-micro text-muted-foreground">가입 링크 문자는 브로제이 등록이 앱에 연결된 뒤에 보낼 수 있어요. 결제 없는 가입도 그때부터 돼요.</p>
          )}
        </div>
      )}
    </li>
  );
};

export default KwsaRosterRow;

/**
 * 🤝 진흥회 신청자 한 사람 — 누르면 펼쳐진다 (2026-12-08 · docs/features/80)
 *   접힘: 이름 · 번호 · 진행 6칸(브로제이 → 링크 문자 → 앱 가입 → 얼굴 출석 → 출입문 사진 → MOU 용품)
 *   펼침: 칸마다 말로 + 브로제이 3개월 등록(로봇) · MOU 용품 결제의 브로제이 자동 입력 상태(문서 82 로봇) + 단추(링크 보내기 · 글 복사 · 자동 · 빼기)
 */
import { useState } from "react";
import { ChevronDown, Copy, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { BROJ_RUN_TIMES, brojEntryView, brojWhen, type BrojTone } from "@/lib/brojEntry";
import type { KwsaAction } from "@/services/kwsaRosterService";
import {
  KWSA_BRANCH, buildLinkSms, canRemove, canSend, fmtPhone, koDate, mouNeedsDesk, osDispatchAt, programEnd, shortDate,
  type KwsaMou, type KwsaRow,
} from "../../../supabase/functions/_shared/kwsaLink.ts";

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
  else if (r.link_status === "queued") s.push({ key: "link", label: "링크 보내는 중", tone: "wait", detail: `가입 링크 문자 예약${r.link_sched_at ? ` · ${brojWhen(osDispatchAt(new Date(r.link_sched_at)).toISOString())}에 가요(문자는 매시 정각에 나가요)` : ""}${n}` });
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

  const paid = r.mou.filter((m) => m.status === "paid");
  if (r.mou.some(mouNeedsDesk)) s.push({ key: "mou", label: "용품 · 데스크 확인", tone: "warn", detail: "" });
  else if (paid.some((m) => mouView(m)?.tone === "wait")) s.push({ key: "mou", label: "용품 · 브로제이 대기", tone: "wait", detail: "" });
  else if (paid.length) s.push({ key: "mou", label: "용품 ✓", tone: "ok", detail: "" });
  else s.push({ key: "mou", label: "용품 없음", tone: "muted", detail: "MOU 용품은 고르지 않았어요(선택)" });
  return s;
}

const KwsaRosterRow = ({ row, busy, onAction }: { row: KwsaRow; busy: boolean; onAction: (a: KwsaAction) => void }) => {
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const steps = rowSteps(row);
  const end = programEnd(row.start_date);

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
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full px-4 py-3 text-left">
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

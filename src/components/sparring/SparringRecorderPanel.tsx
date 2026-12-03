/**
 * 🥊 스파링 기록 — 복싱 타이머 안 코치 · 지점장 칸 (2026-11-25 · docs/features/64-스파링-영상.md)
 *
 *   ① 스파링(두 명) · 미트(한 명 — 2026-12-01 ③) 고르기(이름 찾기도) → 사람마다 촬영 가능 / 까닭(동의서 없음 · 영상 동의 없음 · 14세 미만 · 보호자 동의 없음)
 *   ② 「경기 시작」 · 「미트 시작」 → 서버가 경기 번호(<지점 코드>-<YYMMDD>-<번호>)를 만들고 타이머가 돈다.
 *      2026-12-03 대표님 「계속 운동하거든 쉬는시간 건너뛸때도있고」 → 라운드 고르기를 뺐다: 라운드 수 없이 돌고(벨은 타이머 설정대로)
 *      「경기 끝」을 누르면 끝 · 30분이 지나면 저절로 끝(BoxingTimerSheet). 회원은 「운동 끝나고 받기」로 직접 받는다.
 *   ③ 오늘 경기 — 촬영 여부 · 노트북이 끝난 경기를 잘라 저절로 올림(도우미 1.3 · 30일 보관 · 유튜브 링크 붙이기는 뺌) · 영상 열어 「여기서 피드백」
 *   ④ 링 녹화 노트북 열쇠 — 노트북이 이 번호와 시각으로 영상을 자른다(이름은 안 받음)
 *   ⓪ 「링 카메라」 카드(RingCameraCard · 2026-12-01)는 12-02 대표님 「타이머쪽에 배치말고 따로 메뉴만들어서」 →
 *     전체 메뉴 「링 카메라」 칸(RingCameraEntry · `/missions?ringcam=1`)으로 옮겼다.
 *   서버가 권한을 본다(그 지점 코치 · 지점장 · 전체관리자). 흰 바탕 · 글씨 6단계 이름만.
 */
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Loader2, Play, Search, Video } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { keepScreenOn } from "@/features/myboxer-visualization/mindAudio";
import { filmBadge, filmBlockLine, hhmmOf, isMittMatch, seqLabel, uploadState } from "@/lib/sparringVideo";
import MittSoundRow from "./MittSoundRow";
import {
  SPARVID_KEY,
  createRecorderKey,
  endMatch,
  startMatch,
  startMitt,
  useDayMatches,
  usePickList,
  type DayMatch,
  type MatchStarted,
  type PickPerson,
} from "@/services/sparringVideoService";
import SparringVideoSheet, { type SheetVideo } from "./SparringVideoSheet";

interface Props {
  onStartMatch: (m: MatchStarted) => void;
}

/** 코치 기록 — 라운드 없이 「경기 끝」까지 · 서버 예상 끝 = 30분(끝을 못 눌렀을 때 · 타이머도 30분에 저절로 끝) */
const COACH_ROUNDS = 3;
const COACH_ROUND_SEC = 600;
export const COACH_MATCH_MAX_MIN = 30;

const useDebounced = (v: string, ms: number) => {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = window.setTimeout(() => setD(v), ms);
    return () => window.clearTimeout(t);
  }, [v, ms]);
  return d;
};

const MatchRow = ({ m, onOpen }: { m: DayMatch; onOpen: (v: SheetVideo) => void }) => {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: [...SPARVID_KEY, "day"] });
  const mitt = isMittMatch(m);
  const who = mitt ? `${m.a_name} · 미트` : `${m.a_name} vs ${m.b_name}`;
  const upload = uploadState(m);

  const doEnd = async () => {
    try {
      await endMatch(m.id);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const badge =
    m.status === "cancelled"
      ? { t: "취소", c: "bg-muted text-muted-foreground" }
      : m.status === "live"
        ? { t: "진행 중", c: "bg-primary/15 text-primary" }
        : m.film_ok
          ? { t: "🎥 촬영", c: "bg-emerald-50 text-emerald-700" }
          : { t: "촬영 안 함", c: "bg-muted text-muted-foreground" };

  return (
    <li className="rounded-2xl border border-border bg-card p-3">
      <div className="flex items-start gap-2">
        <span className="shrink-0 pt-0.5 text-body font-bold text-foreground">{seqLabel(m.seq)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-bold text-foreground">{who}</p>
          <p className="truncate text-micro text-muted-foreground">
            {hhmmOf(m.started_at)}
            {m.ended_at ? `~${hhmmOf(m.ended_at)}` : m.status === "live" ? " · 기록 중" : ""}
            {m.started_via === "after" ? " · 회원이 끝나고 받음" : ""}
            {m.holder_name ? ` · 잡아 준 ${m.holder_name}` : ""} · {m.match_code}
          </p>
          {!m.film_ok && m.status !== "cancelled" && m.film_block && (
            <p className="mt-0.5 text-micro text-amber-700">{filmBlockLine(m.film_block, m.a_name, m.b_name ?? "")}</p>
          )}
        </div>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-micro font-bold", badge.c)}>{badge.t}</span>
      </div>

      {m.status === "live" && (
        <button type="button" onClick={doEnd} className="mt-2 h-9 w-full rounded-xl bg-secondary text-label font-bold text-foreground">
          경기 끝으로 바꾸기
        </button>
      )}

      {m.film_ok && m.status !== "cancelled" && m.video_id && m.video_external_id && (
        <button
          type="button"
          onClick={() =>
            onOpen({
              video_id: m.video_id as string,
              provider: m.video_provider ?? "youtube",
              external_id: m.video_external_id as string,
              kind: mitt ? "mitt" : "sparring",
              title: m.match_code,
              recorded_at: m.started_at,
              opponent_name: who,
              names: who,
              staff_view: true,
            })
          }
          className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-primary/10 text-label font-bold text-primary active:scale-[0.99]"
        >
          <Video className="h-4 w-4" /> 영상 보고 피드백{m.comment_count > 0 ? ` · ${m.comment_count}` : ""}
        </button>
      )}

      {upload && (
        <p
          className={cn(
            "mt-2 flex items-center gap-1.5 rounded-xl px-3 py-2 text-micro",
            upload.late ? "bg-amber-50 text-amber-800" : "bg-secondary/60 text-muted-foreground",
          )}
        >
          {!upload.late && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
          {upload.text}
        </p>
      )}
    </li>
  );
};

const RecorderKeyBox = () => {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      const r = await createRecorderKey("링 녹화 노트북");
      setToken(r.token);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      toast.success("열쇠를 복사했어요");
    } catch {
      toast.error("복사하지 못했어요 · 길게 눌러 복사해 주세요");
    }
  };
  return (
    <div className="rounded-2xl border border-border bg-secondary/30 p-3">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 text-left">
        <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 text-label font-bold text-foreground">링 녹화 노트북 연결</span>
        <span className="text-micro text-muted-foreground">{open ? "접기" : "열기"}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <p className="text-label leading-relaxed text-muted-foreground">
            노트북 녹화 프로그램에 이 열쇠를 넣으면, 오늘 경기 번호와 시각을 받아 경기마다 영상을 잘라요. 회원 이름은 받지
            않아요. 촬영 안 하는 경기는 자르지 않고 원본도 지워요.
          </p>
          {token ? (
            <div className="space-y-2">
              <p className="break-all rounded-xl bg-card p-2 font-mono text-micro text-foreground">{token}</p>
              <button
                type="button"
                onClick={copy}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-foreground text-label font-bold text-background"
              >
                <Copy className="h-4 w-4" /> 복사 (지금 한 번만 보여요)
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={make}
              disabled={busy}
              className="h-10 w-full rounded-xl border border-border bg-card text-label font-bold text-foreground disabled:opacity-40"
            >
              {busy ? "만드는 중…" : "열쇠 만들기"}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const SparringRecorderPanel = ({ onStartMatch }: Props) => {
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim(), 300);
  const [picked, setPicked] = useState<PickPerson[]>([]);
  // 스파링 = 두 명 · 미트 = 회원 한 명 + 코치(2026-12-01 ③)
  const [kind, setKind] = useState<"sparring" | "mitt">("sparring");
  const need = kind === "mitt" ? 1 : 2;
  const [busy, setBusy] = useState(false);
  const [openVideo, setOpenVideo] = useState<SheetVideo | null>(null);
  const pick = usePickList(dq, true);
  const day = useDayMatches(true);

  // 링 옆 태블릿 — 고르는 동안에도 화면이 꺼지지 않게
  useEffect(() => {
    void keepScreenOn(true);
    return () => {
      void keepScreenOn(false);
    };
  }, []);

  const people = pick.data?.people ?? [];
  const matches = useMemo(() => day.data?.matches ?? [], [day.data]);
  const nextSeq = useMemo(() => (matches.length ? Math.max(...matches.map((m) => m.seq)) + 1 : 1), [matches]);
  const filmOk = picked.length === need && picked.every((p) => !p.film_block);

  const toggle = (p: PickPerson) => {
    setPicked((cur) => {
      if (cur.some((x) => x.user_id === p.user_id)) return cur.filter((x) => x.user_id !== p.user_id);
      if (need === 1) return [p];
      if (cur.length >= 2) return [cur[1], p];
      return [...cur, p];
    });
  };

  const changeKind = (k: "sparring" | "mitt") => {
    setKind(k);
    if (k === "mitt") setPicked((cur) => cur.slice(-1));
  };

  const start = async () => {
    if (picked.length !== need || busy) return;
    setBusy(true);
    try {
      const m =
        kind === "mitt"
          ? await startMitt(picked[0].user_id, COACH_ROUNDS, COACH_ROUND_SEC, 0)
          : await startMatch(picked[0].user_id, picked[1].user_id, COACH_ROUNDS, COACH_ROUND_SEC, 0);
      setPicked([]);
      setQ("");
      onStartMatch(m);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
        <p className="rounded-2xl bg-secondary/50 px-3 py-2 text-label leading-relaxed text-foreground">
          라운드는 안 정해도 돼요 · 끝나면 위 「경기 끝」을 눌러 주세요 · {COACH_MATCH_MAX_MIN}분이 지나면 저절로 끝나요
        </p>

        <div className="rounded-2xl border border-border bg-card p-3">
          <div className="mb-2 flex items-center gap-2">
            <p className="min-w-0 flex-1 text-label font-bold text-foreground">
              다음 {kind === "mitt" ? "미트" : "경기"} {seqLabel(nextSeq)}
            </p>
            <div className="grid shrink-0 grid-cols-2 gap-1 rounded-full bg-secondary p-1" role="tablist" aria-label="스파링 · 미트">
              {(
                [
                  ["sparring", "스파링"],
                  ["mitt", "미트"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={kind === k}
                  onClick={() => changeKind(k)}
                  className={cn(
                    "h-8 rounded-full px-3 text-micro font-bold transition-all",
                    kind === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {picked.length === 0 ? (
            <p className="text-label text-muted-foreground">
              {kind === "mitt" ? "아래에서 미트 받을 회원 한 명을 골라 주세요" : "아래에서 두 명을 골라 주세요"}
            </p>
          ) : (
            <div className="space-y-1">
              {picked.map((p) => {
                const b = filmBadge(p.film_block);
                return (
                  <p key={p.user_id} className="flex items-center justify-between gap-2 text-body">
                    <span className="truncate font-bold text-foreground">{p.name}</span>
                    <span className={cn("shrink-0 text-label", b.ok ? "text-emerald-700" : "text-amber-700")}>{b.label}</span>
                  </p>
                );
              })}
              {picked.length === need && !filmOk && (
                <p className="pt-1 text-micro text-muted-foreground">이 {kind === "mitt" ? "미트는" : "경기는"} 영상으로 만들지 않아요 · 원본은 7일 안에 지워요</p>
              )}
              {picked.length === need && filmOk && (
                <p className="pt-1 text-micro text-muted-foreground">끝나면 노트북이 잘라서 올려요 · {kind === "mitt" ? "회원님" : "두 회원님"} 「내 영상」에 30일</p>
              )}
            </div>
          )}
          {/* 12-02 미트 소리 · 12-03 스파링 소리 — 영상에 나온 사람과 기록한 코치님이 모두 켜면 소리 */}
          <MittSoundRow who="coach" className="mt-3" />
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="이름 찾기 (출석 안 찍은 회원)"
            className="h-11 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-body text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
        </div>

        <div>
          <p className="mb-2 text-label font-bold text-foreground">{dq ? `찾은 회원 ${people.length}` : `오늘 출석 ${people.length}`}</p>
          {pick.isLoading ? (
            <div className="h-20 animate-pulse rounded-2xl bg-muted" />
          ) : pick.isError ? (
            <p className="rounded-xl bg-muted p-3 text-label text-muted-foreground">{(pick.error as Error).message}</p>
          ) : people.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-3 text-center text-label text-muted-foreground">
              {dq ? "찾는 회원이 없어요" : "오늘 출석한 회원이 아직 없어요 · 이름으로 찾아 주세요"}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {people.map((p) => {
                const on = picked.some((x) => x.user_id === p.user_id);
                const b = filmBadge(p.film_block);
                return (
                  <button
                    key={p.user_id}
                    type="button"
                    onClick={() => toggle(p)}
                    aria-pressed={on}
                    className={cn(
                      "rounded-2xl border p-2.5 text-left transition-all active:scale-[0.98]",
                      on ? "border-primary bg-primary/10" : "border-border bg-card",
                    )}
                  >
                    <span className="block truncate text-body font-bold text-foreground">
                      {p.name}
                      {p.is_staff ? <span className="ml-1 text-micro font-medium text-muted-foreground">코치</span> : null}
                    </span>
                    <span className={cn("block truncate text-micro", b.ok ? "text-emerald-700" : "text-amber-700")}>
                      {b.label}
                    </span>
                    {p.checked_in_at && <span className="block text-micro text-muted-foreground">{hhmmOf(p.checked_in_at)} 출석</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <p className="mb-2 text-label font-bold text-foreground">오늘 경기 {matches.length}</p>
          {day.isError ? (
            <p className="rounded-xl bg-muted p-3 text-label text-muted-foreground">{(day.error as Error).message}</p>
          ) : matches.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-3 text-center text-label text-muted-foreground">
              아직 기록한 경기가 없어요
            </p>
          ) : (
            <ul className="space-y-2">
              {matches.map((m) => (
                <MatchRow key={m.id} m={m} onOpen={setOpenVideo} />
              ))}
            </ul>
          )}
        </div>

        <RecorderKeyBox />
      </div>

      <div className="border-t border-border bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3">
        <button
          type="button"
          onClick={start}
          disabled={picked.length !== need || busy}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-heading text-primary-foreground transition-all active:scale-[0.99] disabled:opacity-40"
        >
          <Play className="h-5 w-5 fill-current" />
          {busy
            ? "시작하는 중…"
            : picked.length === need
              ? `${kind === "mitt" ? "미트" : "경기"} 시작 · ${filmOk ? "🎥 촬영" : "촬영 안 함"}`
              : kind === "mitt"
                ? "한 명을 골라 주세요"
                : "두 명을 골라 주세요"}
        </button>
      </div>

      <SparringVideoSheet video={openVideo} onClose={() => setOpenVideo(null)} />
    </div>
  );
};

export default SparringRecorderPanel;

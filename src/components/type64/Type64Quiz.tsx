/**
 * 🧭 64문항 검사 (창 안에 그대로 · 2026-12-08 「회원 + 코치님 카드」) — 코치 성향 카드의 MBTI 를 검사로 정한다
 *   한 장에 한 문항 · 7칸 · 고르면 다음 · 고를 때마다 이 기기에 중간 저장(다시 열면 이어서) · 끝나면 답 믿음 확인 → 결과를 돌려준다.
 *   답 원문은 저장하지 않는다 — 돌려주는 것은 채점 결과(MBTI 네 글자 · 뒤 두 글자 · 축마다 %)뿐.
 */
import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import Scale7 from "./Scale7";
import Type64Bars from "./Type64Bars";
import { addActive, clearT64Draft, loadT64Draft, saveT64Draft } from "@/lib/type64Draft";
import { T64_ITEMS, scoreT64, t64Missing, type T64Result } from "../../../supabase/functions/_shared/type64.ts";

export default function Type64Quiz({
  draftKey,
  onDone,
  onCancel,
}: {
  draftKey: string;
  onDone: (r: T64Result) => void;
  onCancel: () => void;
}) {
  const [draft] = useState(() => loadT64Draft(draftKey));
  const [phase, setPhase] = useState<"resume" | "q" | "check">(() => (draft && Object.keys(draft.answers).length ? "resume" : "q"));
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<T64Result | null>(null);
  const meta = useRef({ startedAt: Date.now(), activeMs: 0, lastAt: Date.now() });
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const begin = (resume: boolean) => {
    if (resume && draft) {
      setAnswers(draft.answers as Record<string, number>);
      setI(Math.min(draft.i, T64_ITEMS.length - 1));
      meta.current = { startedAt: draft.startedAt, activeMs: draft.activeMs, lastAt: Date.now() };
    } else {
      clearT64Draft(draftKey);
      setAnswers({});
      setI(0);
      meta.current = { startedAt: Date.now(), activeMs: 0, lastAt: Date.now() };
    }
    setPhase("q");
  };

  const finish = (all: Record<string, number>) => {
    if (t64Missing(all).length) {
      setI(T64_ITEMS.findIndex((it) => typeof all[it.id] !== "number"));
      return;
    }
    const r = scoreT64(all, { seconds: Math.round(meta.current.activeMs / 1000), minSeconds: 110 });
    setResult(r);
    if (r.flags.length) {
      setPhase("check");
      return;
    }
    clearT64Draft(draftKey);
    onDone(r);
  };

  const pick = (v: number) => {
    const it = T64_ITEMS[i];
    const next = { ...answers, [it.id]: v };
    const now = Date.now();
    meta.current.activeMs = addActive(meta.current.activeMs, meta.current.lastAt, now);
    meta.current.lastAt = now;
    setAnswers(next);
    const ni = Math.min(i + 1, T64_ITEMS.length - 1);
    saveT64Draft(draftKey, { answers: next, i: ni, startedAt: meta.current.startedAt, savedAt: now, activeMs: meta.current.activeMs });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (i < T64_ITEMS.length - 1) setI(i + 1);
      else finish(next);
    }, 170);
  };

  if (phase === "resume" && draft) {
    const n = Object.keys(draft.answers).length;
    return (
      <div className="rounded-2xl border border-border p-4">
        <p className="text-body font-bold text-foreground">하던 검사가 있어요 · {n}/{T64_ITEMS.length}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => begin(true)} className="h-12 rounded-xl bg-primary text-body font-bold text-primary-foreground">이어서 하기</button>
          <button type="button" onClick={() => begin(false)} className="h-12 rounded-xl border border-border text-body font-bold text-foreground">처음부터</button>
        </div>
      </div>
    );
  }

  if (phase === "check" && result) {
    return (
      <div className="rounded-2xl border border-border p-4">
        <p className="text-body font-bold text-foreground">결과: {result.type64}</p>
        <div className="mt-3"><Type64Bars pct={result.pct} borderline={result.borderline} flags={result.flags} compact /></div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => begin(false)} className="h-12 rounded-xl border border-border text-body font-bold text-foreground">처음부터 다시</button>
          <button type="button" onClick={() => { clearT64Draft(draftKey); onDone(result); }} className="h-12 rounded-xl bg-primary text-body font-bold text-primary-foreground">이대로 쓰기</button>
        </div>
      </div>
    );
  }

  const it = T64_ITEMS[i];
  return (
    <div className="rounded-2xl border border-border p-4">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => (i > 0 ? setI(i - 1) : onCancel())} className="flex h-10 items-center gap-1 text-label font-bold text-muted-foreground">
          <ChevronLeft className="h-4 w-4" aria-hidden /> {i > 0 ? "이전" : "그만두기"}
        </button>
        <span className="text-label font-bold tabular-nums text-muted-foreground">{i + 1} / {T64_ITEMS.length}</span>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${((i + 1) / T64_ITEMS.length) * 100}%` }} />
      </div>
      <p className="mt-5 min-h-[3.5rem] text-title font-black leading-snug text-foreground">{it.text}</p>
      <div className="mt-4"><Scale7 value={answers[it.id]} onPick={pick} /></div>
      <p className="mt-2 text-center text-label text-muted-foreground">정답은 없어요 · 지금의 나에게 가까운 쪽으로 · 중간에 닫아도 이어서 할 수 있어요</p>
    </div>
  );
}

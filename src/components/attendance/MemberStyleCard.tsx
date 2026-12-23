/**
 * 🧭 나의 153 성향 — 내 운동 기록 카드 + 검사 창 (2026-11-25 대표님 「회원님들도 mbti 검사를 통해 …
 *    코치님들이 회원님들의 성격 성향을 빠르게 파악하여 거기에 맞게 지도할수있도록」)
 *   처음 = 초대(챔피언 머니 3,000) → 문항 한 장에 하나(고르면 다음) → 결과(유형 · 다섯 가지 성격 막대 · 코치님께 전해지는 지도법).
 *   답 원문은 나만 · 지도 카드는 우리 지점 코치님 · 대표님이 봐요. 문항 · 채점은 supabase/functions/_shared/memberStyle.ts 한 곳.
 *   판 2 (2026-12-08 대표님 「Mbti 최근나온 64가지 문항 최대한 정확하게」): 84문항(64유형 64 · 다섯 가지 성격 10 · 지도 선호 10) · 7칸
 *   · 고를 때마다 이 기기에 중간 저장(이어서 하기) · 끝나면 답 믿음 확인(어긋남 · 한 칸만 · 반반만 · 빠름 → 다시 하기 권함) · 결과 64유형 + 축마다 %.
 *   옛 판(36문항) 결과는 그대로 보여 주고 「64문항 새 검사」를 권한다.
 */
import { useKidsMode } from "@/hooks/useKidsMode";
import { MILEAGE_KEY } from "@/hooks/useMileage";
import { isStaffProfile } from "@/lib/staffDisplay";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { DmSheet } from "@/components/dm/DmParts";
import { cn } from "@/lib/utils";
import {
  BIG5_ITEMS_V2,
  BIG5_NAMES,
  PREF_ITEMS,
  STYLE_ITEM_COUNT_V2,
  STYLE_REWARD_GEMS,
  cleanStyleAnswers,
  isStyleV2,
  missingItems,
  scoreStyle,
  type Big5,
  type CoachCard,
  type StyleAnswers,
} from "../../../supabase/functions/_shared/memberStyle.ts";
import { T64_FLAG_TEXT, T64_ITEMS, scoreT64 } from "../../../supabase/functions/_shared/type64.ts";
import { makeStyleCard, useClearMemberStyle, useMemberStyleMe, useSaveMemberStyle } from "@/services/memberStyleService";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import Scale7 from "@/components/type64/Scale7";
import Type64Bars from "@/components/type64/Type64Bars";
import { addActive, clearT64Draft, loadT64Draft, saveT64Draft, t64DraftKey } from "@/lib/type64Draft";

type Step = { kind: "scale"; id: string; text: string; group: string } | { kind: "pref"; id: string; text: string; options: Array<{ v: string; label: string }> };

/** 판 2 — 64유형 64(축이 돌아가며 섞인 순서) · 다섯 가지 성격 10(7칸) · 복싱 지도 선호 10 */
const STEPS: Step[] = [
  ...T64_ITEMS.map((i) => ({ kind: "scale" as const, id: i.id, text: i.text, group: "나는 이런 사람" })),
  ...BIG5_ITEMS_V2.map((i) => ({ kind: "scale" as const, id: i.id, text: i.text, group: "나는 이런 사람" })),
  ...PREF_ITEMS.map((i) => ({ kind: "pref" as const, id: i.id, text: i.title, options: i.options })),
];
/** 84문항 전체에 이보다 짧게 쓰면 「아주 빨리 끝났어요」 */
const MIN_SECONDS = 150;

/** 처음 한 번 보상 — 성인 회원 마일리지 · 만 5~13세와 지도진 챔피언 머니 (서버 member_style_save 와 같은 기준 · 2026-12-22 대표님) */
const useStyleReward = () => {
  const { profile } = useAuth();
  const child = useKidsMode().eligible || isStaffProfile(profile);
  const n = STYLE_REWARD_GEMS.toLocaleString();
  return { child, rewardLabel: child ? `챔피언 머니 ${n}` : `마일리지 ${n}점` };
};

const Bar = ({ value }: { value: number }) => (
  <div className="h-2.5 flex-1 rounded-full bg-muted" aria-hidden>
    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(3, value))}%` }} />
  </div>
);

export function StyleResult({ answers, card, compact }: { answers: StyleAnswers; card: CoachCard | null; compact?: boolean }) {
  const s = useMemo(() => scoreStyle(cleanStyleAnswers(answers)), [answers]);
  const v2 = s.version === 2 && !!s.pct;
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-display font-black tracking-wider text-foreground">{v2 ? s.type64 : s.type16}</span>
        <span className="text-label text-muted-foreground">{v2 ? "153 성향 64유형(MBTI 방식 · 153 자체 문항)" : "153 성향 16유형(MBTI 방식)"}</span>
      </div>
      {card?.one_line && <p className="mt-1 text-heading font-bold leading-snug text-foreground">{card.one_line}</p>}
      {v2 && s.pct && (
        <div className="mt-4">
          <Type64Bars pct={s.pct} borderline={s.borderline ?? []} flags={s.flags} compact={compact} />
        </div>
      )}
      {!v2 && (
        <p className="mt-2 rounded-xl bg-muted/60 px-3 py-2 text-label text-foreground">
          64문항 새 검사가 나왔어요 — 아래 「다시 검사」로 더 정확하게 알아볼 수 있어요
        </p>
      )}
      {v2 && <p className="mt-5 text-label font-bold text-muted-foreground">다섯 가지 성격</p>}
      <ul className="mt-4 space-y-2">
        {(Object.keys(BIG5_NAMES) as Big5[]).map((f) => (
          <li key={f} className="flex items-center gap-3">
            <span className="w-24 shrink-0 text-label font-bold text-foreground">{BIG5_NAMES[f]}</span>
            <Bar value={s.big5[f]} />
          </li>
        ))}
      </ul>
      {!compact && card && (
        <div className="mt-5 rounded-2xl bg-muted/50 p-4">
          <p className="text-label font-bold text-muted-foreground">코치님께는 이렇게 전해져요</p>
          <ul className="mt-2 space-y-1.5 text-body leading-relaxed text-foreground">
            <li>· 설명: {card.teach.explain}</li>
            <li>· 교정: {card.teach.correct}</li>
            <li>· 칭찬: {card.teach.praise}</li>
            <li>· 강도: {card.teach.intensity}</li>
          </ul>
        </div>
      )}
    </div>
  );
}

function StyleSheet({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: StyleAnswers | null }) {
  const { user } = useAuth();
  const { rewardLabel } = useStyleReward();
  const draftKey = t64DraftKey("member", user?.id);
  const [draft, setDraft] = useState(() => loadT64Draft(draftKey));
  const [phase, setPhase] = useState<"intro" | "q" | "check" | "done">("intro");
  const [i, setI] = useState(0);
  // 옛 판 답은 이어 쓰지 않는다(문항이 다름) — 판 2 답만 미리 채운다
  const [answers, setAnswers] = useState<StyleAnswers>(() => (initial && isStyleV2(initial) ? initial : {}));
  const [agree, setAgree] = useState(false);
  const [card, setCard] = useState<CoachCard | null>(null);
  const [making, setMaking] = useState(false);
  const [checkFlags, setCheckFlags] = useState<string[]>([]);
  const save = useSaveMemberStyle();
  const qc = useQueryClient();
  const meta = useRef({ startedAt: Date.now(), activeMs: 0, lastAt: Date.now() });
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const start = (resume: boolean) => {
    if (resume && draft) {
      setAnswers(draft.answers);
      setI(Math.min(draft.i, STEPS.length - 1));
      meta.current = { startedAt: draft.startedAt, activeMs: draft.activeMs, lastAt: Date.now() };
    } else {
      clearT64Draft(draftKey);
      setDraft(null);
      setAnswers({});
      setI(0);
      meta.current = { startedAt: Date.now(), activeMs: 0, lastAt: Date.now() };
    }
    setPhase("q");
  };

  /** 끝 — 답 믿음을 보고(표시가 있으면 한 번 묻는다) 저장 */
  const finish = async (all: StyleAnswers, force = false) => {
    const seconds = Math.round(meta.current.activeMs / 1000);
    const t = scoreT64(all, { seconds, minSeconds: MIN_SECONDS });
    if (!force && t.flags.length) {
      setCheckFlags(t.flags);
      setPhase("check");
      return;
    }
    const clean = cleanStyleAnswers({ ...all, zs: String(seconds), ...(t.flags.length ? { zq: t.flags.join(",") } : {}) });
    const miss = missingItems(clean);
    if (miss.length) {
      toast.error("빠진 문항이 있어요");
      setI(Math.max(0, STEPS.findIndex((st) => st.id === miss[0])));
      setPhase("q");
      return;
    }
    setAnswers(clean);
    try {
      const r = await save.mutateAsync(clean);
      clearT64Draft(draftKey);
      setPhase("done");
      if (r.reward > 0 && r.currency === "mileage") void qc.invalidateQueries({ queryKey: MILEAGE_KEY });
      if (r.reward > 0) toast.success(`검사 완료! ${r.currency === "mileage" ? `마일리지 ${r.reward.toLocaleString()}점을` : `챔피언 머니 ${r.reward.toLocaleString()}을`} 받았어요`);
      setMaking(true);
      const made = await makeStyleCard();
      setMaking(false);
      if (made.ok && made.card) {
        setCard(made.card);
        qc.invalidateQueries({ queryKey: ["153style", "me", user?.id] });
      }
    } catch (e: any) {
      toast.error(e?.message || "저장하지 못했어요");
    }
  };

  const step = STEPS[i];
  const pick = (v: number | string) => {
    const next = { ...answers, [step.id]: v };
    const now = Date.now();
    meta.current.activeMs = addActive(meta.current.activeMs, meta.current.lastAt, now);
    meta.current.lastAt = now;
    setAnswers(next);
    const ni = Math.min(i + 1, STEPS.length - 1);
    saveT64Draft(draftKey, { answers: next, i: ni, startedAt: meta.current.startedAt, savedAt: now, activeMs: meta.current.activeMs });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (i < STEPS.length - 1) setI(i + 1);
      else void finish(next);
    }, step.kind === "scale" ? 170 : 0);
  };
  const draftCount = draft ? Object.keys(draft.answers).filter((k) => STEPS.some((st) => st.id === k)).length : 0;

  return (
    <DmSheet open={open} onClose={onClose} title="나의 153 성향 검사" tall backClose>
      <div className="px-5 pb-6 pt-2">
        {phase === "intro" && (
          <div>
            <p className="text-title font-black leading-snug text-foreground">나에게 맞는 지도법을 코치님께 알려 드려요</p>
            <p className="mt-2 text-body leading-relaxed text-foreground">{STYLE_ITEM_COUNT_V2}문항 · 10분 정도 걸려요. 정답은 없어요 — 지금의 나에게 가까운 쪽으로 골라 주세요.</p>
            <p className="mt-1 text-label text-muted-foreground">문항이 많을수록 결과가 정확해요 · 중간에 닫아도 이 휴대폰에서 이어서 할 수 있어요</p>
            <ul className="mt-4 space-y-1.5 text-label leading-relaxed text-foreground">
              <li className="flex gap-2"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span>고른 답은 나만 봐요 · 코치님 · 대표님은 「지도 카드」만 봐요</span></li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span>진단 · 평가가 아니에요 — 나에게 맞게 가르치는 데만 써요</span></li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span>언제든 다시 하거나 지울 수 있어요</span></li>
            </ul>
            <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-4">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
              <span className="text-body leading-snug text-foreground">
                검사 답으로 만든 지도 카드를 우리 지점 코치님이 수업에 참고하는 데 동의해요
                <span className="mt-1 block text-label text-muted-foreground">보관: 내가 지울 때까지 · 회원 탈퇴 때 파기</span>
              </span>
            </label>
            {draftCount > 0 ? (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" disabled={!agree} onClick={() => start(true)}
                  className="h-14 rounded-2xl bg-primary text-body font-bold text-primary-foreground disabled:opacity-50">
                  이어서 하기 · {draftCount}/{STEPS.length}
                </button>
                <button type="button" disabled={!agree} onClick={() => start(false)}
                  className="h-14 rounded-2xl border border-border text-body font-bold text-foreground disabled:opacity-50">
                  처음부터
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!agree}
                onClick={() => start(false)}
                className="mt-4 h-14 w-full rounded-2xl bg-primary text-body font-bold text-primary-foreground disabled:opacity-50"
              >
                {agree ? `시작하기 · 처음이면 ${rewardLabel}` : "동의하면 시작할 수 있어요"}
              </button>
            )}
          </div>
        )}

        {phase === "q" && step && (
          <div>
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => (i > 0 ? setI(i - 1) : setPhase("intro"))} className="flex h-10 items-center gap-1 text-label font-bold text-muted-foreground">
                <ChevronLeft className="h-4 w-4" aria-hidden /> 이전
              </button>
              <span className="text-label font-bold tabular-nums text-muted-foreground">{i + 1} / {STEPS.length}</span>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${((i + 1) / STEPS.length) * 100}%` }} /></div>
            <p className="mt-6 text-label font-bold text-primary">{step.kind === "scale" ? step.group : "복싱 지도 선호"}</p>
            <p className="mt-1 text-title font-black leading-snug text-foreground">{step.text}</p>
            <div className="mt-6 space-y-2">
              {step.kind === "scale"
                ? <Scale7 value={typeof answers[step.id] === "number" ? (answers[step.id] as number) : undefined} onPick={pick} disabled={save.isPending} />
                : step.options.map((o) => (
                    <button key={o.v} type="button" disabled={save.isPending} onClick={() => pick(o.v)}
                      className={cn("min-h-14 w-full rounded-2xl border px-4 py-3 text-left text-body font-bold transition-transform active:scale-[0.99]",
                        answers[step.id] === o.v ? "border-primary bg-primary/10 text-foreground" : "border-border text-foreground")}>
                      {o.label}
                    </button>
                  ))}
            </div>
            {save.isPending && <p className="mt-4 text-center text-label text-muted-foreground">저장하는 중…</p>}
          </div>
        )}

        {phase === "check" && (
          <div>
            <p className="text-title font-black leading-snug text-foreground">거의 다 됐어요 — 한 가지만 확인할게요</p>
            <ul className="mt-3 space-y-1.5 rounded-2xl bg-amber-50 p-4 text-body leading-relaxed text-amber-900">
              {checkFlags.map((f) => <li key={f}>· {T64_FLAG_TEXT[f as keyof typeof T64_FLAG_TEXT]}</li>)}
            </ul>
            <p className="mt-3 text-body leading-relaxed text-foreground">이대로면 결과가 덜 정확할 수 있어요. 천천히 다시 하면 나에게 더 맞는 지도법이 코치님께 가요.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => start(false)} className="h-14 rounded-2xl border border-border text-body font-bold text-foreground">처음부터 다시</button>
              <button type="button" disabled={save.isPending} onClick={() => void finish(answers, true)} className="h-14 rounded-2xl bg-primary text-body font-bold text-primary-foreground disabled:opacity-50">
                {save.isPending ? "저장하는 중…" : "이대로 저장"}
              </button>
            </div>
          </div>
        )}

        {phase === "done" && (
          <div>
            <p className="text-label font-bold text-primary">검사 완료</p>
            <StyleResult answers={answers} card={card} />
            {making && (
              <p className="mt-5 flex items-center gap-2 rounded-2xl bg-muted/50 p-4 text-body text-foreground">
                <Sparkles className="h-5 w-5 shrink-0 animate-pulse text-primary" aria-hidden /> 오삼코치가 코치님께 드릴 지도 카드를 만들고 있어요…
              </p>
            )}
            <button type="button" onClick={onClose} className="mt-6 h-14 w-full rounded-2xl bg-foreground text-body font-bold text-background">닫기</button>
          </div>
        )}
      </div>
    </DmSheet>
  );
}

const MemberStyleCard = () => {
  const { child, rewardLabel } = useStyleReward();
  const { data } = useMemberStyleMe();
  const clear = useClearMemberStyle();
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [params, setParams] = useSearchParams();
  const handled = useRef(false);

  // TV 2번 「체육관 공지사항」 QR(?style=1 · 2026-11-26) — 이 카드로 내려오고, 아직 검사 전이면 검사 창을 연다 (한 번만 · 주소에서 지운다)
  useEffect(() => {
    if (handled.current || !data?.available || !data.on || params.get("style") !== "1") return;
    handled.current = true;
    window.setTimeout(() => document.getElementById("member-style")?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
    if (!data.profile?.answers) setOpen(true);
    const next = new URLSearchParams(params);
    next.delete("style");
    setParams(next, { replace: true });
  }, [data, params, setParams]);

  if (!data?.available || !data.on) return null;
  const p = data.profile;

  return (
    <section id="member-style" className="scroll-mt-20 rounded-2xl border bg-card p-5">
      <h2 className="text-heading font-bold text-foreground">나의 153 성향</h2>
      {!p?.answers ? (
        <>
          <p className="mt-2 text-body leading-relaxed text-foreground">{STYLE_ITEM_COUNT_V2}문항 · 10분 검사로 나에게 맞는 지도법을 코치님께 알려 드려요.</p>
          <p className="mt-1 text-label text-muted-foreground">처음 하면 {rewardLabel} — {child ? "캐릭터 꾸미기에 써요" : "수강권 결제할 때 써요"}</p>
          <button type="button" onClick={() => setOpen(true)} className="mt-4 h-14 w-full rounded-2xl bg-primary text-body font-bold text-primary-foreground">
            성향 검사 시작하기
          </button>
        </>
      ) : (
        <>
          <div className="mt-3"><StyleResult answers={p.answers} card={p.card} /></div>
          {!p.card && <p className="mt-3 text-label text-muted-foreground">지도 카드를 만드는 중이에요 — 코치님이 열면 다시 만들어져요</p>}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setOpen(true)} className="h-12 rounded-xl border border-border text-body font-bold text-foreground">다시 검사</button>
            <button
              type="button"
              disabled={clear.isPending}
              onClick={async () => {
                if (!confirmClear) { setConfirmClear(true); setTimeout(() => setConfirmClear(false), 4000); return; }
                await clear.mutateAsync().catch((e) => toast.error(e.message));
                setConfirmClear(false);
              }}
              className="h-12 rounded-xl border border-border text-body font-bold text-muted-foreground"
            >
              {confirmClear ? "한 번 더 누르면 지워요" : "지우기"}
            </button>
          </div>
        </>
      )}
      {open && <StyleSheet open={open} onClose={() => setOpen(false)} initial={p?.answers ?? null} />}
    </section>
  );
};

export default MemberStyleCard;

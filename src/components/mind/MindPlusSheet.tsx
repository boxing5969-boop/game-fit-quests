/**
 * 🧭 마음 지도 검사 창 — 안내 · 동의 → 48문항(한 장에 하나 · 고르면 다음) → 결과
 *   회원(「나의 153 성향」 2부)과 코치님(성향 카드 2부)이 같이 쓴다. 문항 · 채점: _shared/mindPlus.ts
 */
import { useState } from "react";
import { ChevronLeft, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { DmSheet } from "@/components/dm/DmParts";
import { cn } from "@/lib/utils";
import {
  PLUS_ITEMS,
  PLUS_SCALE,
  PLUS_SECTIONS,
  cleanPlusAnswers,
  plusMissing,
  scorePlus,
  type PlusAnswers,
  type PlusScores,
} from "../../../supabase/functions/_shared/mindPlus.ts";
import { useSaveMindPlus } from "@/services/mindPlusService";
import MindPlusResult from "./MindPlusResult";

export default function MindPlusSheet({
  open,
  onClose,
  initial,
  who,
}: {
  open: boolean;
  onClose: () => void;
  initial: PlusAnswers | null;
  /** member = 지도하는 코치님 · 대표님이 봄 / coach = 대표님만 봄 */
  who: "member" | "coach";
}) {
  const [phase, setPhase] = useState<"intro" | "q" | "done">("intro");
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState<PlusAnswers>(initial ?? {});
  const [agree, setAgree] = useState(false);
  const [result, setResult] = useState<PlusScores | null>(null);
  const save = useSaveMindPlus();
  const item = PLUS_ITEMS[i];
  const sec = PLUS_SECTIONS.find((s) => s.id === item?.sec);

  const pick = async (v: number) => {
    const next = { ...answers, [item.id]: v };
    setAnswers(next);
    if (i < PLUS_ITEMS.length - 1) {
      setI(i + 1);
      return;
    }
    const clean = cleanPlusAnswers(next);
    if (plusMissing(clean).length) {
      toast.error("빠진 문항이 있어요");
      return;
    }
    const scores = scorePlus(clean);
    try {
      await save.mutateAsync({ answers: clean, scores });
      setResult(scores);
      setPhase("done");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const viewers = who === "member" ? "나를 지도하는 코치님 · 지점장님 · 대표님" : "대표님";

  return (
    <DmSheet open={open} onClose={onClose} title="마음 지도 · 성향 검사 2부" tall backClose>
      <div className="px-5 pb-6 pt-2">
        {phase === "intro" && (
          <div>
            <p className="text-title font-black leading-snug text-foreground">관계 스타일 · 운동 동기 · 힘들 때 반응 · 나의 중심</p>
            <p className="mt-2 text-body leading-relaxed text-foreground">
              48문항 · 7분 정도 걸려요. 안정형 · 불안형 · 회피형 · 혼란형 같은 관계 스타일과 에니어그램까지 한 번에 알아봐요. 정답은 없으니 지금의 나에게 가까운 쪽으로 골라 주세요.
            </p>
            <ul className="mt-4 space-y-1.5 text-label leading-relaxed text-foreground">
              <li className="flex gap-2"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span>고른 답은 나만 봐요 · {viewers}은 결과와 지도 요령만 봐요</span></li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span>진단 · 평가가 아니에요 — 나에게 맞게 {who === "member" ? "가르치는" : "피드백하는"} 데만 써요</span></li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /><span>언제든 다시 하거나 지울 수 있어요</span></li>
            </ul>
            <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-2xl border border-border p-4">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
              <span className="text-body leading-snug text-foreground">
                검사 결과를 {viewers}이 {who === "member" ? "수업" : "피드백"}에 참고하는 데 동의해요
                <span className="mt-1 block text-label text-muted-foreground">보관: 내가 지울 때까지 · 탈퇴 때 파기</span>
              </span>
            </label>
            <button
              type="button"
              disabled={!agree}
              onClick={() => {
                setPhase("q");
                setI(0);
              }}
              className="mt-4 h-14 w-full rounded-2xl bg-primary text-body font-bold text-primary-foreground disabled:opacity-50"
            >
              {agree ? "시작하기" : "동의하면 시작할 수 있어요"}
            </button>
          </div>
        )}

        {phase === "q" && item && (
          <div>
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => (i > 0 ? setI(i - 1) : setPhase("intro"))} className="flex h-10 items-center gap-1 text-label font-bold text-muted-foreground">
                <ChevronLeft className="h-4 w-4" aria-hidden /> 이전
              </button>
              <span className="text-label font-bold tabular-nums text-muted-foreground">
                {i + 1} / {PLUS_ITEMS.length}
              </span>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${((i + 1) / PLUS_ITEMS.length) * 100}%` }} />
            </div>
            <p className="mt-6 text-label font-bold text-primary">
              {sec?.name} · {sec?.lead}
            </p>
            <p className="mt-1 text-title font-black leading-snug text-foreground">{item.text}</p>
            <div className="mt-6 space-y-2">
              {PLUS_SCALE.map((label, k) => (
                <button
                  key={label}
                  type="button"
                  disabled={save.isPending}
                  onClick={() => pick(k + 1)}
                  className={cn(
                    "h-14 w-full rounded-2xl border px-4 text-left text-body font-bold transition-transform active:scale-[0.99]",
                    answers[item.id] === k + 1 ? "border-primary bg-primary/10 text-foreground" : "border-border text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {save.isPending && <p className="mt-4 text-center text-label text-muted-foreground">저장하는 중…</p>}
          </div>
        )}

        {phase === "done" && result && (
          <div>
            <p className="mb-3 text-label font-bold text-primary">검사 완료</p>
            <MindPlusResult scores={result} self />
            <button type="button" onClick={onClose} className="mt-6 h-14 w-full rounded-2xl bg-foreground text-body font-bold text-background">
              닫기
            </button>
          </div>
        )}
      </div>
    </DmSheet>
  );
}

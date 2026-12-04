/**
 * 🧭 마음 지도(성향 검사 2부) — 내 카드: 처음 = 초대 · 했으면 결과 + 다시 · 지우기
 *   회원은 「나의 153 성향」 아래, 코치님은 153 기준 「나」 칸 성향 카드 아래에 놓인다.
 */
import { useState } from "react";
import { toast } from "sonner";
import { useClearMindPlus, useMindPlusMe } from "@/services/mindPlusService";
import MindPlusSheet from "./MindPlusSheet";
import MindPlusResult from "./MindPlusResult";

export default function MindPlusEntry({ who }: { who: "member" | "coach" }) {
  const { data } = useMindPlusMe();
  const clear = useClearMindPlus();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  if (!data?.available) return null;
  const p = data.profile;
  return (
    <section className="rounded-2xl border bg-card p-5">
      <h2 className="text-heading font-bold text-foreground">마음 지도 · 성향 검사 2부</h2>
      {!p ? (
        <>
          <p className="mt-2 text-body leading-relaxed text-foreground">
            안정형 · 불안형 · 회피형 · 혼란형 관계 스타일, 운동 동기, 힘들 때 반응, 에니어그램까지 48문항 · 7분.
          </p>
          <button type="button" onClick={() => setOpen(true)} className="mt-4 h-14 w-full rounded-2xl bg-primary text-body font-bold text-primary-foreground">
            마음 지도 시작하기
          </button>
        </>
      ) : (
        <>
          <div className="mt-3">
            <MindPlusResult scores={p.scores} self />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setOpen(true)} className="h-12 rounded-xl border border-border text-body font-bold text-foreground">
              다시 검사
            </button>
            <button
              type="button"
              disabled={clear.isPending}
              onClick={async () => {
                if (!confirm) {
                  setConfirm(true);
                  setTimeout(() => setConfirm(false), 4000);
                  return;
                }
                await clear.mutateAsync().catch((e) => toast.error((e as Error).message));
                setConfirm(false);
              }}
              className="h-12 rounded-xl border border-border text-body font-bold text-muted-foreground"
            >
              {confirm ? "한 번 더 누르면 지워요" : "지우기"}
            </button>
          </div>
        </>
      )}
      {open && <MindPlusSheet open={open} onClose={() => setOpen(false)} initial={p?.answers ?? null} who={who} />}
    </section>
  );
}


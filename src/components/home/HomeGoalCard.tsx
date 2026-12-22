/**
 * 🎯 홈 「오늘의 목표」 (2026-12-22 대표님 「마이복서153에도 목표설정해줘 파트너와 미트 5라운드 연습하기 …」)
 *   체육관 TV 와 같은 오늘 목표가 먼저 나온다. 바꾸고 싶으면 목록에서 고르거나 직접 적는다 · 마치면 「다 했어요」.
 *   점수 · 보상 · 칭호 없음 — 목표만. 성인 화면(키즈는 미션 스티커). 글 · 저장 모양은 lib/dailyGoal.
 */
import { useEffect, useState } from "react";
import { Check } from "lucide-react";

import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { kstToday } from "@/lib/attendanceCheer";
import { CUSTOM_GOAL_MAX, GOAL_CHOICES, cleanGoal, goalForToday, goalKey, type MyGoalDay } from "@/lib/dailyGoal";
import { cn } from "@/lib/utils";

const read = (uid: string): MyGoalDay => {
  const now = Date.now();
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(goalKey(uid));
  } catch {
    /* 저장소가 막힌 기기 — 기본 목표 */
  }
  return goalForToday(raw, kstToday(now), now);
};

const HomeGoalCard = ({ uid }: { uid: string }) => {
  const [goal, setGoal] = useState<MyGoalDay>(() => read(uid));
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");

  // 앱을 켜 둔 채 날짜가 바뀌면 오늘 목표로 (다시 앱으로 돌아올 때)
  useEffect(() => {
    setGoal(read(uid));
    const onShow = () => {
      if (document.visibilityState === "visible") setGoal(read(uid));
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [uid]);

  const save = (next: MyGoalDay) => {
    setGoal(next);
    try {
      window.localStorage.setItem(goalKey(uid), JSON.stringify(next));
    } catch {
      /* 저장소가 막힌 기기 — 이번 화면에서만 */
    }
  };
  const pick = (text: string) => {
    save({ day: kstToday(Date.now()), text, done: false });
    setDraft("");
    setOpen(false);
  };
  const custom = cleanGoal(draft);

  return (
    <section aria-label="오늘의 목표" className="rounded-card border border-border bg-card p-5 shadow-elev-1">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-label font-bold text-primary">오늘의 목표</h2>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="-my-2 -mr-2 flex h-11 shrink-0 items-center rounded-full px-3 text-label font-bold text-muted-foreground active:bg-muted"
        >
          목표 바꾸기
        </button>
      </div>
      <p className="mt-1.5 break-keep text-title font-black leading-snug text-foreground">{goal.text}</p>
      <button
        type="button"
        aria-pressed={goal.done}
        onClick={() => save({ ...goal, day: kstToday(Date.now()), done: !goal.done })}
        className={cn(
          "mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-body font-black transition-transform active:scale-[0.98]",
          goal.done ? "bg-primary/15 text-foreground" : "bg-primary text-primary-foreground",
        )}
      >
        {goal.done && <Check className="h-5 w-5 text-primary" strokeWidth={3} aria-hidden />}
        {goal.done ? "오늘 목표를 마쳤어요" : "다 했어요"}
      </button>

      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="max-h-[90vh]">
          <DrawerHeader className="pb-2 text-left">
            <DrawerTitle className="text-heading">오늘 무엇을 연습할까요?</DrawerTitle>
            <DrawerDescription className="text-label">하나만 골라요. 내일은 새 목표로 바뀌어요.</DrawerDescription>
          </DrawerHeader>
          <div className="space-y-2 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom,0px)+16px)]">
            {GOAL_CHOICES.map((g) => {
              const on = g.text === goal.text;
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(g.text)}
                  className={cn(
                    "flex min-h-[3.25rem] w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left text-body font-bold active:scale-[0.99]",
                    on ? "border-primary bg-primary/10" : "border-border bg-card",
                  )}
                >
                  <span className="break-keep">{g.text}</span>
                  {on && <Check className="h-5 w-5 shrink-0 text-primary" strokeWidth={3} aria-hidden />}
                </button>
              );
            })}
            <form
              className="flex gap-2 pt-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (custom) pick(custom);
              }}
            >
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={CUSTOM_GOAL_MAX}
                aria-label="목표 직접 적기"
                placeholder="직접 적기"
                className="h-12 flex-1 rounded-2xl text-body"
              />
              <button
                type="submit"
                disabled={!custom}
                className="h-12 shrink-0 rounded-2xl bg-primary px-5 text-body font-black text-primary-foreground disabled:opacity-40"
              >
                정하기
              </button>
            </form>
          </div>
        </DrawerContent>
      </Drawer>
    </section>
  );
};

export default HomeGoalCard;

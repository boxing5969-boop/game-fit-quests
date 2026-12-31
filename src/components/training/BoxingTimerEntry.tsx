/**
 * 🥊 복싱 타이머 입구 — 훈련 탭 「오늘 할 것」 맨 아래 한 줄 (2026-11-22 · 화면은 BoxingTimerSheet)
 *   주소 `/missions?timer=1`(전체 메뉴 · 기능 검색 · 앱 업데이트 링크)로 들어오면 바로 열고 주소에서 지운다.
 *   `?timer=spar` = 코치 「스파링 기록」 칸으로 연다(밤 11시 「오늘의 스파링」 알림 · 2026-11-25 스파링 영상 1차).
 *   `?timer=combo` = 「콤보 구령」 칸 — 바로 아래 줄로도 연다(2026-12-31 · 문서 110).
 */
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, Megaphone, Timer } from "lucide-react";
import { unlockLoud } from "@/lib/loudBell";
import BoxingTimerSheet, { type TimerMode } from "./BoxingTimerSheet";

const BoxingTimerEntry = () => {
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const [startMode, setStartMode] = useState<TimerMode>("timer");
  const wantRaw = params.get("timer");
  const want = wantRaw === "1" || wantRaw === "spar" || wantRaw === "combo";

  useEffect(() => {
    if (!want) return;
    setStartMode(wantRaw === "spar" || wantRaw === "combo" ? wantRaw : "timer");
    setOpen(true);
    const next = new URLSearchParams(params);
    next.delete("timer");
    setParams(next, { replace: true });
  }, [want, wantRaw, params, setParams]);

  const go = (m: TimerMode) => {
    unlockLoud();
    setStartMode(m);
    setOpen(true);
  };

  return (
    <>
      {(
        [
          ["timer", Timer, "복싱 타이머", "라운드와 쉬는 시간을 공 소리로"],
          ["combo", Megaphone, "콤보 구령", "코치 목소리가 부르는 대로 쳐요"],
        ] as const
      ).map(([m, Icon, title, sub]) => (
        <button key={m} type="button" onClick={() => go(m)} className="flex min-h-[64px] w-full items-center gap-3 px-5 py-3 text-left active:bg-muted/50">
          <Icon className="h-6 w-6 shrink-0 text-foreground" strokeWidth={1.75} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block text-body font-bold text-foreground">{title}</span>
            <span className="block truncate text-label text-muted-foreground">{sub}</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
      ))}
      <BoxingTimerSheet open={open} startMode={startMode} onClose={() => setOpen(false)} />
    </>
  );
};

export default BoxingTimerEntry;

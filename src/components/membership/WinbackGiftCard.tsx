/**
 * 🟢 다시 시작 21일 건강습관 수강권 — 수강권 화면 카드 (2026-12-12 · 문서 88)
 *   선물이 오면: 첫 운동 날을 골라 「받기」 (오늘 ~ 받기 기한)
 *   받으면: 21칸 기록판(나온 날 · 지난 날 · 오늘) + 나온 날 / 목표 + 남은 날 + 재등록 혜택(설정에 있을 때)
 *   회원 글에 '도장'을 쓰지 않는다 → 「트레이닝 ○일차」 · 「나온 날」.
 */
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { icon3dSrc } from "@/lib/emoji3d/map";
import { WINBACK_TITLE, addDaysIso, daysBetween, mdText, startChoices, trackCells, winbackPhase } from "@/lib/winback21";
import { WINBACK_KEY, claimWinback, useMyWinbackGift } from "@/services/winbackService";
import { cn } from "@/lib/utils";

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
const dayLabel = (iso: string, today: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  const w = WEEK[d.getUTCDay()];
  const rel = iso === today ? "오늘" : daysBetween(today, iso) === 1 ? "내일" : "";
  return `${mdText(iso)} (${w})${rel ? ` · ${rel}` : ""}`;
};

const WinbackGiftCard = ({ highlight = false }: { highlight?: boolean }) => {
  const qc = useQueryClient();
  const { data: g } = useMyWinbackGift();
  const [start, setStart] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (highlight && g && ref.current) ref.current.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlight, g]);

  if (!g) return null;
  const phase = winbackPhase(g);

  if (phase === "offer") {
    const choices = startChoices(g.today, g.claim_until);
    const pick = start || choices[0] || "";
    const claim = async () => {
      if (!pick) return;
      setBusy(true);
      try {
        await claimWinback(pick);
        toast.success(`받았어요! ${mdText(pick)}부터 ${g.pass_days}일이에요`);
      } catch (e) {
        toast.error((e as Error)?.message || "받지 못했어요");
      } finally {
        setBusy(false);
        void qc.invalidateQueries({ queryKey: WINBACK_KEY });
      }
    };
    return (
      <div ref={ref} className={cn("rounded-2xl border bg-card p-4", highlight ? "border-primary shadow-elev-2" : "border-border")}>
        <div className="flex items-start gap-3">
          <img src={icon3dSrc("gift")} alt="" className="h-12 w-12 shrink-0 object-contain" loading="lazy" />
          <div className="min-w-0">
            <p className="text-label font-bold text-primary">선물이 왔어요 · 무료</p>
            <p className="text-body font-black text-foreground">{WINBACK_TITLE}</p>
            <p className="mt-1 text-label leading-relaxed text-muted-foreground">
              몸에 습관 하나 붙이는 데 {g.pass_days}일이면 돼요. 일주일에 세 번, 한 번에 50분이면 충분해요.
            </p>
          </div>
        </div>
        <label className="mt-3 block text-label font-bold text-foreground">
          첫 운동 날
          <select
            value={pick}
            onChange={(e) => setStart(e.target.value)}
            className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-body text-foreground"
          >
            {choices.map((d) => <option key={d} value={d}>{dayLabel(d, g.today)}</option>)}
          </select>
        </label>
        <p className="mt-1.5 text-label text-muted-foreground">
          고른 날부터 {g.pass_days}일({pick ? `${mdText(pick)} ~ ${mdText(addDaysIso(pick, g.pass_days - 1))}` : ""}) · {mdText(g.claim_until)}까지 받을 수 있어요
        </p>
        <button
          type="button"
          onClick={() => void claim()}
          disabled={busy || !pick}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-3 text-body font-black text-primary-foreground active:scale-[0.99] disabled:opacity-50"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}받기
        </button>
      </div>
    );
  }

  const cells = trackCells(g);
  const went = g.visit_days.length;
  const left = Math.max(0, g.goal_visits - went);
  const dayNo = phase === "running" && g.start_on ? daysBetween(g.start_on, g.today) + 1 : 0;
  const daysLeft = g.end_on ? Math.max(0, daysBetween(g.today, g.end_on)) : 0;
  const head =
    phase === "before" ? `${mdText(g.start_on)}부터 시작해요`
    : phase === "ended" ? `${g.pass_days}일 습관이 끝났어요`
    : `${dayNo}일째 · ${daysLeft === 0 ? "오늘이 마지막 날" : `${daysLeft}일 남았어요`}`;

  return (
    <div ref={ref} className={cn("rounded-2xl border bg-card p-4", highlight ? "border-primary shadow-elev-2" : "border-border")}>
      <div className="flex items-center gap-3">
        <img src={icon3dSrc("gift")} alt="" className="h-10 w-10 shrink-0 object-contain" loading="lazy" />
        <div className="min-w-0 flex-1">
          <p className="text-label font-bold text-muted-foreground">{WINBACK_TITLE}</p>
          <p className="text-body font-black text-foreground">{head}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-title font-black tabular-nums text-primary">{went}<span className="text-label font-bold text-muted-foreground"> / {g.goal_visits}일</span></p>
          <p className="text-micro text-muted-foreground">나온 날</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-7 gap-1.5" aria-label={`${g.pass_days}일 기록`}>
        {cells.map((c) => (
          <div
            key={c.date}
            title={mdText(c.date)}
            className={cn(
              "flex aspect-square items-center justify-center rounded-lg text-micro font-bold tabular-nums",
              c.state === "went" && "bg-primary text-primary-foreground",
              c.state === "missed" && "bg-muted text-muted-foreground/60",
              c.state === "today" && "border-2 border-primary text-primary",
              c.state === "future" && "border border-border text-muted-foreground",
            )}
          >
            {c.day}
          </div>
        ))}
      </div>
      <p className="mt-3 text-label leading-relaxed text-foreground">
        {phase === "before"
          ? `첫날 나오시면 트레이닝 1일차가 시작돼요. ${g.pass_days}일 동안 ${g.goal_visits}일 나오는 게 목표예요.`
          : left === 0
            ? `목표 ${g.goal_visits}일을 채우셨어요. 이 습관, 이어서 가져가세요.`
            : phase === "ended"
              ? `${g.pass_days}일 동안 ${went}일 나오셨어요. 다시 시작한 운동, 이어서 가져가세요.`
              : `목표까지 ${left}일 남았어요. 이번 주 오실 요일을 정해 두면 훨씬 쉬워요.`}
      </p>
      {g.renew_benefit && (
        <p className="mt-2 rounded-xl bg-secondary/60 px-3 py-2 text-label font-bold text-foreground">
          {g.goal_visits}일을 채우시면 재등록 때 {g.renew_benefit} 혜택을 드려요
        </p>
      )}
      {!g.broj_done_at && phase !== "ended" && (
        <p className="mt-2 text-micro text-muted-foreground">출입문 등록은 데스크에서 해 드려요. 첫날 문이 안 열리면 데스크에 말씀해 주세요.</p>
      )}
    </div>
  );
};

export default WinbackGiftCard;

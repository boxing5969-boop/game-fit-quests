/**
 * 🥊 대표선수단 「우리 팀」 맨 위 — 지금 내 자리 한 장 (2026-12-10 · 문서 86)
 *   대표선수(입금 확인) = 민트 · 금빛 띠 「✦ 153 대표선수」 + D-day + 부문 · 체급 + 다음 할 일 + (처음이면) 칭호 달기
 *   신청(입금 전) = 입금 확인을 기다려요 · 코치진 = 운영 탭으로 · 응원 · 신청 받는 중 = 신청 페이지로
 */
import { ChevronRight } from "lucide-react";
import {
  ddayLabel,
  entryLine,
  nextTask,
  shortDate,
  team153Stage,
  type NextTask,
  type NextTaskJourney,
  type Team153Me,
  type Team153Tab,
} from "@/lib/team153";
import { TEAM153_LINKS } from "@/data/team153Content";
import { REP_BAND } from "@/lib/team153Band";

interface Props {
  me: Team153Me;
  newTitle: boolean;
  onOpenDeco: () => void;
  onTab: (t: Team153Tab, anchor?: NextTask["anchor"]) => void;
  /** 성장 여정(2차 1단계) — 목표 셋을 안 적었으면 다음 할 일로 */
  journey?: NextTaskJourney | null;
}

const Team153StatusCard = ({ me, newTitle, onOpenDeco, onTab, journey = null }: Props) => {
  const stage = team153Stage(me);
  const date = me.event?.date ?? null;
  const dday = ddayLabel(date);
  const task = nextTask(me, new Date(), journey);

  if (stage === "rep" && me.entry) {
    return (
      <section aria-label="내 대표선수 카드" className="overflow-hidden rounded-card border border-amber-200 bg-card shadow-elev-1">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2" style={{ background: REP_BAND }}>
          <span className="whitespace-nowrap text-label font-black tracking-[0.08em] text-[#10231d]">✦ 153 대표선수</span>
          {dday && <span className="shrink-0 text-label font-black text-[#10231d]">{dday}</span>}
        </div>
        <div className="space-y-3 p-3.5">
          <div>
            <p className="text-body font-black text-foreground">{entryLine(me.entry)}</p>
            <p className="mt-0.5 text-micro text-muted-foreground">
              {me.event?.title ?? "대회"}
              {date ? ` · ${shortDate(date)}` : ""}
            </p>
          </div>
          {newTitle && (
            <button
              type="button"
              onClick={onOpenDeco}
              className="flex w-full items-center gap-2.5 rounded-2xl bg-amber-50 px-3 py-2.5 text-left ring-1 ring-amber-200 transition-transform active:scale-[0.99]"
            >
              <span className="text-heading" aria-hidden>
                🎉
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-label font-black text-foreground">카드 칭호 「153 대표선수」를 받았어요</span>
                <span className="block text-micro text-muted-foreground">눌러서 내 카드에 달아 보세요</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          )}
          {task && (
            <button
              type="button"
              onClick={() => onTab(task.tab, task.anchor)}
              className="flex w-full items-center gap-2 rounded-2xl bg-muted/60 px-3 py-2.5 text-left transition-transform active:scale-[0.99]"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-micro font-bold text-muted-foreground">다음 할 일</span>
                <span className="block truncate text-label font-black text-foreground">{task.title}</span>
                <span className="block truncate text-micro text-muted-foreground">{task.sub}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          )}
        </div>
      </section>
    );
  }

  if (stage === "applied" && me.entry) {
    return (
      <section aria-label="내 대회 신청" className="space-y-2 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
        <p className="text-micro font-bold text-amber-600">입금 확인을 기다려요</p>
        <p className="text-body font-black text-foreground">대회 신청이 들어갔어요</p>
        <p className="text-label text-muted-foreground">{entryLine(me.entry)}</p>
        <ul className="space-y-1 text-label text-foreground">
          <li>· 참가비 입금이 확인되면 153 대표선수가 돼요</li>
          <li>· 대표선수가 되면 카드 칭호와 대표선수 띠가 생겨요</li>
          <li>· 입금 안내가 다시 필요하면 코치님께 물어봐 주세요</li>
        </ul>
      </section>
    );
  }

  if (stage === "staff") {
    return (
      <section aria-label="코치진" className="space-y-2 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
        <p className="text-micro font-bold text-muted-foreground">코치님 · 운영진</p>
        <p className="text-body font-black text-foreground">
          신청 {me.team.applied + me.team.paid}명 · 입금 {me.team.paid}명 · 앱 연결 {me.team.linked}명
        </p>
        <button
          type="button"
          onClick={() => onTab("staff")}
          className="w-full rounded-2xl bg-foreground px-3 py-2.5 text-label font-black text-background active:scale-[0.99]"
        >
          입금 확인 · 앱 연결 · 맡긴 용품 보기
        </button>
      </section>
    );
  }

  // 응원 · 신청 받는 중
  return (
    <section aria-label="153 대표선수단" className="space-y-2 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
      <p className="text-body font-black text-foreground">
        {me.team.paid > 0 ? `153 대표선수 ${me.team.paid}명이 링에 올라요` : "153 팀이 함께 대회에 나가요"}
      </p>
      <p className="text-label text-muted-foreground">
        {date ? `${shortDate(date)} · ` : ""}
        {me.event?.title ?? "대회"}
      </p>
      {me.event?.open && (
        <a
          href={TEAM153_LINKS.page}
          className="block w-full rounded-2xl bg-foreground px-3 py-2.5 text-center text-label font-black text-background active:scale-[0.99]"
        >
          나도 나가 볼래요 · 신청하기
        </a>
      )}
    </section>
  );
};

export default Team153StatusCard;

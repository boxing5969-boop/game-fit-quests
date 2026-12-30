/**
 * 🥊 대표선수단 「일정」 · 「필승 가이드」 · 「대회 안내」 탭 (2026-12-10 · 문서 86)
 *   일정 = 공문 날짜 + 153 팀 신청 마감 + 모임 공지(신청 회원 · 코치진 · 누르면 그 공지로) · 다음 칸 강조 · 토요일 특별 훈련 · 달력에 넣기(아이폰 .ics · 구글 캘린더)
 *   필승 가이드 = 복덩이네 여행 가이드처럼 번호 순서 한 장씩(data/team153Guide) · 대회 안내 = 공문 요점 + 신청 페이지
 */
import { CalendarPlus, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { md, scheduleView, type Team153Tab } from "@/lib/team153";
import { TEAM153_LINKS, TEAM153_SATURDAY, TEAM153_SCHEDULE } from "@/data/team153Content";
import { TEAM153_GUIDE, TEAM153_INFO } from "@/data/team153Guide";
import { withMeets, type TeamMeet } from "@/lib/team153Meet";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const dow = (ymd: string) => DOW[new Date(`${ymd}T00:00:00Z`).getUTCDay()];

export const Team153Schedule = ({ meets, onMeet }: { meets: readonly TeamMeet[]; onMeet: (id: string) => void }) => {
  const items = scheduleView(withMeets(TEAM153_SCHEDULE, meets));
  return (
    <div className="space-y-3">
      <section aria-label="대회 일정" className="rounded-card border border-border bg-card p-3.5 shadow-elev-1">
        <ol className="relative space-y-0">
          {items.map((it, i) => (
            <li key={it.key} className="relative flex gap-3 pb-4 last:pb-0">
              {i < items.length - 1 && <span className="absolute left-[23px] top-12 h-[calc(100%-40px)] w-px bg-border" aria-hidden />}
              <span
                className={cn(
                  "flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl text-center leading-none",
                  it.state === "next"
                    ? "bg-foreground text-background"
                    : it.state === "past"
                      ? "bg-muted text-muted-foreground"
                      : "bg-amber-50 text-foreground ring-1 ring-amber-200",
                )}
              >
                <span className="text-label font-black">{md(it.date)}</span>
                <span className="mt-1 text-micro font-bold">{dow(it.date)}</span>
              </span>
              <span className={cn("min-w-0 pt-1", it.state === "past" && "opacity-55")}>
                <span className="flex items-center gap-1.5">
                  <span className="text-label font-black text-foreground">{it.title}</span>
                  {it.state === "next" && (
                    <span className="rounded-full bg-primary px-1.5 py-0.5 text-micro font-black leading-none text-primary-foreground">
                      {it.left === 0 ? "오늘" : `D-${it.left}`}
                    </span>
                  )}
                  {it.state === "past" && <Check className="h-3.5 w-3.5 text-muted-foreground" aria-label="지남" />}
                </span>
                <span className="block text-micro text-muted-foreground">{it.note}</span>
                {it.meetId && it.state !== "past" && (
                  <button type="button" onClick={() => onMeet(it.meetId!)} className="mt-0.5 text-micro font-black text-primary underline-offset-2 hover:underline">
                    모임 공지 보기 →
                  </button>
                )}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label={TEAM153_SATURDAY.title} className="rounded-card border border-border bg-card p-3.5 shadow-elev-1">
        <p className="text-label font-black text-foreground">{TEAM153_SATURDAY.title}</p>
        <p className="mt-0.5 text-micro text-muted-foreground">{TEAM153_SATURDAY.body}</p>
      </section>

      <div className="grid grid-cols-2 gap-2">
        <a
          href={TEAM153_LINKS.ics}
          className="flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-card px-3 py-3 text-label font-black text-foreground active:scale-[0.99]"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden />
          아이폰 달력
        </a>
        <a
          href={TEAM153_LINKS.gcal}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-card px-3 py-3 text-label font-black text-foreground active:scale-[0.99]"
        >
          <CalendarPlus className="h-4 w-4" aria-hidden />
          구글 캘린더
        </a>
      </div>
    </div>
  );
};

export const Team153Guide = ({ onTab }: { onTab: (t: Team153Tab) => void }) => (
  <div className="space-y-3">
    <div className="px-1">
      <p className="text-body font-black text-foreground">생활체육 필승 가이드</p>
      <p className="text-micro text-muted-foreground">처음 나가는 대회도 순서대로 따라오면 돼요</p>
    </div>
    <ol className="space-y-2.5">
      {TEAM153_GUIDE.map((s, i) => (
        <li key={s.id} className="rounded-card border border-border bg-card p-3.5 shadow-elev-1">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-micro font-black text-background">
              {i + 1}
            </span>
            <h3 className="text-label font-black text-foreground">{s.title}</h3>
          </div>
          <div className="mt-2 space-y-1.5">
            {s.lines.map((l) => (
              <p key={l} className="text-label leading-relaxed text-foreground/85">
                {l}
              </p>
            ))}
          </div>
          {s.list && (
            <ul className="mt-2 grid grid-cols-2 gap-1.5">
              {s.list.map((x) => (
                <li key={x} className="flex items-center gap-1.5 rounded-xl bg-muted/60 px-2.5 py-1.5 text-micro font-bold text-foreground">
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden />
                  {x}
                </li>
              ))}
            </ul>
          )}
          {s.to && (
            <button
              type="button"
              onClick={() => onTab(s.to!.tab)}
              className="mt-2.5 text-micro font-black text-primary underline-offset-2 hover:underline"
            >
              {s.to.label} →
            </button>
          )}
        </li>
      ))}
    </ol>
  </div>
);

export const Team153Info = () => (
  <div className="space-y-3">
    <section aria-label="대회 안내" className="divide-y divide-border rounded-card border border-border bg-card px-3.5 shadow-elev-1">
      {TEAM153_INFO.map((r) => (
        <div key={r.label} className="flex gap-3 py-3">
          <span className="w-16 shrink-0 text-micro font-black text-muted-foreground">{r.label}</span>
          <span className="min-w-0">
            <span className="block text-label font-black text-foreground">{r.value}</span>
            {r.sub && <span className="block text-micro text-muted-foreground">{r.sub}</span>}
          </span>
        </div>
      ))}
    </section>
    <a
      href={TEAM153_LINKS.page}
      className="block rounded-2xl border border-border bg-card px-3 py-3 text-center text-label font-black text-foreground active:scale-[0.99]"
    >
      신청 페이지에서 부문 · 체급 자세히 보기
    </a>
  </div>
);

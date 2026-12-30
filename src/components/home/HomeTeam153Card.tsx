/**
 * 🥊 홈 「153 대표선수단」 카드 (2026-12-10 대표님 「홈화면에 도전하는 사람들 리스펙 자부심 … 대표선수단 전용 기능」 · 문서 86)
 *   대표선수(입금 확인) = 민트 · 금빛 띠 「✦ 153 대표선수」 + D-day + 다음 할 일 + 준비물 n/4
 *   신청(입금 전) = 입금 확인을 기다려요 · 코치진 = 신청 · 입금 · 앱 연결 숫자 → 운영 탭
 *   그 밖 회원 = 입금 확인된 대표선수가 한 명이라도 있을 때만 「153 대표선수 n명이 링에 올라요」.
 *   모임 공지(2026-12-30) = 신청 회원에게 아직 답하지 않은 모임 · 오늘/내일 가기로 한 모임 한 줄 → 누르면 그 공지로.
 *   누르면 /team. 꺼져 있거나(app_settings team153) 보여 줄 게 없으면 아무것도 그리지 않는다.
 *   서버 team153_me 하나(메뉴 칸과 같은 캐시). 예시: ?demo=team153 · team153-applied · team153-staff · team153-fan
 */
import { useNavigate, useSearchParams } from "react-router-dom";
import { ChevronRight, Medal } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { REP_BAND, REP_INK, ddayLabel } from "@/lib/team153Band";
import { entryLine, gearProgress, nextTask, shortDate, team153Stage, type Team153DemoKind } from "@/lib/team153";
import { homeMeet } from "@/lib/team153Meet";
import { hasNewTeamTitle, useTeam153Me } from "@/services/team153Service";
import { useTeam153Meets } from "@/services/team153MeetService";

const DEMO: Record<string, Team153DemoKind> = {
  team153: "rep",
  "team153-applied": "applied",
  "team153-staff": "staff",
  "team153-fan": "fan",
};

const HomeTeam153Card = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const demo = DEMO[params.get("demo") ?? ""] ?? null;
  const { data: me } = useTeam153Me(!!user?.id, demo);
  // 모임 공지는 대회를 신청한 회원만 — 다른 회원의 홈에서는 부르지 않는다
  const { data: meets } = useTeam153Meets(!!me?.on && !!me.entry, me?.entry ? demo : null);
  if (!me?.on) return null;

  const stage = team153Stage(me);
  if (stage === "none" || stage === "join") return null;
  const date = me.event?.date ?? null;
  const dday = ddayLabel(date);
  const go = (q = "") => navigate(`/team${q}${demo ? `${q ? "&" : "?"}demo=${demo === "rep" ? "1" : demo}` : ""}`);
  const meet = me.entry ? homeMeet(meets) : null;

  if (stage === "rep" && me.entry) {
    const task = nextTask(me);
    const p = gearProgress(me.checks);
    const fresh = demo ? true : hasNewTeamTitle();
    return (
      <button
        type="button"
        onClick={() => go(meet ? `?meet=${meet.id}` : "")}
        aria-label="153 대표선수단"
        className="block w-full overflow-hidden rounded-card border border-amber-200 bg-card text-left shadow-elev-1 transition-transform active:scale-[0.99]"
      >
        <span className="flex items-center justify-between gap-2 px-3.5 py-2" style={{ background: REP_BAND }}>
          <span className="whitespace-nowrap text-label font-black tracking-[0.06em]" style={{ color: REP_INK }}>
            153 대표선수
          </span>
          {dday && (
            <span className="shrink-0 text-label font-black" style={{ color: REP_INK }}>
              {dday}
            </span>
          )}
        </span>
        <span className="flex items-center gap-2 px-3.5 py-3">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-label font-black text-foreground">
              {fresh ? "153 대표선수가 됐어요 · 칭호를 달아 보세요" : entryLine(me.entry)}
            </span>
            {meet ? (
              <span className={`mt-1.5 block rounded-xl px-2.5 py-1.5 ${meet.waits ? "bg-primary/15" : "bg-muted/60"}`}>
                <span className="block truncate text-label font-black text-foreground">{meet.title}</span>
                <span className="block truncate text-micro text-muted-foreground">{meet.sub}</span>
              </span>
            ) : (
              task && <span className="mt-0.5 block truncate text-micro text-muted-foreground">다음 할 일 · {task.title}</span>
            )}
            <span className="mt-2 flex items-center gap-2">
              <span className="block h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${(p.done / Math.max(1, p.total)) * 100}%`, background: REP_BAND }}
                />
              </span>
              <span className="shrink-0 text-micro font-bold text-muted-foreground">
                준비물 {p.done}/{p.total}
              </span>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        </span>
      </button>
    );
  }

  const line =
    stage === "applied"
      ? meet
        ? { top: meet.title, sub: meet.sub }
        : { top: "대회 신청이 들어갔어요", sub: "입금 확인되면 대표선수가 돼요" }
      : stage === "staff"
        ? {
            top: `대표선수단 입금 ${me.team.paid} · 신청 ${me.team.applied + me.team.paid}`,
            sub: `앱 연결 ${me.team.linked}명 · 운영 화면 열기`,
          }
        : {
            top: `153 대표선수 ${me.team.paid}명이 링에 올라요`,
            sub: `${date ? `${shortDate(date)} · ` : ""}함께 응원해요`,
          };

  return (
    <button
      type="button"
      onClick={() => go(stage === "staff" ? "?tab=staff" : meet ? `?meet=${meet.id}` : "")}
      aria-label="153 대표선수단"
      className="flex w-full items-center gap-3 rounded-card border border-border bg-card px-3.5 py-3 text-left shadow-elev-1 transition-transform active:scale-[0.99]"
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-label font-black"
        style={{ background: REP_BAND, color: REP_INK }}
        aria-hidden
      >
        <Medal className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-black text-foreground">{line.top}</span>
        <span className="block truncate text-micro text-muted-foreground">{line.sub}</span>
      </span>
      {dday && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-micro font-black text-foreground">{dday}</span>}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
};

export default HomeTeam153Card;

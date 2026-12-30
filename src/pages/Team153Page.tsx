/**
 * 🥊 153 대표선수단 — 전체 메뉴 「대표선수단」 칸 · 홈 카드 · 알림 '/team' (2026-12-10 대표님 「1단계 진행하자」 · 문서 86)
 *   탭: 우리 팀(모임 공지 · 내 자리 · 성장 여정 · 준비물 체크 · 대표선수 명단 · 숨기기) · 기술(2차 1단계) · 일정 · 필승 가이드(아래에 대회 안내) · 운영(코치진만)
 *   ?tab=skills|schedule|guide|info|staff 로 바로 열린다(info = 필승 가이드 아래 대회 안내로). ?meet=<id> = 그 모임 공지로(알림 링크). 예시: ?demo=1(대표선수) · ?demo=applied · ?demo=staff · ?demo=fan — 서버를 부르지 않는다.
 */
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { SegmentedControl } from "@/components/ui/rankingup";
import Team153StatusCard from "@/components/team153/Team153StatusCard";
import Team153Gear from "@/components/team153/Team153Gear";
import Team153Roster from "@/components/team153/Team153Roster";
import Team153Staff from "@/components/team153/Team153Staff";
import Team153Journey from "@/components/team153/Team153Journey";
import Team153Meets from "@/components/team153/Team153Meets";
import Team153Skills from "@/components/team153/Team153Skills";
import { Team153Guide, Team153Info, Team153Schedule } from "@/components/team153/Team153InfoTabs";
import { ddayLabel, shortDate, type NextTask, type Team153DemoKind, type Team153Tab } from "@/lib/team153";
import {
  clearNewTeamTitle,
  hasNewTeamTitle,
  useTeam153Journey,
  useTeam153Me,
  useTeam153RefreshStale,
  useTeam153Roster,
} from "@/services/team153Service";
import { useTeam153Meets } from "@/services/team153MeetService";

const DEMO_KINDS: Record<string, Team153DemoKind> = { "1": "rep", rep: "rep", applied: "applied", staff: "staff", fan: "fan" };
const TABS: readonly Team153Tab[] = ["team", "skills", "schedule", "guide", "info", "staff"];

/** 우리 팀 탭 안 칸 · 대회 안내(필승 가이드 아래) */
const ANCHOR_ID: Record<NonNullable<NextTask["anchor"]> | "info", string> = {
  journey: "team153-journey",
  gear: "team153-gear",
  info: "team153-info",
};
const scrollToId = (id: string) =>
  window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);

const Team153Page = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const demo = DEMO_KINDS[params.get("demo") ?? ""] ?? null;
  // live — 앱으로 돌아오면 · 탭을 바꾸면 숫자를 다시 받는다(2026-12-10 대표님 화면에 입금 전 숫자가 남았던 일)
  const { data: me, isLoading } = useTeam153Me(true, demo, true);
  const roster = useTeam153Roster(!!me?.on, !!demo, true);
  const journey = useTeam153Journey(!!me?.entry, demo, true);
  const refreshStale = useTeam153RefreshStale();
  const [newTitle, setNewTitle] = useState(() => (demo ? demo === "rep" : hasNewTeamTitle()));

  const raw = params.get("tab") as Team153Tab | null;
  const staff = !!me?.staff;
  const picked: Team153Tab = raw && TABS.includes(raw) && (raw !== "staff" || staff) ? raw : "team";
  // 대회 안내는 필승 가이드 탭 아래 — 옛 주소 ?tab=info 도 가이드로
  const tab: Team153Tab = picked === "info" ? "guide" : picked;
  const setTab = (t: Team153Tab) => {
    const v = t === "info" ? "guide" : t;
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (v === "team") n.delete("tab");
        else n.set("tab", v);
        n.delete("meet");
        return n;
      },
      { replace: true },
    );
    if (t === "info") scrollToId(ANCHOR_ID.info);
    else window.scrollTo({ top: 0 });
    if (!demo) refreshStale();
  };

  /** 일정 탭에서 고른 모임 — 우리 팀 탭의 그 공지로 */
  const openMeet = (id: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        n.delete("tab");
        n.set("meet", id);
        return n;
      },
      { replace: true },
    );

  const date = me?.event?.date ?? null;
  const dday = ddayLabel(date);
  const meets = useTeam153Meets(!!me?.on && tab === "schedule", demo, true);

  const segments: { value: Team153Tab; label: string }[] = [
    { value: "team", label: "우리 팀" },
    { value: "skills", label: "기술" },
    { value: "schedule", label: "일정" },
    { value: "guide", label: "필승 가이드" },
    ...(staff ? [{ value: "staff" as const, label: "운영" }] : []),
  ];

  return (
    <div className="mx-auto min-h-screen max-w-lg bg-background px-4 pb-24 pt-4 text-foreground">
      <div className="mb-1 flex items-center gap-2">
        <button onClick={() => navigate(-1)} className="rounded-lg p-1.5 active:scale-95" aria-label="뒤로">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-heading font-black">153 대표선수단</h1>
        {dday && <span className="shrink-0 rounded-full bg-foreground px-2.5 py-1 text-micro font-black text-background">{dday}</span>}
      </div>
      {me?.on && me.event && (
        <p className="mb-3 pl-10 text-micro text-muted-foreground">
          {me.event.title}
          {date ? ` · ${shortDate(date)}` : ""}
        </p>
      )}

      {isLoading ? (
        <div className="space-y-3" aria-hidden>
          <div className="h-36 animate-pulse rounded-card bg-muted" />
          <div className="h-56 animate-pulse rounded-card bg-muted" />
        </div>
      ) : !me?.on ? (
        <div className="rounded-card bg-card px-4 py-10 text-center shadow-elev-1">
          <p className="text-body font-black text-foreground">지금은 대표선수단 기간이 아니에요</p>
          <p className="mt-1 text-label text-muted-foreground">153 팀이 대회에 나갈 때 여기서 함께 준비해요</p>
        </div>
      ) : (
        <div className="space-y-3">
          <SegmentedControl<Team153Tab>
            value={tab}
            onChange={setTab}
            segments={segments.map((s) => ({ value: s.value, label: <span className="whitespace-nowrap">{s.label}</span> }))}
            fullWidth
            size="sm"
            className="[&>button]:px-1"
          />

          {tab === "team" && (
            <>
              <Team153Meets demo={demo} focusId={params.get("meet")} eventDate={date} expect={!!me.entry || staff} />
              <Team153StatusCard
                me={me}
                newTitle={newTitle && me.entry?.status === "paid"}
                onOpenDeco={() => {
                  setNewTitle(false);
                  if (demo) {
                    toast("예시 화면이라 꾸미기 창은 열지 않아요");
                    return;
                  }
                  clearNewTeamTitle();
                  // 카드 꾸미기 창은 홈 「내 카드」 아래에서 연다(알림 링크와 같은 주소) — 「칭호」 칸에 「153 대표선수」
                  navigate("/home?sheet=card-deco");
                }}
                journey={journey.data ? { canEdit: journey.data.canEdit, goals: journey.data.goals } : null}
                onTab={(t, anchor) => {
                  if (t === "team") scrollToId(ANCHOR_ID[anchor ?? "gear"]);
                  else setTab(t);
                }}
              />
              {me.entry && <Team153Journey journey={journey.data} loading={journey.isLoading} demo={!!demo} />}
              {me.entry && <Team153Gear checks={me.checks} gender={me.entry.gender} demo={!!demo} />}
              <Team153Roster roster={roster.data} loading={roster.isLoading} canHide={!!me.entry} hide={me.hide} demo={!!demo} />
            </>
          )}
          {tab === "skills" && <Team153Skills demo={demo} />}
          {tab === "schedule" && <Team153Schedule meets={meets.data?.meets ?? []} onMeet={openMeet} />}
          {tab === "guide" && (
            <>
              <Team153Guide onTab={setTab} />
              <div id={ANCHOR_ID.info} className="scroll-mt-4 space-y-2 pt-2">
                <div className="px-1">
                  <p className="text-body font-black text-foreground">대회 안내</p>
                  <p className="text-micro text-muted-foreground">대회 공문에 적힌 그대로예요</p>
                </div>
                <Team153Info />
              </div>
            </>
          )}
          {tab === "staff" && staff && <Team153Staff demo={!!demo} />}
        </div>
      )}

    </div>
  );
};

export default Team153Page;

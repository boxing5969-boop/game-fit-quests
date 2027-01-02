/**
 * 🏢 지점 회의실 /office (2026-10-27 · 「마이복서153 지점 회의실 상세 보고서」 1단계)
 *
 *   보고서 추천안대로(대표님 2026-10-27 "다른 계정에서 이어서 하자"):
 *   · 위에서 내려다본 2D 블록 사무실 — 대표 책상 · 지점장 책상 · 코치 책상 8 · 회의실(10인 탁자)
 *   · 앱에 들어와 있는 지도진의 캐릭터가 자기 자리에 앉고(앱 전체 접속 신호 — OfficePresenceBridge), 나가면 30초 뒤 일어난다
 *   · 내 상태 말풍선: 자리에 있음 · 수업 중 · 자리 비움 (본인이 누르기)
 *   · 회의 열기(대표님 · 지점장) → 지도진 알림 → 회의실 화면(/office/room — 그림 + 채팅 한 화면, 말풍선) → 끝내면 회의록
 *   · 출입은 서버가 정한다(office_* 함수 · 비공개 실시간 채널) — 회원 화면에는 입구 자체가 없다.
 *   2단계 음성 · 카메라(Cloudflare RealtimeKit — 회의 화면) · 3단계 회의록 → 전략 회의실 지시 · 못 오신 분 요약(끝내기 시트 · 회의록)
 *   ?minutes=<회의> 로 오면 그 회의록을 바로 연다 (못 오신 회의 요약 알림 · 지시 카드 '회의록 보기')
 *   정기 회의 예약(2026-10-27) — '정기 회의' 칸(OfficeSchedule): 미리 알림 · 시간에 회의가 저절로 열림 · 지금 열기
 *
 *   전략 회의실 합치기 (2026-10-29 대표님 "둘다 비슷한 기능이라 지점회의실에 전략 회의실 기능을 넣어주고 전략회의실은 메뉴에서 빼줘"):
 *   · 탭 두 개 — 사무실(위 그대로) · 전략 회의(예전 메시지 '전략' 칸의 StrategyRoom 그대로: 지시·전략 · 오늘 프로그램 · 수업 기록 · 영상)
 *   · /office?tab=strategy — 예전 주소 /messages?tab=strategy(서버 알림 링크)는 MessagesPage 가 여기로 넘긴다
 *   · 사무실이 아직 안 켜진 지점(office_me 에 없음)의 코치님은 전략 회의만 — 전체 메뉴 '지점 회의실' 칸은 코치진 모두에게
 *   · 서버(office_* · strategy_*)는 그대로 — 화면 입구만 하나로
 *
 *   153운영본부 (2026-10-29 대표님 "지점 회의실이란 이름 153운영본부라고 이름 바꾸고 … 근무 출석 출결 근태 … 시급 자동계산"):
 *   · 이름 「지점 회의실」 → 「153운영본부」 · 탭 「근무」(?tab=work — OpsWorkTab: 선릉 · 칠금 근무자 · 시간표 · 이번 달 근무 · 대타 · 연장)
 *   · 근무 탭은 서버 ops_me 가 정한다 — 관리(대표님 · 지정된 지점장 · 회계매니저) 또는 내 근무자 카드가 있는 분
 *     (2026-11-11 ?tab=work&demo=1 — 근무 탭이 없는 코치진에게는 PT 기록 예시 화면만: 옛 DB 를 보는 미리보기에서 확인하는 길)
 *
 *   「매출」 탭 (2026-11-03 대표님 "153운영본부에 매출 자세히 · 일단 일반 수강권 매출과 PT 매출을 분리해서"):
 *   · ?tab=sales — OpsSalesTab: 이 달 매출 · 일반 수강권 / PT 두 칸 · 최근 6개월 · 내역. 돈을 보는 분(대표님 · 회계매니저 — ops_sales_scope)만
 *     &view=ledger — 사업자 가계부(2026-11-28 · 전체 메뉴 「사업자 가계부」 · 문서 73)
 *
 *   「일정」 탭 (2026-11-02 대표님 "직원 회의 관리 탭에 팀원들 스스로 스케줄 관리 … 내가 팀원들의 스케줄을 한눈에"):
 *   · ?tab=plan — OpsPlanTab: 코치님은 내 일정 넣기 · 고치기, 대표님 · 지점장은 팀 일정(달력 · 주간 일정판) + 내 일정
 *   · 코치진(전략 회의와 같은 기준) 또는 근무자 카드가 있는 분에게 보인다 — 무엇을 보여 줄지는 서버 ops_plans_week 가 정한다
 *
 *   「매뉴얼」 탭 (2026-11-11 대표님 「넘어가자」 · 보고서 「153 매뉴얼 책 · 운영본부 「153 매뉴얼」 탭 보고서」):
 *   · ?tab=manual — ManualTab: 153 매뉴얼 1권 서재 · 목차 · 한 장씩 읽기 · 확인 문제 · 서명(?ch=<장>), 대표님 · 지점장님은 읽음 현황
 *   · 코치진 모두(전략 회의와 같은 기준) — 서명 · 현황 권한은 서버 coach_manual_* 가 정한다
 *
 *   「CRM」 탭 (2026-11-27 대표님 「다음가자」 · 관장님 앱 ② 153OS CRM 보기 · docs/features/69):
 *   · ?tab=crm — OpsCrmTab: 할 일 · 회원 · 고객 · 회원 카드(읽기만). 관장 · 지점장 · 본사만(서버 crm_scope · 선릉역점부터)
 *   · ?crm=members|customers 작은 탭 · ?g=<할 일 묶음> · 예시 ?tab=crm&demo=1 · 탭이 일곱이면 한 줄에 작은 글씨로
 *
 *   「오늘 청소」 (2026-11-16 대표님 「운영본부 탭에 청소 매뉴얼 … 코치님들이 직관적으로 보고 수행할수있도록」 · 1단계):
 *   · 탭 줄 바로 아래 띠(OpsCleanEntry) — 오늘 내 차례가 남은 코치님은 어느 탭에서나, 대표님 · 지점 관리자는 근무 · 일정 탭에서
 *   · 누르면 전체 화면 한 장 · /office?clean=<시간대|1>(&cd=날짜) 로 바로 열기 · 예시 ?cleandemo=coach|manager
 *   · 무엇을 보여 줄지는 서버 ops_clean_day 가 정한다(함수가 없는 DB면 아무것도 안 그림)
 *
 *   「복스로우 코치 지원」 (2026-12-16 대표님 「앞으로 복스로우 코치님들 협찬할때마다 이링크로 할수있도록 … 코치진들만 보이는 메뉴 하나 만들자. 운영본부 탭에」 · docs/features/92):
 *   · 첫 탭(들어오면 처음 보이는 탭)의 탭 줄 아래 한 장(OpsBoxrawEntry) — 「옷 고르기」 = 내 지점 전용 코치 페이지 · 「현황판」 = 대표님 · 관리자 · 그 지점 지점장
 *   · 무엇을 보여 줄지는 서버 boxraw_staff_entry 가 정한다(지금 회차에 없는 지점은 칸이 없다) · 예시 ?boxrawdemo=coach|manager|hq
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useDmSummary } from "@/hooks/useDm";
import { AppPage, PageHeader } from "@/components/ui/rankingup";
import OfficeScene from "@/components/office/OfficeScene";
import { MeetingSummaryCard, MinutesSheet, OpenMeetingSheet } from "@/components/office/OfficeMeeting";
import { ScheduleSection } from "@/components/office/OfficeSchedule";
import { OpsCleanEntry } from "@/components/ops/OpsClean";
import { OpsBoxrawEntry } from "@/components/ops/OpsBoxrawEntry";
import { useOpsMe } from "@/services/opsService";
import { useOpsSalesScope } from "@/services/opsSalesService";
import { useCrmScope } from "@/services/crmOn";
import { useOfficeOnline } from "@/lib/officePresence";
import { useStrategyBadge } from "@/services/strategyService";
import {
  OFFICE_STATUS_LABEL,
  officeDateTime,
  officeDuration,
  officeName,
  readOfficeBranch,
  saveOfficeBranch,
  useOfficeMe,
  useOfficeMeetingsList,
  useOfficeSetStatus,
  useOfficeState,
  type OfficeStatus,
} from "@/services/officeService";

// 매뉴얼 탭은 따로 받는 조각 — 읽기 화면 · 앱 안 예시 책이 커서 (2026-11-11)
const ManualTab = lazyWithRetry(() => import("@/components/manual/ManualTab"));
// CRM 탭도 따로 — 관장 · 지점장 · 본사만 받는다 (2026-11-27)
const OpsCrmTab = lazyWithRetry(() => import("@/components/ops/OpsCrmTab"));

// 나머지 탭도 탭마다 — 보는 탭 하나만 먼저 받고, 다른 탭은 화면이 뜬 뒤 한가할 때 (2026-12-29 · 문서 96)
const StrategyRoom = lazyWithRetry(() => import("@/components/strategy/StrategyRoom"));
const OpsWorkTab = lazyWithRetry(() => import("@/components/ops/OpsWorkTab"));
const OpsPlanTab = lazyWithRetry(() => import("@/components/ops/OpsPlanTab"));
const OpsSalesTab = lazyWithRetry(() => import("@/components/ops/OpsSalesTab"));
const TABS_LATER = { strategy: StrategyRoom, work: OpsWorkTab, plan: OpsPlanTab, sales: OpsSalesTab };
const OpsPtBookDemo = lazyWithRetry(() => import("@/components/ops/OpsPtBook").then((m) => ({ default: m.OpsPtBookDemo })));
const OpsPtRecordDemo = lazyWithRetry(() => import("@/components/ops/OpsPtRecord").then((m) => ({ default: m.OpsPtRecordDemo })));

const TabLoading = () => (
  <div className="space-y-3" aria-hidden>
    <div className="h-36 animate-pulse rounded-2xl bg-card" />
    <div className="h-72 animate-pulse rounded-2xl bg-card" />
  </div>
);

const STATUSES: OfficeStatus[] = ["on", "class", "away"];

type OfficeTab = "office" | "strategy" | "work" | "plan" | "sales" | "crm" | "manual";

const OfficePage = () => {
  const navigate = useNavigate();
  // 코치진 — 코치님(앱 권한이 '회원'이어도 서버가 코치로 본 사람) · 지점장 · 운영진. 전체 메뉴 칸과 같은 기준
  const { role, viewAsMember } = useAuth();
  const dmQ = useDmSummary();
  const adminRole = role === "branch_manager" || role === "super_admin" || role === "admin";
  const staff = adminRole || dmQ.data?.kind === "coach" || dmQ.data?.kind === "hq";
  const staffKnown = adminRole || dmQ.isSuccess || dmQ.isError;
  // 사무실이 켜진 지점의 지도진 · 대표님만 사무실 탭 (서버 office_me)
  const officeMeQ = useOfficeMe(staff);
  const hasOffice = staff && (officeMeQ.data?.offices.length ?? 0) > 0;
  const officeKnown = officeMeQ.isSuccess || officeMeQ.isError;
  const { data: strategyBadge = 0 } = useStrategyBadge(staff);
  // 근무 탭 — 관리하는 지점이 있거나 내 근무자 카드가 있는 분 (서버 ops_me)
  const opsMeQ = useOpsMe(staffKnown);
  // '회원으로 보기' 중에는 서버가 대표님 권한으로 답해도 쓰지 않는다 — 근무 · 매출 탭이 회원처럼 없다 (2026-12-28)
  const opsMe = viewAsMember ? undefined : opsMeQ.data;
  const hasWork = !!opsMe && (opsMe.manage.length > 0 || opsMe.mine.length > 0);
  const opsKnown = opsMeQ.isSuccess || opsMeQ.isError;
  // 매출 탭 — 돈을 보는 분(대표님 · 회계매니저)이 볼 수 있는 지점이 있을 때 (서버 ops_sales_scope, 관리하는 지점이 있는 분만 묻는다)
  const askSales = !!opsMe && opsMe.manage.length > 0;
  const salesQ = useOpsSalesScope(askSales);
  const salesBranches = salesQ.isSuccess ? salesQ.data : [];
  const hasSales = askSales && salesBranches.length > 0;
  const salesKnown = opsKnown && (!askSales || salesQ.isSuccess || salesQ.isError);
  // CRM 탭 — 관장(지점장) · 본사이고 CRM 켠 지점일 때 (서버 crm_scope · 2026-11-27). 앱 권한이 지점장 이상인 분만 묻는다
  const crmQ = useCrmScope(adminRole);
  const crmScope = crmQ.data;
  const hasCrm = crmScope?.on === true;
  const crmKnown = !adminRole || crmQ.isSuccess || crmQ.isError;

  const [branch, setBranchState] = useState<string | null>(readOfficeBranch);
  const stateQ = useOfficeState(branch, hasOffice);
  const state = stateQ.data;
  const presence = useOfficeOnline(state?.topic);
  const setStatus = useOfficeSetStatus();
  const list = useOfficeMeetingsList(state?.branch ?? branch, !!state);
  const [openSheet, setOpenSheet] = useState(false);
  const [minutesId, setMinutesId] = useState<string | null>(null);
  // 알림 '못 오신 회의 요약'(3단계) · 전략 회의실 지시의 '회의록 보기' — /office?minutes=<회의>
  const [params, setParams] = useSearchParams();
  const minutesParam = params.get("minutes");
  useEffect(() => {
    if (minutesParam && /^[0-9a-f-]{36}$/i.test(minutesParam)) setMinutesId(minutesParam);
  }, [minutesParam]);

  // 탭 — ?tab=strategy 전략 회의 · ?tab=work 근무 · ?tab=plan 일정 · ?tab=sales 매출. 고른 탭이 없으면 사무실 → 전략 회의 → 근무 → 일정 순서로
  // 매출(2026-11-03)은 돈을 보는 분(대표님 · 회계매니저)만 · 매뉴얼(2026-11-11)은 코치진 모두
  // 탭이 다섯 이상이면 '전략 회의'는 '전략'으로 줄인다(390px 한 줄)
  // PT 기록 예시 화면 — 근무 탭이 없는 코치진이 ?tab=work&demo=1 로 왔을 때만 (지어낸 자료 · 서버를 부르지 않는다)
  const ptDemoOnly = staff && !hasWork && opsKnown && params.get("tab") === "work" && params.get("demo") === "1";
  const fiveTabs = [hasOffice, staff, hasWork || ptDemoOnly, staff || hasWork, hasSales, hasCrm, staff].filter(Boolean).length >= 5;
  const tabs: Array<{ v: OfficeTab; label: string; badge: number }> = [
    ...(hasOffice ? [{ v: "office" as const, label: "사무실", badge: 0 }] : []),
    ...(staff ? [{ v: "strategy" as const, label: fiveTabs ? "전략" : "전략 회의", badge: strategyBadge }] : []),
    ...(hasWork || ptDemoOnly ? [{ v: "work" as const, label: "근무", badge: 0 }] : []),
    ...(staff || hasWork ? [{ v: "plan" as const, label: "일정", badge: 0 }] : []),
    ...(hasSales ? [{ v: "sales" as const, label: "매출", badge: 0 }] : []),
    ...(hasCrm ? [{ v: "crm" as const, label: "CRM", badge: 0 }] : []),
    ...(staff ? [{ v: "manual" as const, label: "매뉴얼", badge: 0 }] : []),
  ];
  const want = params.get("tab");
  const wanted: OfficeTab =
    want === "strategy"
      ? "strategy"
      : want === "work"
        ? "work"
        : want === "plan"
          ? "plan"
          : want === "sales"
            ? "sales"
            : want === "crm"
              ? "crm"
              : want === "manual"
                ? "manual"
                : "office";
  const tab: OfficeTab = tabs.some((t) => t.v === wanted) ? wanted : tabs[0]?.v ?? "strategy";
  const setTab = (t: OfficeTab) =>
    setParams(
      (p) => {
        if (t === "office") p.delete("tab");
        else p.set("tab", t);
        p.delete("minutes");
        p.delete("contract");
        p.delete("ch");
        p.delete("crm");
        p.delete("g");
        p.delete("view");
        p.delete("book");
        p.delete("m");
        return p;
      },
      { replace: true },
    );
  // 보이는 다른 탭 조각은 미리 — 눌렀을 때 기다리지 않게(첫 화면이 자리 잡은 뒤)
  const tabKeys = tabs.map((t) => t.v).join(",");
  useEffect(() => {
    const t = window.setTimeout(() => {
      for (const k of tabKeys.split(",")) if (k in TABS_LATER) void TABS_LATER[k as keyof typeof TABS_LATER].preload();
    }, 2500);
    return () => window.clearTimeout(t);
  }, [tabKeys]);
  // 회의록의 '확인하러 가기'(→ 전략 회의)로 탭이 바뀌면 열려 있던 회의록을 닫는다
  useEffect(() => {
    // 내 사무실을 아직 모를 때(앱을 막 켠 때)는 닫지 않는다 — 알림으로 연 회의록이 바로 사라졌다 (2026-12-28)
    if (officeKnown && tab !== "office") setMinutesId(null);
  }, [tab, officeKnown]);
  const closeMinutes = () => {
    setMinutesId(null);
    if (minutesParam)
      setParams(
        (p) => {
          p.delete("minutes");
          return p;
        },
        { replace: true },
      );
  };

  const setBranch = (b: string) => {
    setBranchState(b);
    saveOfficeBranch(b);
  };

  // 실시간 접속 목록이 아직 안 왔으면 나만이라도 앉혀 둔다 (화면을 연 사람은 지금 들어와 있다)
  const online = useMemo(() => {
    if (!state) return presence.online;
    if (presence.online.has(state.me)) return presence.online;
    const s = new Set(presence.online);
    s.add(state.me);
    return s;
  }, [presence.online, state]);

  const myStatus = state?.people.find((p) => p.user_id === state.me)?.status ?? "on";
  const onlineCount = state ? state.people.filter((p) => online.has(p.user_id)).length : 0;
  const pastMeetings = (list.data ?? []).filter((m) => m.closed_at);

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate("/home", { replace: true });
  };

  return (
    <AppPage
      header={
        <PageHeader
          title="153운영본부"
          subtitle={
            tab === "office" && state
              ? `${state.label} · 지금 ${onlineCount}명 사무실에 있어요`
              : tab === "work"
                ? "근무 시간 · 시간표 · 대타 · 연장"
                : tab === "plan"
                  ? "팀 일정 · 내 일정"
                  : tab === "sales"
                    ? params.get("view") === "ledger"
                      ? "사업자 가계부 · 통장 · 비용"
                      : params.get("view") === "tax"
                        ? "현금영수증 · 세금 달력"
                      : "일반 수강권 · PT 매출"
                    : tab === "crm"
                      ? "153OS CRM · 할 일 · 회원 · 고객"
                      : tab === "manual"
                      ? "153 매뉴얼 · 읽기 · 확인 문제 · 서명"
                      : "코치님 · 지점장님 · 대표님만"
          }
          sticky
          leftAction={
            <button
              type="button"
              onClick={goBack}
              aria-label="뒤로"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary transition-transform active:scale-95"
            >
              <ChevronLeft className="h-5 w-5 text-secondary-foreground" />
            </button>
          }
        />
      }
    >
      {!staffKnown ||
      (staff && !officeKnown) ||
      (!staff && !opsKnown) ||
      (want === "work" && !opsKnown) ||
      (want === "sales" && !salesKnown) ||
      (want === "crm" && !crmKnown) ? (
        <div className="space-y-3" aria-hidden>
          <div className="h-12 animate-pulse rounded-2xl bg-card shadow-elev-1" />
          <div className="aspect-[4/5] w-full animate-pulse rounded-3xl bg-card shadow-elev-1" />
        </div>
      ) : !staff && !hasWork ? (
        <div className="rounded-3xl bg-card px-5 py-10 text-center shadow-elev-1">
          <p className="text-body font-bold text-foreground">153운영본부에 들어올 수 없어요</p>
          <p className="mt-1.5 text-label leading-relaxed text-muted-foreground">코치님 · 지점장님 · 대표님만 들어올 수 있어요</p>
        </div>
      ) : (
      <div className="space-y-4">
        {askSales && salesQ.isError && (
          <div role="status" className="flex items-center justify-between gap-2 text-label text-muted-foreground">
            매출 조회 권한을 확인하지 못했어요.
            <button type="button" disabled={salesQ.isFetching} onClick={() => void salesQ.refetch()} className="shrink-0 py-2 font-bold text-primary">
              다시 확인
            </button>
          </div>
        )}
        {/* 탭 — 사무실 · 전략 회의 · 근무 · 일정 · 매출 (보이는 것만) */}
        {tabs.length > 1 && (
          <div
            role="tablist"
            aria-label="153운영본부"
            className={cn(
              "grid gap-1 rounded-2xl bg-secondary/70 p-1",
              tabs.length >= 7
                ? "grid-cols-7"
                : tabs.length === 6
                ? "grid-cols-6"
                : tabs.length === 5
                  ? "grid-cols-5"
                  : tabs.length === 4
                    ? "grid-cols-4"
                    : tabs.length === 3
                      ? "grid-cols-3"
                      : "grid-cols-2",
            )}
          >
            {tabs.map((t) => (
              <button
                key={t.v}
                type="button"
                role="tab"
                aria-selected={tab === t.v}
                onClick={() => tab !== t.v && setTab(t.v)}
                className={cn(
                  "flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl font-black transition-all active:scale-[0.98]",
                  // 일곱 칸(대표님: 사무실 · 전략 · 근무 · 일정 · 매출 · CRM · 매뉴얼)은 작은 글씨 — 390px · 글씨 '크게'에서도 한 줄
                  tabs.length >= 7 ? "gap-0.5 text-micro tracking-tight" : tabs.length >= 4 ? "text-label" : "text-body",
                  tab === t.v ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground",
                )}
              >
                {t.label}
                {t.badge > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-micro font-black tabular-nums text-destructive-foreground">
                    {t.badge > 99 ? "99+" : t.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        {/* 오늘 청소 — 내 차례가 남은 코치님은 어느 탭에서나 · 관리자는 근무 · 일정 탭에서 (볼 것이 없으면 안 그린다, 2026-11-16) */}
        <OpsCleanEntry enabled={staff || hasWork} tab={tab} />
        {/* 복스로우 코치 지원 — 코치진만 · 첫 탭에서 (볼 것이 없으면 안 그린다, 2026-12-16) */}
        {tab === tabs[0]?.v && <OpsBoxrawEntry enabled={staff || hasWork} />}
        {!hasOffice && tab === "strategy" && (
          <p className="px-1 text-label text-muted-foreground">사무실 · 회의는 아직 우리 지점에 열리지 않았어요</p>
        )}

      {tab === "work" && ptDemoOnly ? (
        <Suspense fallback={<TabLoading />}>
          <div className="space-y-4">
            <OpsPtBookDemo />
            <OpsPtRecordDemo />
          </div>
        </Suspense>
      ) : tab === "work" && opsMe ? (
        <Suspense fallback={<TabLoading />}>
          <OpsWorkTab me={opsMe} />
        </Suspense>
      ) : tab === "sales" ? (
        <Suspense fallback={<TabLoading />}>
          <OpsSalesTab branches={salesBranches} />
        </Suspense>
      ) : tab === "crm" && crmScope?.on ? (
        <Suspense
          fallback={
            <div className="space-y-3" aria-hidden>
              <div className="h-36 animate-pulse rounded-2xl bg-card" />
              <div className="h-72 animate-pulse rounded-2xl bg-card" />
            </div>
          }
        >
          <OpsCrmTab scope={crmScope} />
        </Suspense>
      ) : tab === "plan" ? (
        <Suspense fallback={<TabLoading />}>
          <OpsPlanTab />
        </Suspense>
      ) : tab === "manual" ? (
        <Suspense
          fallback={
            <div className="space-y-3" aria-hidden>
              <div className="h-48 animate-pulse rounded-3xl bg-card shadow-elev-1" />
              <div className="h-72 animate-pulse rounded-3xl bg-card shadow-elev-1" />
            </div>
          }
        >
          <ManualTab reviewerFallback={adminRole} />
        </Suspense>
      ) : tab === "strategy" ? (
        <Suspense fallback={<TabLoading />}>
          <StrategyRoom />
        </Suspense>
      ) : stateQ.isLoading ? (
        <div className="space-y-3" aria-hidden>
          <div className="aspect-[4/5] w-full animate-pulse rounded-3xl bg-card shadow-elev-1" />
          <div className="h-24 animate-pulse rounded-3xl bg-card shadow-elev-1" />
        </div>
      ) : stateQ.isError || !state ? (
        <div className="rounded-3xl bg-card px-5 py-10 text-center shadow-elev-1">
          <p className="text-[15px] font-bold text-foreground">사무실에 들어올 수 없어요</p>
          <p className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-muted-foreground">
            {(stateQ.error as Error | null)?.message ?? "우리 지점 코치님 · 지점장님만 들어올 수 있어요"}
          </p>
          <button
            type="button"
            onClick={() => void stateQ.refetch()}
            className="mt-4 rounded-2xl bg-secondary px-4 py-2 text-[13px] font-bold text-foreground active:scale-95"
          >
            다시 불러오기
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 대표님 — 지점 고르기 (켜진 지점이 둘 이상일 때) */}
          {state.branches.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {state.branches.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBranch(b)}
                  className={cn(
                    "shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-bold active:scale-95",
                    b === state.branch
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-foreground",
                  )}
                >
                  {b.replace("153복싱짐", "").trim()}
                </button>
              ))}
            </div>
          )}

          <OfficeScene state={state} online={online} voice={{ calls: presence.calls }} className="rounded-3xl shadow-elev-1" />

          {/* 내 상태 말풍선 */}
          <div className="rounded-3xl bg-card p-3.5 shadow-elev-1">
            <p className="px-0.5 text-[12.5px] font-bold text-muted-foreground">내 자리 말풍선</p>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={setStatus.isPending}
                  onClick={() =>
                    s !== myStatus &&
                    setStatus.mutate(s, { onError: (e) => toast.error((e as Error).message) })
                  }
                  className={cn(
                    "h-10 rounded-2xl border text-[13px] font-black transition-colors active:scale-[0.98] disabled:opacity-70",
                    s === myStatus
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-foreground",
                  )}
                >
                  {OFFICE_STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            {!presence.connected && (
              <p className="mt-2 px-0.5 text-[11.5px] text-muted-foreground">실시간 연결 중… 접속 표시가 조금 늦을 수 있어요</p>
            )}
          </div>

          {/* 회의 */}
          {state.meeting ? (
            <MeetingSummaryCard state={state} online={online} onEnter={() => navigate("/office/room")} />
          ) : (
            <div className="rounded-3xl bg-card p-4 shadow-elev-1">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-secondary">
                  <Users className="h-[18px] w-[18px] text-muted-foreground" />
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] font-black text-foreground">지금은 열린 회의가 없어요</p>
                  <p className="text-[12px] text-muted-foreground">
                    {state.role === "host"
                      ? "회의를 열면 지도진에게 휴대폰 알림이 가요"
                      : "대표님이나 지점장님이 회의를 열면 알림이 와요"}
                  </p>
                </div>
              </div>
              {state.role === "host" && (
                <button
                  type="button"
                  onClick={() => setOpenSheet(true)}
                  className="mt-3.5 flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl bg-foreground text-[15px] font-black text-background active:scale-[0.99]"
                >
                  <Plus className="h-4 w-4" /> 회의 열기
                </button>
              )}
            </div>
          )}

          {/* 정기 회의 예약 — 미리 알림 · 시간에 회의 열기 (2026-10-27) */}
          <ScheduleSection state={state} />

          {/* 지난 회의록 */}
          <section>
            <h2 className="px-1 text-[15px] font-black text-foreground">지난 회의록</h2>
            {list.isLoading ? (
              <div className="mt-2 h-16 animate-pulse rounded-3xl bg-card shadow-elev-1" />
            ) : pastMeetings.length === 0 ? (
              <p className="mt-2 rounded-3xl bg-card px-4 py-5 text-center text-[12.5px] text-muted-foreground shadow-elev-1">
                끝난 회의가 여기에 회의록으로 남아요
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-border/70 overflow-hidden rounded-3xl bg-card shadow-elev-1">
                {pastMeetings.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => setMinutesId(m.id)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-secondary/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14.5px] font-bold text-foreground">{m.title}</p>
                        <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                          {officeDateTime(m.opened_at)} · {officeDuration(m.opened_at, m.closed_at)} · 참석 {m.attendees}명
                          {m.decisions > 0 ? ` · 정한 것 ${m.decisions}` : ""} · {m.scheduled ? "정기 회의" : officeName(m.opened_by)}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      </div>
      )}

      {state && (
        <OpenMeetingSheet
          open={openSheet}
          onClose={() => setOpenSheet(false)}
          branch={state.branch}
          label={state.label}
          lastLink={state.last_video_url}
          onOpened={() => navigate("/office/room")}
        />
      )}
      <MinutesSheet meetingId={minutesId} onClose={closeMinutes} />
    </AppPage>
  );
};

export default OfficePage;

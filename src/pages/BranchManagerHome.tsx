import { useState, useMemo, useEffect } from "react";
import CoachLevelReviewInbox from "@/components/CoachLevelReviewInbox";
import DailyOperationsBoard from "@/components/DailyOperationsBoard";
import AtRiskMembersPanel from "@/components/AtRiskMembersPanel";
import GoodsOrdersPanel from "@/components/admin/GoodsOrdersPanel";
import GoodsAdminEntryCard from "@/components/admin/GoodsAdminEntryCard";
import MarketOrdersPanel from "@/components/admin/MarketOrdersPanel";
import MarketAdminEntryCard from "@/components/admin/MarketAdminEntryCard";
import ReviewMissionAdminCard from "@/components/reviewMission/ReviewMissionAdmin";
import DailyReportCard from "@/components/DailyReportCard";
import TodayListPanel from "@/components/manager/TodayListPanel";
import Test153MeasurePanel from "@/components/test153/Test153MeasurePanel";
import BroadcastNotification from "@/components/BroadcastNotification";
import MembershipRequestsInbox from "@/components/MembershipRequestsInbox";
import CoachDraftsInbox from "@/components/CoachDraftsInbox";
import LevelAdminPanel from "@/components/admin/LevelAdminPanel";
import StaffRosterPanel from "@/components/admin/StaffRosterPanel";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Users, User, ChevronRight, Inbox, UserCheck, UserX, Download, AlertTriangle, BarChart3 } from "lucide-react";
import { formatRank, RANK_ICONS, isManagerRole } from "@/lib/rankLabels";
import { fetchAllRows, inChunks } from "@/lib/supabasePaging";
import { isStaffProfile, staffChampionLine } from "@/lib/staffDisplay";
import { Input } from "@/components/ui/input";
import ApprovalInbox from "@/components/ApprovalInbox";
import BulkMemberImport from "@/components/admin/BulkMemberImport";
import DmHeaderButton from "@/components/dm/DmHeaderButton";
import NotificationBellButton from "@/components/notifications/NotificationBellButton";
import PushOptInCard from "@/components/notifications/PushOptInCard";
import LeaderHome from "@/components/leader/LeaderHome";
import { ViewAsMemberButton } from "@/components/admin/ViewAsMember";
import { toast } from "sonner";

const RANK_ORDER_MAP: Record<string, number> = { white: 0, blue: 1, red: 2, black: 3 };

type FilterType = "all" | "staff" | "pending" | "active" | "boss_ready" | "unapproved" | "body_info" | "body_missing";

/** 신체 정보를 넣은 회원 — 마지막으로 넣은 때 · 키/몸무게 여부 (값은 받지 않는다) */
type BodyEntered = { at: string; height: boolean; weight: boolean };
const kstMonthDay = (iso: string) => {
  const k = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()}`;
};

/** KST 오늘 0시 / 이번 주 월요일 0시 (ISO) — 기기 시간대와 무관 */
const KST_MS = 9 * 3600 * 1000;
const kstTodayStartIso = () => {
  const k = new Date(Date.now() + KST_MS);
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - KST_MS).toISOString();
};
const kstWeekStartIso = () => {
  const k = new Date(Date.now() + KST_MS);
  const sinceMonday = (k.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() - sinceMonday) - KST_MS).toISOString();
};
type SortType = "recent_submission" | "level_desc" | "pending_count";
// today_new · today_submissions — 운영 리포트 칸을 눌러야 열리는 명단 (탭 버튼은 없음, 2026-10-15)
// test153 — '153 PB 측정' 카드를 눌러 여는 코치 측정 화면 (2026-10-15)
// broadcast — '유효회원 전체 메시지' 카드 (대표님·지점장만, 2026-10-15)
// goods — '굿즈 신청' 카드(사전예약이 열려 있는 동안 · 마감 뒤 45일), 2026-11-12
// market — '153 마켓 주문함' 카드(우리 지점 마켓이 켜져 있을 때) · 새 주문 알림 링크 /manager?tab=market, 2026-11-17
type MainTab = "members" | "inbox" | "level_review" | "operations" | "at_risk" | "today_new" | "today_submissions" | "test153" | "broadcast" | "goods" | "market";
const MAIN_TABS: readonly MainTab[] = ["members", "inbox", "level_review", "operations", "at_risk", "today_new", "today_submissions", "test153", "broadcast", "goods", "market"];
/** 알림에서 바로 여는 탭 — /manager?tab=level_review (타이틀매치 심사 신청 알림, 2026-10-14) */
const tabFromParam = (raw: string | null): MainTab | null =>
  MAIN_TABS.find((t) => t === raw) ?? null;

const BranchManagerHome = () => {
  const navigate = useNavigate();
  const { user, profile, role } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterType>("all");
  const [sort, setSort] = useState<SortType>("level_desc");
  const [params] = useSearchParams();
  const tabParam = tabFromParam(params.get("tab"));
  const [mainTab, setMainTab] = useState<MainTab>(() => tabParam ?? "members");
  // 운영 리포트 칸 → 그 탭으로 바꾸고 탭 자리까지 내려 준다 (2026-10-15)
  // follow: 알림 · 메뉴 링크(/manager?tab=…)로 들어왔을 때. 위 카드들이 늦게 그려져 탭이 밀려 내려가도
  //   1.6초 동안 따라간다 · 화면을 만지면 바로 멈춘다 (2026-12-03 대표님 「운영보드 클릭하면 열리지도 않아」 —
  //   탭만 바뀌고 화면은 맨 위에 그대로라 아무 일도 없는 것처럼 보였다)
  const openTab = (t: MainTab, follow = false) => {
    setMainTab(t);
    const go = () => {
      const el = Array.from(document.querySelectorAll<HTMLElement>("[data-manager-tabs]")).find((n) => n.offsetParent !== null);
      el?.scrollIntoView({ behavior: follow ? "auto" : "smooth", block: "start" });
    };
    window.setTimeout(go, 60);
    if (!follow) return;
    let stopped = false;
    const halt = () => {
      stopped = true;
    };
    window.addEventListener("touchstart", halt, { once: true, passive: true });
    window.addEventListener("wheel", halt, { once: true, passive: true });
    for (const ms of [400, 900, 1600]) window.setTimeout(() => !stopped && go(), ms);
    window.setTimeout(() => {
      window.removeEventListener("touchstart", halt);
      window.removeEventListener("wheel", halt);
    }, 1700);
  };
  // 이미 이 화면에 있을 때 알림을 눌러도(주소만 바뀜) 그 탭으로 · 탭 자리까지 내려 준다
  useEffect(() => {
    if (!tabParam) return;
    if (tabParam === "members") setMainTab("members");
    else openTab(tabParam, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam]);
  // 수강권 홀딩·양도·환불 신청 알림(/manager?focus=membership · 2026-11-30) → 신청 칸으로 내려 준다.
  // 칸은 신청 목록을 받은 뒤에야 그려지므로 0.25초마다 최대 4초 찾는다(화면 두 벌 중 보이는 쪽).
  const focusParam = params.get("focus");
  useEffect(() => {
    if (focusParam !== "membership") return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      const el = Array.from(document.querySelectorAll<HTMLElement>("[data-membership-requests]")).find((n) => n.offsetParent !== null);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      if (el || tries >= 16) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [focusParam]);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  const branchName = profile?.branch_name || "";
  const isSuperAdmin = role === "super_admin" || role === "admin";
  // 유효회원 전체 메시지는 대표님(전체관리자)·지점장만 — 코치는 카드가 안 보인다 (서버도 막는다)
  const canBroadcast = isSuperAdmin || role === "branch_manager";

  // Branch stats
  const { data: stats } = useQuery({
    queryKey: ["branch-stats", branchName, isSuperAdmin],
    enabled: !!branchName && isManagerRole(role),
    queryFn: async () => {
      if (isSuperAdmin) {
        // Super admin: aggregate stats from all branches
        // 총원·미승인은 count 헤더로 센다. 행을 받아 length 로 세면 PostgREST 1,000행 상한 때문에
        // 회원이 3,000명이어도 "전체 회원 1000" 으로 보였다 (2026-09-23 대표님 제보).
        const [profilesRes, unapprovedRes, pendingMissionsRes, pendingQuestsRes, xpRes, submissionsRes] = await Promise.all([
          // 지도진(is_staff)은 회원이 아니다 — "전체 회원" 에서 빼고, 목록도 지도진 필터로 분리한다.
          // 쓰지 않는 예전 계정(merged_into)은 회원 수 · 승인 대기에서 뺀다 (2026-10-26)
          supabase.from("profiles").select("user_id", { count: "exact", head: true }).not("is_staff", "is", true).is("merged_into", null).is("account_kind", null),
          // 가입 승인 대기는 지도진도 센다 — 새로 가입한 코치님도 승인해야 앱을 쓴다(승인함 목록과 같은 기준).
          supabase.from("profiles").select("user_id", { count: "exact", head: true }).eq("is_approved", false).is("merged_into", null).is("account_kind", null),
          supabase.from("mission_submissions").select("id", { count: "exact", head: true }).eq("status", "pending"),
          supabase.from("quest_submissions").select("id", { count: "exact", head: true }).eq("status", "pending"),
          // 이번 주(KST 월요일 0시부터) 레벨업 — 지점 통계(get_branch_stats)와 같은 기준
          supabase.from("xp_logs").select("id", { count: "exact", head: true }).like("reason", "%레벨업%").gte("created_at", kstWeekStartIso()),
          supabase.from("mission_submissions").select("id", { count: "exact", head: true }).gte("requested_at", kstTodayStartIso()),
        ]);
        return {
          total_members: profilesRes.count || 0,
          pending_count: (unapprovedRes.count || 0) + (pendingMissionsRes.count || 0) + (pendingQuestsRes.count || 0),
          weekly_levelups: xpRes.count || 0,
          today_submissions: submissionsRes.count || 0,
        };
      }
      const { data, error } = await supabase.rpc("get_branch_stats", { _branch_name: branchName });
      if (error) throw error;
      return data as { total_members: number; pending_count: number; weekly_levelups: number; today_submissions: number };
    },
  });

  // Members list
  const { data: members, isLoading, isError: membersError } = useQuery({
    queryKey: ["branch-members", branchName, isSuperAdmin],
    enabled: (!!branchName || isSuperAdmin) && isManagerRole(role),
    queryFn: async () => {
      // 1,000행씩 끝까지 읽는다 — 한 번에 받으면 1,000명에서 잘려 나머지 회원은 목록에 안 나왔다.
      // 정렬은 created_at 동률(일괄등록 2,000명)이 많아 user_id 를 2차 키로 고정한다.
      const profiles = await fetchAllRows((from, to) => {
        // 지도진은 회원 목록에서 분리 — "지도진" 필터(StaffRosterPanel)에서 따로 본다.
        // 쓰지 않는 예전 계정(merged_into — 같은 회원이 다른 번호로 새로 가입)도 목록에서 뺀다 (2026-10-26)
        let q = supabase.from("profiles").select("*").not("is_staff", "is", true).is("merged_into", null)
          .order("created_at", { ascending: false }).order("user_id", { ascending: true })
          .range(from, to);
        if (!isSuperAdmin) q = q.eq("branch_name", branchName);
        return q;
      });

      const userIds = profiles.map(p => p.user_id);
      if (!userIds.length) return [];

      // .in() 은 URL 길이 한도가 있어 150명씩 나눠 부른다.
      const [progressRows, missionPending, questPending, roleRows, providerRes] = await Promise.all([
        inChunks(userIds, ids => supabase.from("member_progress").select("*").in("user_id", ids)),
        inChunks(userIds, ids => supabase.from("mission_submissions").select("user_id").in("user_id", ids).eq("status", "pending")),
        inChunks(userIds, ids => supabase.from("quest_submissions").select("user_id").in("user_id", ids).eq("status", "pending")),
        inChunks(userIds, ids => supabase.from("user_roles").select("user_id, role").in("user_id", ids)),
        // RPC 결과도 1,000행 상한에 걸린다 — 150명씩 나눠 부른다(3,000명이면 뒤 2,000명의 가입 경로가 비었다).
        inChunks(userIds, ids => supabase.rpc("get_signup_providers", { _user_ids: ids }) as unknown as PromiseLike<{ data: { user_id: string; signup_provider: string }[] | null; error: { message: string } | null }>),
      ]);

      const progressMap = new Map<string, (typeof progressRows)[number]>();
      progressRows.forEach(p => progressMap.set(p.user_id, p));

      const pendingMap = new Map<string, number>();
      [...missionPending, ...questPending].forEach(s => {
        pendingMap.set(s.user_id, (pendingMap.get(s.user_id) || 0) + 1);
      });

      const roleMap = new Map<string, string>();
      roleRows.forEach((r: any) => roleMap.set(r.user_id, r.role));
      const providerMap = new Map<string, string>();
      providerRes.forEach((r) => providerMap.set(r.user_id, r.signup_provider));

      return profiles.map(p => {
        const prog = progressMap.get(p.user_id) || null;
        return {
          ...p,
          prog,
          pendingCount: pendingMap.get(p.user_id) || 0,
          globalLevel: prog ? RANK_ORDER_MAP[prog.current_rank] * 10 + prog.current_level : 0,
          memberRole: roleMap.get(p.user_id) || "member",
          signupProvider: providerMap.get(p.user_id) || "email",
        };
      });
    },
  });


  // 신체 정보 넣은 회원 (2026-10-28 대표님 "회원님들이 신체정보 입력했는지 안했는지 내가 확인할수는 없나?")
  //   서버 get_body_info_entered — 전체관리자 · 관리자 = 전 지점, 지점장 = 자기 지점 (회원 내정보와 같은 권한 · 같은 공개 기준)
  //   안 넣음 (01:05 "입력안한건 안보이나?") — 앱에 들어온 적 있는 회원 중 아직 안 넣은 회원만 (명단으로만 만든 계정은 빼고)
  const canSeeBody = isSuperAdmin || role === "branch_manager";
  const { data: bodyInfo } = useQuery({
    queryKey: ["body-info-entered", isSuperAdmin, branchName],
    enabled: canSeeBody,
    staleTime: 60_000,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("get_body_info_entered");
      if (error) throw error;
      const rows: { user_id: string; at: string; height: boolean; weight: boolean }[] = Array.isArray(data?.rows) ? data.rows : [];
      const missing: { user_id: string }[] = Array.isArray(data?.missing) ? data.missing : [];
      return {
        entered: new Map<string, BodyEntered>(rows.map((r) => [r.user_id, { at: r.at, height: !!r.height, weight: !!r.weight }])),
        missing: new Set<string>(missing.map((r) => r.user_id)),
      };
    },
  });
  const bodyEntered = bodyInfo?.entered;
  const bodyMissing = bodyInfo?.missing;
  const bodyCount = useMemo(
    () => (bodyEntered ? members?.filter((m) => bodyEntered.has(m.user_id)).length ?? 0 : 0),
    [members, bodyEntered],
  );
  const bodyMissingCount = useMemo(
    () => (bodyMissing ? members?.filter((m) => bodyMissing.has(m.user_id)).length ?? 0 : 0),
    [members, bodyMissing],
  );

  const filtered = useMemo(() => {
    if (!members) return [];
    let list = [...members];

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(m =>
        m.name?.toLowerCase().includes(q) ||
        m.nickname?.toLowerCase().includes(q) ||
        m.phone_number?.includes(q)
      );
    }

    if (filter === "pending") list = list.filter(m => m.pendingCount > 0);
    else if (filter === "unapproved") list = list.filter(m => !(m as any).is_approved);
    else if (filter === "boss_ready") list = list.filter(m => m.prog?.current_level === 10);
    else if (filter === "active") list = list.filter(m => m.prog && m.prog.streak_days > 0);
    else if (filter === "body_info") list = list.filter(m => !!bodyEntered?.has(m.user_id));
    else if (filter === "body_missing") list = list.filter(m => !!bodyMissing?.has(m.user_id));

    if (sort === "level_desc") list.sort((a, b) => b.globalLevel - a.globalLevel);
    else if (sort === "pending_count") list.sort((a, b) => b.pendingCount - a.pendingCount);

    return list;
  }, [members, search, filter, sort, bodyEntered, bodyMissing]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  useEffect(() => { setPage(1); }, [search, filter, sort]);

  const unapprovedCount = useMemo(() => members?.filter(m => !(m as any).is_approved).length || 0, [members]);

  const FILTERS: { key: FilterType; label: string }[] = [
    { key: "all", label: "전체" },
    { key: "staff", label: "🥊 지도진" },
    { key: "unapproved", label: `가입승인 (${unapprovedCount})` },
    { key: "pending", label: "미션대기" },
    { key: "boss_ready", label: "보스전 대기" },
    { key: "active", label: "최근 활동" },
    ...(canSeeBody
      ? [
          { key: "body_info" as FilterType, label: `신체 정보 넣음 (${bodyCount})` },
          { key: "body_missing" as FilterType, label: `신체 정보 안 넣음 (${bodyMissingCount})` },
        ]
      : []),
  ];

  const handleApproveMember = async (userId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const { error } = await supabase.rpc("approve_member", { _member_id: userId });
      if (error) throw error;
       toast.success("회원 가입을 승인했습니다");
       queryClient.invalidateQueries({ queryKey: ["branch-members"] });
       queryClient.invalidateQueries({ queryKey: ["branch-stats"] });
       queryClient.invalidateQueries({ queryKey: ["approval-inbox"] });
       queryClient.refetchQueries({ queryKey: ["branch-members"] });
       queryClient.refetchQueries({ queryKey: ["branch-stats"] });
       queryClient.refetchQueries({ queryKey: ["approval-inbox"] });
    } catch (err: any) {
      toast.error(err.message || "승인 실패");
    }
  };

  const handleRejectMember = async (userId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const { error } = await supabase.rpc("reject_member", { _member_id: userId });
      if (error) throw error;
       toast.success("회원 가입을 거절했습니다");
       queryClient.invalidateQueries({ queryKey: ["branch-members"] });
       queryClient.invalidateQueries({ queryKey: ["branch-stats"] });
       queryClient.invalidateQueries({ queryKey: ["approval-inbox"] });
       queryClient.refetchQueries({ queryKey: ["branch-members"] });
       queryClient.refetchQueries({ queryKey: ["branch-stats"] });
       queryClient.refetchQueries({ queryKey: ["approval-inbox"] });
    } catch (err: any) {
      toast.error(err.message || "거절 실패");
    }
  };

  const handleExportCsv = () => {
    // 지도진 필터는 회원 목록(filtered)과 따로 그려진다 — 그대로 내보내면 지도진이 아니라 회원 전체가 나간다.
    if (filter === "staff") { toast.info("지도진은 CSV로 내보내지 않아요. 회원 필터에서 내보내 주세요."); return; }
    if (!filtered?.length) { toast.info("내보낼 데이터가 없습니다"); return; }
    const RANK_LABELS: Record<string, string> = { white: "화이트", blue: "블루", red: "레드", black: "블랙" };
    const header = "이름,닉네임,지점,리그,레벨,XP,연속일,승인\n";
    const rows = filtered.map(m => [
      m.name, m.nickname, m.branch_name,
      RANK_LABELS[m.prog?.current_rank || "white"],
      m.prog?.current_level || 1, m.prog?.total_xp || 0,
      m.prog?.streak_days || 0, (m as any).is_approved ? "Y" : "N",
    ].join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url;
    a.download = `회원목록_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
    toast.success("CSV 내보내기 완료");
  };

  const handleMemberClick = (userId: string) => {
    if (window.innerWidth >= 1024) {
      setSelectedMemberId(userId);
    } else {
      navigate(`/manager/member/${userId}`);
    }
  };

  // ── Member List Panel (shared between mobile and desktop) ──
  // 렌더 함수로 부른다({renderMemberList()}). 컴포넌트(<MemberListContent />)로 만들면 부모가 렌더될 때마다
  // 새 컴포넌트 타입이 되어 검색창이 글자마다 리마운트 → 한 글자 치면 포커스가 빠지고 키보드가 내려갔다 (2026-09-23).
  const renderMemberList = () => (
    <>
      {/* Search */}
      <div className="mb-3 relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="이름, 닉네임, 전화번호 검색"
          className="pl-9 rounded-xl"
        />
      </div>

      {/* Filters */}
      <div className="mb-3 flex gap-1.5 overflow-x-auto scrollbar-hide">
        {FILTERS.map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-all active:scale-95 ${
              filter === f.key ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {(filter === "body_info" || filter === "body_missing") && (
        <p className="-mt-1 mb-3 px-1 text-[11px] leading-relaxed text-muted-foreground">
          {filter === "body_info"
            ? "키 · 몸무게를 넣은 회원이에요. 값은 회원을 눌러 '내정보'에서 봐요."
            : "앱에 들어온 적 있는데 키 · 몸무게를 아직 안 넣은 회원이에요."}{" "}
          신체 정보를 비공개로 한 회원은 두 목록 모두에 나오지 않아요.
        </p>
      )}

      {filter === "staff" ? (
        <StaffRosterPanel search={search} />
      ) : (
      <>
      {/* Sort */}
      <div className="mb-4 flex gap-1.5">
        {([
          { key: "level_desc" as SortType, label: "레벨순" },
          { key: "pending_count" as SortType, label: "승인대기순" },
        ]).map(s => (
          <button
            key={s.key}
            onClick={() => setSort(s.key)}
            className={`rounded-lg px-2.5 py-1 text-[10px] font-medium transition-all ${
              sort === s.key ? "bg-primary/10 text-primary" : "text-muted-foreground"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* 총 인원 + 페이지 */}
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-xs font-bold text-foreground">총 {filtered.length}명</span>
        {filtered.length > PAGE_SIZE && (
          <span className="text-[11px] text-muted-foreground">{safePage} / {totalPages} 페이지</span>
        )}
      </div>

      {/* Member List */}
      <div className="space-y-2">
        {isLoading ? (
          Array(5).fill(0).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted" />)
        ) : membersError ? (
          <div className="rounded-2xl border border-dashed border-destructive/40 p-8 text-center">
            <p className="text-sm text-destructive">회원 목록을 불러오지 못했어요. 잠시 후 다시 열어 주세요.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center">
            <span className="text-3xl">👥</span>
            <p className="mt-2 text-sm text-muted-foreground">
              {search
                ? "검색 결과가 없습니다"
                : filter === "body_info"
                  ? "아직 신체 정보를 넣은 회원이 없어요"
                  : filter === "body_missing"
                    ? "앱을 쓰는 회원은 모두 신체 정보를 넣었어요"
                    : "회원이 없습니다"}
            </p>
          </div>
        ) : (
          pageItems.map(m => {
            const isApproved = (m as any).is_approved;
            // 지도진(profiles.is_staff)은 회원이 아니라 "코치님·지점장님" 으로, 이용권은 무제한으로 보인다.
            const staff = isStaffProfile(m);
            const memEnd = staff ? null : ((m as any).membership_end as string | null);
            const memDdays = memEnd ? Math.ceil((new Date(memEnd + "T23:59:59").getTime() - Date.now()) / 86400000) : null;
            return (
            <div
              key={m.id}
              className={`rounded-2xl border bg-card shadow-elev-1 transition-all ${
                selectedMemberId === m.user_id ? "border-primary ring-2 ring-primary/20" : "border-border"
              } ${!isApproved ? "border-amber-500/30 bg-amber-50/50" : ""}`}
            >
              <button
                onClick={() => handleMemberClick(m.user_id)}
                className="w-full p-4 text-left active:scale-[0.98] transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg">
                    {m.avatar_url ? (
                      <img src={m.avatar_url} alt="" className="h-11 w-11 rounded-full object-cover" />
                    ) : (
                      <span>{m.prog ? RANK_ICONS[m.prog.current_rank] : "⚪"}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-foreground truncate">{m.nickname || m.name}</span>
                      {staff ? (
                        <span className="shrink-0 rounded-full bg-reward/20 px-1.5 py-0.5 text-[9px] font-bold text-reward">{staffChampionLine(m)}</span>
                      ) : (m as any).memberRole === "branch_manager" || (m as any).memberRole === "coach" ? (
                        <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold text-primary">관장님</span>
                      ) : null}
                      {!isApproved && (
                        <span className="shrink-0 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-600">
                          승인대기
                        </span>
                      )}
                      {isApproved && m.pendingCount > 0 && (
                        <span className="shrink-0 rounded-full bg-status-pending/20 px-1.5 py-0.5 text-[9px] font-bold text-status-pending">
                          {m.pendingCount}건 대기
                        </span>
                      )}
                      {/* 신체 정보 넣음 (2026-10-28) — 마지막으로 넣은 날, 값은 회원 상세 '내정보'에서 */}
                      {(() => {
                        const b = bodyEntered?.get(m.user_id);
                        if (!b) return null;
                        return (
                          <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-400">
                            신체 정보 {kstMonthDay(b.at)}
                          </span>
                        );
                      })()}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                      {isSuperAdmin && m.branch_name && (
                        <>
                          <span className="font-medium text-primary/70">{m.branch_name}</span>
                          <span>·</span>
                        </>
                      )}
                      <span className="text-[10px]">{(m as any).signupProvider === "google" ? "Google" : (m as any).signupProvider === "apple" ? "Apple" : "일반"}</span>
                      <span>·</span>
                      {m.prog && (
                        <>
                          <span className="font-medium">{formatRank(m.prog.current_rank, m.prog.current_level)}</span>
                          <span>·</span>
                          <span>{m.globalLevel}/40</span>
                        </>
                      )}
                      {m.phone_number && (
                        <>
                          <span>·</span>
                          <span>{m.phone_number.replace(/(\d{3})\d{4}(\d{4})/, "$1****$2")}</span>
                        </>
                      )}
                      {staff && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-reward">무제한</span>
                        </>
                      )}
                      {memEnd && (
                        <>
                          <span>·</span>
                          <span className={memDdays !== null && memDdays < 0 ? "font-medium text-destructive" : memDdays !== null && memDdays <= 7 ? "font-medium text-status-pending" : ""}>
                            {memDdays !== null && memDdays < 0 ? `D+${-memDdays}` : `D-${memDdays}`}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </div>
              </button>
              {!isApproved && (
                <div className="flex gap-2 border-t border-border px-4 py-2.5">
                  <button
                    onClick={(e) => handleApproveMember(m.user_id, e)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground transition-all active:scale-95"
                  >
                    <UserCheck className="h-4 w-4" /> 승인
                  </button>
                  <button
                    onClick={(e) => handleRejectMember(m.user_id, e)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-destructive/10 py-2.5 text-sm font-bold text-destructive transition-all active:scale-95"
                  >
                    <UserX className="h-4 w-4" /> 거절
                  </button>
                </div>
              )}
            </div>
            );
          })
        )}
      </div>

      {filtered.length > PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-center gap-3">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={safePage <= 1}
            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-all active:scale-95 disabled:opacity-40"
          >
            이전
          </button>
          <span className="text-xs text-muted-foreground">{safePage} / {totalPages}</span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={safePage >= totalPages}
            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-all active:scale-95 disabled:opacity-40"
          >
            다음
          </button>
        </div>
      )}
      </>
      )}

      {/* Quick action: live board + member app + admin */}
      <div className="mt-6 space-y-2">
        <button
          onClick={() => navigate("/manager/live-board")}
          className="w-full rounded-2xl border border-primary/30 bg-primary/5 p-4 text-left shadow-elev-1 transition-all active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-2xl">📺</span>
              <div>
                <p className="text-sm font-bold text-foreground">라이브보드</p>
                <p className="text-xs text-muted-foreground">TV 화면 1 · 2 · 3 · 4 골라서 바로 보기</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-primary" />
          </div>
        </button>
        {isSuperAdmin && (
          <button
            onClick={() => navigate("/admin")}
            className="w-full rounded-2xl border border-reward/30 bg-reward/5 p-4 text-left shadow-elev-1 transition-all active:scale-[0.98]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-2xl">📊</span>
                <div>
                  <p className="text-sm font-bold text-foreground">전체관리자 대시보드</p>
                  <p className="text-xs text-muted-foreground">지점 비교 · 위험 회원 · 공지 · 이전 승인</p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-reward-foreground" />
            </div>
          </button>
        )}
        <button
          onClick={handleExportCsv}
          className="w-full rounded-2xl border border-border bg-card p-4 text-left shadow-elev-1 transition-all active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Download className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-bold text-foreground">회원 목록 CSV 내보내기</p>
                <p className="text-xs text-muted-foreground">현재 필터 적용된 회원 목록 다운로드</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground" />
          </div>
        </button>
        <button
          onClick={() => setShowImport(true)}
          className="w-full rounded-2xl border border-primary/30 bg-primary/5 p-4 text-left shadow-elev-1 transition-all active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-2xl">📥</span>
              <div>
                <p className="text-sm font-bold text-foreground">회원 엑셀 일괄 등록</p>
                <p className="text-xs text-muted-foreground">브로제이 고객목록 .xlsx → 자동 승인</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-primary" />
          </div>
        </button>
        <button
          onClick={() => navigate("/home")}
          className="w-full rounded-2xl border border-border bg-card p-4 text-left shadow-elev-1 transition-all active:scale-[0.98]"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-2xl">📱</span>
              <div>
                <p className="text-sm font-bold text-foreground">회원 앱으로 보기</p>
                <p className="text-xs text-muted-foreground">내 회원 화면 확인하기</p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-muted-foreground" />
          </div>
        </button>
      </div>
    </>
  );

  // ── Desktop Right Panel (iframe preview) ──
  // 렌더 함수 — 위 renderMemberList 와 같은 이유(리마운트 방지: 안의 LevelAdminPanel 쿼리가 글자마다 재요청되지 않게)
  const renderDesktopDetailPanel = () => {
    if (!selectedMemberId) {
      return (
        <div className="flex h-full items-center justify-center text-center">
          <div>
            <span className="text-5xl">👈</span>
            <p className="mt-4 text-lg font-bold text-foreground">회원을 선택하세요</p>
            <p className="mt-1 text-sm text-muted-foreground">좌측에서 회원을 클릭하면 상세 정보가 여기에 표시됩니다</p>
          </div>
        </div>
      );
    }

    /*
      이전엔 우측 패널을 iframe 으로 미리보기 했지만, super_admin 의
      profile.branch_name 이 null 인 경우 ProtectedRoute 가 iframe 안에서
      `/select-branch` 로 redirect → 그 페이지가 다시 redirect 하며 무한
      루프가 발생했다 (RouteLoader 가 초당 수십 번 깜빡거림). iframe 의
      auth context 가 부모와 별도 인스턴스로 시작하면서 발생하는 알려진
      문제이며, iframe 의 메모리/CPU 부담도 큰 편이라 React 컴포넌트
      직접 렌더 또는 명시적 navigate 으로 전환하는 게 정답. 본 fix 에서는
      이미 존재하는 `/manager/member/:memberId` 라우트로 navigate 만 한다.
      회원 상세는 전체 화면에서 보고, 우측 패널에는 선택 안내만 표시.
    */
    return (
      <div
        className="flex h-full flex-col"
        style={{
          background:
            "radial-gradient(ellipse at 50% 45%, #0B0F16 0%, #06070B 70%, #03040A 100%)",
        }}
      >
        <div className="flex items-center justify-between border-b border-border/40 bg-card/80 px-4 py-3 backdrop-blur-sm">
          <p className="text-sm font-bold text-white">회원 상세</p>
          <div className="flex gap-2">
            <button
              onClick={() => navigate(`/manager/member/${selectedMemberId}/preview`)}
              className="rounded-lg bg-primary/15 px-3 py-1.5 text-xs font-bold text-primary transition-all active:scale-95"
            >
              📱 회원 앱 보기
            </button>
            <button
              onClick={() => navigate(`/manager/member/${selectedMemberId}`)}
              className="rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground transition-all active:scale-95"
            >
              전체 화면 →
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6">
          {/* ─── 빠른 액션 — 관리자 레벨 조정 (super_admin/관장/코치만 표시) ─── */}
          <div className="mx-auto mb-5 w-full max-w-md">
            <LevelAdminPanel memberId={selectedMemberId} mode="compact" />
          </div>

          {/* ─── 안내 + 전체 화면 진입 ─── */}
          <div className="mx-auto max-w-md text-center">
            <span className="text-4xl">🥊</span>
            <p className="mt-3 text-sm font-bold text-white">
              회원 상세 정보 보기
            </p>
            <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-white/60 mx-auto">
              상단 <strong className="text-primary">전체 화면 →</strong> 버튼 또는
              아래 버튼으로 상세 페이지로 이동하세요. 모바일 앱 화면을
              미리 보려면 <strong className="text-primary">📱 회원 앱 보기</strong>.
            </p>

            <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                onClick={() => navigate(`/manager/member/${selectedMemberId}`)}
                className="rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground shadow-lg transition-all active:scale-[0.98] hover:brightness-110"
              >
                회원 상세 열기
              </button>
              <button
                onClick={() => navigate(`/manager/member/${selectedMemberId}/preview`)}
                className="rounded-xl border border-primary/40 bg-primary/10 py-3 text-sm font-bold text-primary transition-all active:scale-[0.98] hover:bg-primary/20"
              >
                회원 앱 미리보기
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* ── Mobile Layout (< lg) ── */}
      <div className="lg:hidden mx-auto max-w-lg px-4 pb-32 pt-4">
        {/* Header */}
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-sm text-muted-foreground">{isSuperAdmin ? "전체 지점" : branchName}</p>
            <h1 className="text-2xl text-foreground">{isSuperAdmin ? "전체 회원관리" : "우리 지점 회원관리"}</h1>
          </div>
          <div className="flex items-center gap-2">
            {/* 👀 회원으로 보기 — 대표님 계정만 (2026-10-21) */}
            <ViewAsMemberButton />
            {/* 메시지(DM) — 본사는 처리 안 한 신고도 같은 배지에 (2026-09-30) */}
            <DmHeaderButton className="h-10 w-10" />
            {/* 알림 — 예전엔 내정보로 가고 본사 계정은 전 회원 알림 수가 떠 있었다 → 알림함 · 내 알림만 (2026-10-01) */}
            <NotificationBellButton className="h-10 w-10" iconClassName="h-5 w-5" />
            <button onClick={() => navigate("/mypage")} className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary transition-all active:scale-95">
              <User className="h-5 w-5 text-secondary-foreground" />
            </button>
          </div>
        </div>

        {/* 🧭 지도자 홈 — 맨 위 (2026-11-26 · 켠 지점 지도진 · 본사에게만) */}
        <LeaderHome className="mb-4" />

        {/* 💳 앱 결제 알림 — 이 기기 휴대폰 알림 켜기 (켜져 있으면 안 보인다 · 2026-10-01) */}
        <PushOptInCard variant="manager" className="mb-4" />

        {/* 일일 운영 리포트 (홈 진입 카드) */}
        <DailyReportCard
          branchName={branchName}
          isSuperAdmin={isSuperAdmin}
          enabled={isManagerRole(role)}
          pendingCount={stats?.pending_count}
          todaySubmissions={stats?.today_submissions}
          onOpenOperations={() => openTab("operations")}
          onOpenLiveBoard={() => navigate("/manager/live-board")}
          onOpenAttendance={() => openTab("operations")}
          onOpenNewToday={() => openTab("today_new")}
          onOpenSubmissionsToday={() => openTab("today_submissions")}
          onOpenApprovals={() => openTab("inbox")}
        />

        {/* 수강권 홀딩·환불 신청 처리 (신청 있을 때만 노출) */}
        <MembershipRequestsInbox />

        {/* 🥊 오삼코치 오늘 메시지 검수 (초안 있을 때만 노출 · 2026-10-15) */}
        <CoachDraftsInbox />

        {/* ⏱ 153 PB 측정 — 코치가 회원 체력테스트를 재는 화면 (2026-10-15) */}
        <button
          type="button"
          onClick={() => openTab("test153")}
          className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-left active:scale-[0.99]"
        >
          <span className="text-2xl">⏱</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black text-foreground">153 PB 측정</span>
            <span className="block text-xs text-muted-foreground">셀트런 + 8종목 · 코치가 재는 공식 기록</span>
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </button>

        {/* 🧥 굿즈 신청 — 데스크 결제 · 받음 처리 · 업체 발주표 (2026-11-12, 사전예약 기간에만) */}
        <GoodsAdminEntryCard onOpen={() => openTab("goods")} />

        {/* 🛍 153 마켓 주문함 — 결제 확인 · 발주 · 전달 (2026-11-17, 우리 지점 마켓이 켜져 있을 때만) */}
        <MarketAdminEntryCard onOpen={() => openTab("market")} />
        {/* ⭐ 리뷰 미션 — 인증 확인 · 승인 · 주소 · 마일리지 (2026-11-21) */}
        <ReviewMissionAdminCard layout="mobile" />

        {/* 🧠 전략 회의 — 코치진 지시·전략 · 오늘 프로그램 · 수업 기록 · 영상 (2026-10-16 대표님 · 10-29 지점 회의실 '전략 회의' 탭으로 옮김) */}
        <button
          type="button"
          onClick={() => navigate("/office?tab=strategy")}
          className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-foreground/15 bg-foreground/[0.03] px-4 py-3 text-left active:scale-[0.99]"
        >
          <span className="text-2xl">🧠</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-black text-foreground">153운영본부 · 전략 회의</span>
            <span className="block text-xs text-muted-foreground">코치진 지시·운영 원칙 · 오늘 프로그램 · 수업 기록 · 드릴 영상</span>
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </button>

        {canBroadcast && (
          <button
            type="button"
            onClick={() => navigate("/messages?tab=broadcast")}
            className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left active:scale-[0.99]"
          >
            <span className="text-2xl">📢</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-black text-foreground">단체 메시지</span>
              <span className="block text-xs text-muted-foreground">유효회원·전체·만료·PT 회원에게 DM 으로 한 번에</span>
            </span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </button>
        )}


        {/* Stats Cards */}
        <div className="mb-5 grid grid-cols-2 gap-2.5">
          <StatCard icon="👥" label="전체 회원" value={stats?.total_members ?? "-"} />
          <button onClick={() => setMainTab("inbox")} className="text-left">
            <StatCard icon="⏳" label="승인대기" value={stats?.pending_count ?? "-"} highlight />
          </button>
          <StatCard icon="🔥" label="이번 주 승격" value={stats?.weekly_levelups ?? "-"} />
          <StatCard icon="📝" label="오늘 제출" value={stats?.today_submissions ?? "-"} />
        </div>

        {/* Main Tab Switch */}
        <div data-manager-tabs className="mb-4 scroll-mt-4 flex gap-1.5 rounded-2xl border border-border bg-muted/30 p-1">
          <button
            onClick={() => setMainTab("members")}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl py-2.5 text-sm font-bold transition-all active:scale-95 ${
              mainTab === "members" ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground"
            }`}
          >
            <Users className="h-4 w-4" />
            회원
          </button>
          <button
            onClick={() => setMainTab("inbox")}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl py-2.5 text-sm font-bold transition-all active:scale-95 ${
              mainTab === "inbox" ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground"
            }`}
          >
            <Inbox className="h-4 w-4" />
            승인
            {stats?.pending_count && stats.pending_count > 0 ? (
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-status-pending px-1.5 text-[10px] font-bold text-white">
                {stats.pending_count}
              </span>
            ) : null}
          </button>
          <button
            onClick={() => setMainTab("level_review")}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl py-2.5 text-sm font-bold transition-all active:scale-95 ${
              mainTab === "level_review" ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground"
            }`}
          >
            📋 심사
          </button>
          <button
            onClick={() => setMainTab("operations")}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl py-2.5 text-sm font-bold transition-all active:scale-95 ${
              mainTab === "operations" ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground"
            }`}
          >
            ⚡ 운영
          </button>
          <button
            onClick={() => setMainTab("at_risk")}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl py-2.5 text-sm font-bold transition-all active:scale-95 ${
              mainTab === "at_risk" ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground"
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
            위험
          </button>
        </div>

        {mainTab === "inbox" && <ApprovalInbox />}
        {mainTab === "members" && renderMemberList()}
        {mainTab === "level_review" && <CoachLevelReviewInbox />}
        {mainTab === "operations" && <DailyOperationsBoard />}
        {mainTab === "at_risk" && <AtRiskMembersPanel />}
        {mainTab === "test153" && (
          <Test153MeasurePanel branchName={branchName} isSuperAdmin={isSuperAdmin} onBack={() => setMainTab("members")} />
        )}
        {mainTab === "broadcast" && canBroadcast && <BroadcastNotification />}
        {mainTab === "goods" && <GoodsOrdersPanel />}
        {mainTab === "market" && <MarketOrdersPanel />}
        {(mainTab === "today_new" || mainTab === "today_submissions") && (
          <TodayListPanel
            kind={mainTab === "today_new" ? "new" : "submissions"}
            branchName={branchName}
            isSuperAdmin={isSuperAdmin}
            onBack={() => setMainTab("members")}
            onOpenApprovals={() => openTab("inbox")}
          />
        )}
      </div>

      {/* ── Desktop 2-Column Layout (>= lg) ── */}
      <div className="hidden lg:flex h-screen">
        {/* Left: Member List */}
        <div className="w-[420px] shrink-0 overflow-y-auto border-r border-border bg-background px-4 pb-8 pt-4">
          {/* Header */}
          <div className="mb-5 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">{isSuperAdmin ? "전체 지점" : branchName}</p>
              <h1 className="text-xl text-foreground">{isSuperAdmin ? "전체 회원관리" : "회원관리"}</h1>
            </div>
            <div className="flex items-center gap-2">
              <ViewAsMemberButton />
              <DmHeaderButton />
              <NotificationBellButton />
            </div>
          </div>

          {/* 🧭 지도자 홈 — 맨 위 (2026-11-26 · 켠 지점 지도진 · 본사에게만) */}
          <LeaderHome className="mb-4" />

          {/* 💳 앱 결제 알림 — 데스크 PC 도 크롬이면 알림을 받을 수 있다 */}
          <PushOptInCard variant="manager" className="mb-4" />

          {/* 일일 운영 리포트 (홈 진입 카드) */}
          <DailyReportCard
            branchName={branchName}
            isSuperAdmin={isSuperAdmin}
            enabled={isManagerRole(role)}
            pendingCount={stats?.pending_count}
            todaySubmissions={stats?.today_submissions}
            onOpenLiveBoard={() => navigate("/manager/live-board")}
            onOpenNewToday={() => openTab("today_new")}
            onOpenSubmissionsToday={() => openTab("today_submissions")}
            onOpenApprovals={() => openTab("inbox")}
          />

          {/* 수강권 홀딩·환불 신청 처리 (신청 있을 때만 노출) */}
          <MembershipRequestsInbox />

          {/* 🥊 오삼코치 오늘 메시지 검수 (초안 있을 때만 노출 · 2026-10-15) */}
          <CoachDraftsInbox />

          {/* ⏱ 153 PB 측정 — 코치가 회원 체력테스트를 재는 화면 (2026-10-15) */}
          <button
            type="button"
            onClick={() => openTab("test153")}
            className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-left active:scale-[0.99]"
          >
            <span className="text-2xl">⏱</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-black text-foreground">153 PB 측정</span>
              <span className="block text-xs text-muted-foreground">셀트런 + 8종목 · 코치가 재는 공식 기록</span>
            </span>
            <ChevronRight className="h-4 w-4 text-muted-foreground" />
          </button>

          {/* 🧥 굿즈 신청 (2026-11-12, 사전예약 기간에만) */}
          <GoodsAdminEntryCard onOpen={() => openTab("goods")} />

          {/* 🛍 153 마켓 주문함 (2026-11-17, 우리 지점 마켓이 켜져 있을 때만) */}
          <MarketAdminEntryCard onOpen={() => openTab("market")} />
          {/* ⭐ 리뷰 미션 — 인증 확인 · 승인 · 주소 · 마일리지 (2026-11-21) */}
          <ReviewMissionAdminCard layout="desktop" />

          {canBroadcast && (
            <button
              type="button"
              onClick={() => navigate("/messages?tab=broadcast")}
              className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left active:scale-[0.99]"
            >
              <span className="text-2xl">📢</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black text-foreground">유효회원 전체 메시지</span>
                <span className="block text-xs text-muted-foreground">알림함·휴대폰 알림으로 한 번에 보내기</span>
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
          )}


          {/* Stats */}
          <div className="mb-4 grid grid-cols-2 gap-2">
            <StatCard icon="👥" label="전체 회원" value={stats?.total_members ?? "-"} />
            <button onClick={() => setMainTab("inbox")} className="text-left">
              <StatCard icon="⏳" label="승인대기" value={stats?.pending_count ?? "-"} highlight />
            </button>
          </div>

          {/* Tabs */}
          <div data-manager-tabs className="mb-4 scroll-mt-4 flex gap-1.5 rounded-2xl border border-border bg-muted/30 p-1">
            <button
              onClick={() => setMainTab("members")}
              className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold transition-all ${
                mainTab === "members" ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              회원
            </button>
            <button
              onClick={() => setMainTab("inbox")}
              className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold transition-all ${
                mainTab === "inbox" ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground"
              }`}
            >
              <Inbox className="h-3.5 w-3.5" />
              승인
              {stats?.pending_count && stats.pending_count > 0 ? (
                <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-status-pending px-1 text-[9px] font-bold text-white">
                  {stats.pending_count}
                </span>
              ) : null}
            </button>
            <button
              onClick={() => setMainTab("level_review")}
              className={`flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold transition-all ${
                mainTab === "level_review" ? "bg-card text-foreground shadow-elev-1" : "text-muted-foreground"
              }`}
            >
              📋 심사
            </button>
          </div>

          {mainTab === "inbox" && <ApprovalInbox />}
          {mainTab === "members" && renderMemberList()}
          {mainTab === "level_review" && <CoachLevelReviewInbox />}
          {mainTab === "test153" && (
            <Test153MeasurePanel branchName={branchName} isSuperAdmin={isSuperAdmin} onBack={() => setMainTab("members")} />
          )}
          {mainTab === "broadcast" && canBroadcast && <BroadcastNotification />}
          {mainTab === "goods" && <GoodsOrdersPanel />}
          {mainTab === "market" && <MarketOrdersPanel />}
          {(mainTab === "today_new" || mainTab === "today_submissions") && (
            <TodayListPanel
              kind={mainTab === "today_new" ? "new" : "submissions"}
              branchName={branchName}
              isSuperAdmin={isSuperAdmin}
              onBack={() => setMainTab("members")}
              onOpenApprovals={() => openTab("inbox")}
            />
          )}
        </div>

        {/* Right: Detail Panel */}
        <div className="flex-1 overflow-hidden bg-muted/20">
          {renderDesktopDetailPanel()}
        </div>
      </div>

      {showImport && <BulkMemberImport onClose={() => setShowImport(false)} />}
    </>
  );
};

const StatCard = ({ icon, label, value, highlight }: { icon: string; label: string; value: number | string; highlight?: boolean }) => (
  <div className={`rounded-2xl border p-3 ${highlight && typeof value === "number" && value > 0 ? "border-status-pending/30 bg-status-pending/5" : "border-border bg-card"}`}>
    <div className="flex items-center gap-2">
      <span className="text-lg">{icon}</span>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-lg font-bold ${highlight && typeof value === "number" && value > 0 ? "text-status-pending" : "text-foreground"}`}>{value}</p>
      </div>
    </div>
  </div>
);

export default BranchManagerHome;

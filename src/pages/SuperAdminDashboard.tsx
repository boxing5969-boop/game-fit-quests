import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BarChart3, Users, Bell, Settings2, ArrowRightLeft, AlertTriangle, Download, ClipboardList, ShoppingBag, KeyRound, CreditCard, Repeat2 } from "lucide-react";
import BranchCompareReport from "@/components/BranchCompareReport";
import TransferApprovalCenter from "@/components/TransferApprovalCenter";
import BroadcastNotification from "@/components/BroadcastNotification";
import AtRiskMembersPanel from "@/components/AtRiskMembersPanel";
import RegistrationReportPanel from "@/components/RegistrationReportPanel";
import GoodsOrdersPanel from "@/components/admin/GoodsOrdersPanel";
import MarketOrdersPanel from "@/components/admin/MarketOrdersPanel";
import FaceKioskKeysPanel from "@/components/admin/FaceKioskKeysPanel";
import AppActivityBoard from "@/components/admin/AppActivityBoard";
import BrojControlPanel from "@/components/admin/BrojControlPanel";
import { formatRankShort } from "@/lib/rankLabels";
import { fetchAllRows, inChunks } from "@/lib/supabasePaging";
import { toast } from "sonner";

type AdminTab = "overview" | "branches" | "transfers" | "broadcast" | "at_risk" | "settings" | "registrations" | "app_pays" | "broj" | "goods" | "market" | "kiosk_keys";
const ADMIN_TABS: readonly AdminTab[] = ["overview", "branches", "transfers", "broadcast", "at_risk", "settings", "registrations", "app_pays", "broj", "goods", "market", "kiosk_keys"];
/** 전체관리자에게만 있는 탭 */
const SUPER_ONLY_TABS: readonly AdminTab[] = ["registrations", "kiosk_keys"];
/** /admin?tab=kiosk_keys — 검색에서 바로 그 탭으로 (2026-11-30) */
const tabFromQuery = (v: string | null): AdminTab =>
  v && (ADMIN_TABS as readonly string[]).includes(v) ? (v as AdminTab) : "overview";

const SuperAdminDashboard = () => {
  const navigate = useNavigate();
  const { role } = useAuth();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<AdminTab>(() => tabFromQuery(searchParams.get("tab")));
  // 화면이 열린 채로 검색에서 다른 탭을 고르면 그 탭으로
  const queryTab = searchParams.get("tab");
  useEffect(() => {
    if (queryTab) setTab(tabFromQuery(queryTab));
  }, [queryTab]);
  // 전체관리자 전용 탭 주소를 다른 계정이 열면 개요로
  useEffect(() => {
    if (role && role !== "super_admin" && SUPER_ONLY_TABS.includes(tab)) setTab("overview");
  }, [role, tab]);

  // React Rules-of-Hooks: useQuery 는 조건부 early-return 이후에 호출되면
  // 렌더마다 hook 개수가 달라져 크래시 위험. `enabled` 로만 페치를 차단하고
  // 권한 거절 UI 는 모든 hook 호출 이후로 미룬다.
  const isAuthorized = role === "super_admin" || role === "admin";

  // Global stats
  const { data: globalStats } = useQuery({
    queryKey: ["global-admin-stats"],
    enabled: isAuthorized,
    queryFn: async () => {
      // 총원은 행을 받아 세지 않고 count 헤더로 — 행으로 세면 PostgREST 1,000행 상한에 걸려
      // 회원이 3,000명이어도 "1000" 으로 보인다 (2026-09-23 대표님 제보).
      const [membersRes, unapprovedRes, pendingMissionsRes, pendingQuestsRes, transferRes, branchesRes] = await Promise.all([
        // 지도진(is_staff)은 회원 수에서 뺀다 — 회원관리 목록·"전체 회원" 카드와 같은 기준.
        // 쓰지 않는 예전 계정(merged_into)은 회원 수 · 승인 대기에서 뺀다 (2026-10-26)
        supabase.from("profiles").select("user_id", { count: "exact", head: true }).not("is_staff", "is", true).is("merged_into", null).is("account_kind", null),
        // 가입 승인 대기는 지도진도 센다 — 새로 가입한 코치님도 승인해야 앱을 쓴다(승인함 목록과 같은 기준).
        supabase.from("profiles").select("user_id", { count: "exact", head: true }).eq("is_approved", false).is("merged_into", null).is("account_kind", null),
        supabase.from("mission_submissions").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("quest_submissions").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("branch_transfer_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("branches").select("id", { count: "exact", head: true }),
      ]);
      return {
        totalMembers: membersRes.count || 0,
        unapproved: unapprovedRes.count || 0,
        pendingSubmissions: (pendingMissionsRes.count || 0) + (pendingQuestsRes.count || 0),
        pendingTransfers: transferRes.count || 0,
        totalBranches: branchesRes.count || 0,
      };
    },
  });

  // CSV export
  const handleExportMembers = async () => {
    try {
      // 1,000행씩 끝까지 — 한 번에 받으면 1,000명에서 잘린 CSV 가 나간다.
      const profiles = await fetchAllRows((from, to) =>
        supabase.from("profiles").select("*").not("is_staff", "is", true).is("merged_into", null)   // 지도진 · 쓰지 않는 예전 계정 제외(회원 목록 기준)
          .order("created_at", { ascending: false }).order("user_id", { ascending: true })
          .range(from, to),
      );
      if (!profiles.length) { toast.info("내보낼 데이터가 없습니다"); return; }

      const userIds = profiles.map(p => p.user_id);
      const progress = await inChunks(userIds, ids => supabase.from("member_progress").select("*").in("user_id", ids));
      const progMap = new Map(progress.map(p => [p.user_id, p]));

      const RANK_LABELS: Record<string, string> = { white: "화이트", blue: "블루", red: "레드", black: "블랙" };
      const header = "이름,닉네임,지점,리그,레벨,전체레벨,XP,연속일,보스클리어,가입승인,가입일,전화번호\n";
      const rows = profiles.map(p => {
        const prog = progMap.get(p.user_id);
        const globalLv = prog ? (({ white: 0, blue: 10, red: 20, black: 30 }[prog.current_rank] || 0) + prog.current_level) : 0;
        return [
          p.name, p.nickname, p.branch_name,
          RANK_LABELS[prog?.current_rank || "white"] || "화이트",
          prog?.current_level || 1, globalLv,
          prog?.total_xp || 0, prog?.streak_days || 0, prog?.bosses_cleared || 0,
          p.is_approved ? "Y" : "N",
          new Date(p.created_at).toLocaleDateString("ko-KR"),
          p.phone_number || "",
        ].join(",");
      }).join("\n");

      const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `회원목록_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("CSV 내보내기 완료");
    } catch {
      toast.error("내보내기 실패");
    }
  };

  const TABS: { key: AdminTab; label: string; icon: React.ReactNode }[] = [
    { key: "overview", label: "개요", icon: <BarChart3 className="h-4 w-4" /> },
    { key: "branches", label: "지점 비교", icon: <BarChart3 className="h-4 w-4" /> },
    { key: "at_risk", label: "위험 회원", icon: <AlertTriangle className="h-4 w-4" /> },
    { key: "transfers", label: "이전 승인", icon: <ArrowRightLeft className="h-4 w-4" /> },
    { key: "broadcast", label: "공지", icon: <Bell className="h-4 w-4" /> },
    // 앱 현황 — 앱 결제 · 홀딩 · 환불 · 양도 · 수험표 · 진흥회 · 네이버 결제 → 승인 → 브로제이 반영까지 한 화면 + 그 자리에서 승인
    //   (2026-12-02 「앱 결제」 칸 → 2026-12-16 대표님 「브로제이까지 완료된 사람들 … 대시보드 … 승인도 할수있게」 · 키 app_pays 그대로 · 문서 75)
    { key: "app_pays", label: "앱 현황", icon: <CreditCard className="h-4 w-4" /> },
    // 브로제이 연동 컨트롤 — 켜기 · 지난 결제 · 환불 기록 · 하루 두 번 07:12 · 23:12 (2026-12-08 대표님 「마이복서 153에서 통제하고 컨트롤」 · 13:21 「하루에 두번만」 · 문서 82)
    { key: "broj", label: "브로제이", icon: <Repeat2 className="h-4 w-4" /> },
    // 굿즈 사전예약 신청 — 플리스 집업 (2026-11-12 대표님 「마이복서에 올려서 판매신청받고」)
    { key: "goods", label: "굿즈", icon: <ShoppingBag className="h-4 w-4" /> },
    // 153 마켓 — 주문함 · 상품(도매가 · 회원가 · 최저가) · 요청 (2026-11-17 대표님 「앱에 마켓 기능도 넣어서」)
    { key: "market", label: "마켓", icon: <ShoppingBag className="h-4 w-4" /> },
    // 전 지점 수강권 등록 — 전체관리자(대표님 계정)에게만 (2026-10-26 대표님 "일단 나만 볼 수 있게"). 서버(registration-report)도 super_admin 만 받는다.
    ...(role === "super_admin"
      ? [{ key: "registrations" as AdminTab, label: "등록", icon: <ClipboardList className="h-4 w-4" /> }]
      : []),
    // 얼굴 출석 키오스크 키 보기 · 발급 — 전체관리자만 (2026-11-30 대표님 「관리자인 나만 발급할수있도록 … 간편하게 확인할수있게」). 서버(face-kiosk-admin)도 super_admin 만 받는다.
    ...(role === "super_admin"
      ? [{ key: "kiosk_keys" as AdminTab, label: "키오스크 키", icon: <KeyRound className="h-4 w-4" /> }]
      : []),
  ];

  if (!isAuthorized) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted-foreground">접근 권한이 없습니다</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-4">
      {/* Header */}
      <div className="mb-5 flex items-center gap-3">
        <button onClick={() => navigate("/manager")} className="rounded-full bg-secondary p-2 active:scale-95">
          <ArrowLeft className="h-5 w-5 text-secondary-foreground" />
        </button>
        <div className="flex-1">
          <h1 className="text-xl text-foreground">전체관리자 대시보드</h1>
          <p className="text-xs text-muted-foreground">모든 지점 통합 관리</p>
        </div>
        <button
          onClick={handleExportMembers}
          className="flex items-center gap-1 rounded-xl bg-secondary px-3 py-2 text-xs font-bold text-secondary-foreground active:scale-95"
        >
          <Download className="h-3.5 w-3.5" /> CSV
        </button>
      </div>

      {/* Global Stats */}
      <div className="mb-5 grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-border bg-card p-3 text-center">
          <p className="text-xl font-bold text-foreground">{globalStats?.totalMembers ?? "-"}</p>
          <p className="text-[9px] text-muted-foreground">전체 회원</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-3 text-center">
          <p className="text-xl font-bold text-primary">{globalStats?.totalBranches ?? "-"}</p>
          <p className="text-[9px] text-muted-foreground">지점 수</p>
        </div>
        <div className={`rounded-2xl border p-3 text-center ${(globalStats?.pendingSubmissions || 0) > 0 ? "border-status-pending/30 bg-status-pending/5" : "border-border bg-card"}`}>
          <p className={`text-xl font-bold ${(globalStats?.pendingSubmissions || 0) > 0 ? "text-status-pending" : "text-foreground"}`}>
            {globalStats?.pendingSubmissions ?? "-"}
          </p>
          <p className="text-[9px] text-muted-foreground">승인 대기</p>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2">
        <div className={`rounded-2xl border p-3 text-center ${(globalStats?.unapproved || 0) > 0 ? "border-reward/30 bg-reward/5" : "border-border bg-card"}`}>
          <p className="text-lg font-bold text-foreground">{globalStats?.unapproved ?? "-"}</p>
          <p className="text-[9px] text-muted-foreground">미승인 회원</p>
        </div>
        <div className={`rounded-2xl border p-3 text-center ${(globalStats?.pendingTransfers || 0) > 0 ? "border-primary/30 bg-primary/5" : "border-border bg-card"}`}>
          <p className="text-lg font-bold text-foreground">{globalStats?.pendingTransfers ?? "-"}</p>
          <p className="text-[9px] text-muted-foreground">이전 대기</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-5 flex gap-1.5 overflow-x-auto scrollbar-hide">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition-all active:scale-95 ${
              tab === t.key ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === "overview" && <BranchCompareReport />}
      {tab === "branches" && <BranchCompareReport />}
      {tab === "at_risk" && <AtRiskMembersPanel />}
      {tab === "transfers" && <TransferApprovalCenter />}
      {tab === "broadcast" && <BroadcastNotification />}
      {tab === "registrations" && role === "super_admin" && <RegistrationReportPanel />}
      {tab === "app_pays" && <AppActivityBoard />}
      {tab === "broj" && <BrojControlPanel />}
      {tab === "goods" && <GoodsOrdersPanel />}
      {tab === "market" && <MarketOrdersPanel />}
      {tab === "kiosk_keys" && role === "super_admin" && <FaceKioskKeysPanel />}
    </div>
  );
};

export default SuperAdminDashboard;

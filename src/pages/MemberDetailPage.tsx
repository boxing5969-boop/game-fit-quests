import { refreshMemberList } from "@/lib/memberListRefresh";
import { useEffect, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, X, Clock, Pencil, ChevronRight, MessageSquare, FileText, Map, Activity, User, Eye, Trash2, Shield, Crown, Banknote, CalendarCheck, CircleUser, Ticket } from "lucide-react";
import { formatRank, RANK_LABELS, RANK_ICONS, RANK_ORDER, isManagerRole } from "@/lib/rankLabels";
import { STAFF_CHAMPION_LABEL, STAFF_CHAMPION_LEVEL, isStaffProfile, staffChampionLine } from "@/lib/staffDisplay";
import RankBadge from "@/components/RankBadge";
import { toast } from "sonner";
import { saveFailed } from "@/lib/errorMessages";
import type { Enums } from "@/integrations/supabase/types";
import LevelStatusActionSheet from "@/components/LevelStatusActionSheet";
import MissionVideoUpload from "@/components/MissionVideoUpload";
import BulkCompleteModal from "@/components/BulkCompleteModal";
import { useMemberWallet, useGrantGems } from "@/hooks/useWallet";
import RouteLoader from "@/components/splash/RouteLoader";
import LevelAdminPanel from "@/components/admin/LevelAdminPanel";
import { useMemberHandWrapPractice } from "@/hooks/useHandWrap";
import AttendanceHistoryPanel, { AttendanceSummaryCard } from "@/components/attendance/AttendanceHistoryPanel";
import MemberMyInfoView from "@/components/admin/MemberMyInfoView";
import MemberPassPanel from "@/components/admin/MemberPassPanel";
import GuardianStaffSection from "@/components/guardian/GuardianStaffSection";
import { useAttendanceHistory } from "@/hooks/useAttendanceHistory";
import { minutesToHours } from "@/lib/achievement153";
import { BROJ_ENTRY_BRANCH, BROJ_RENTAL_HINT } from "@/lib/brojEntry";
import MemberFacePhoto from "@/components/leader/MemberFacePhoto";
import {
  MILEAGE_GRANT_REASON_MAX,
  formatGrantInput,
  grantAmountError,
  grantConfirmText,
  grantReason,
  newGrantRequestId,
  parseGrantAmount,
} from "@/lib/mileageGrant";

type TabKey = "overview" | "pass" | "myinfo" | "attendance" | "missions" | "levelmap" | "activity" | "notes";

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  locked: { label: "잠금", color: "text-muted-foreground" },
  in_progress: { label: "진행중", color: "text-primary" },
  pending: { label: "승인대기", color: "text-status-pending" },
  approved: { label: "완료", color: "text-status-complete" },
  revision_requested: { label: "수정요청", color: "text-amber-600" },
  rejected: { label: "반려", color: "text-destructive" },
  boss_cleared: { label: "보스전 완료", color: "text-reward" },
};

const MemberDetailPage = () => {
  const { memberId } = useParams<{ memberId: string }>();
  const navigate = useNavigate();
  const { role } = useAuth();
  const qc = useQueryClient();
  // ?tab=myinfo — 회원 카드의 '회원 내정보 보기'에서 바로 (2026-10-21 대표님: "이름 클릭해서 들어가면 회원 내정보를")
  const [searchParams] = useSearchParams();
  //   ?tab=pass — 앱 결제 알림에서 바로 '수강' 탭 (2026-10-27, 전체관리자만 — 아니면 아래에서 개요로)
  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    const t = searchParams.get("tab");
    return t === "myinfo" || t === "pass" ? t : "overview";
  });
  const [noteContent, setNoteContent] = useState("");
  const [myId, setMyId] = useState<string | null>(null);
  useEffect(() => { void supabase.auth.getUser().then(({ data }) => setMyId(data.user?.id ?? null)); }, []);
  const [actionNote, setActionNote] = useState("");
  const [actionSheet, setActionSheet] = useState<{ rank: Enums<"rank_name">; level: number; status: string } | null>(null);
  const [showBulkComplete, setShowBulkComplete] = useState(false);
  const [gemAmount, setGemAmount] = useState("");
  const [gemReason, setGemReason] = useState("");
  const memberWallet = useMemberWallet(memberId);
  const grantGems = useGrantGems();
  // 붕대 감기 집 연습 — 다음 수업 때 코치님 앞에서 혼자 감아 보게 하는 확인용 (2026-10-13)
  const handWrap = useMemberHandWrapPractice(memberId, isManagerRole(role));

  // Member profile + progress
  const { data: member, isLoading } = useQuery({
    queryKey: ["member-detail", memberId],
    enabled: !!memberId && isManagerRole(role),
    queryFn: async () => {
      const [profileRes, progressRes, roleRes, providerRes] = await Promise.all([
        supabase.from("profiles").select("*").eq("user_id", memberId!).single(),
        supabase.from("member_progress").select("*").eq("user_id", memberId!).single(),
        supabase.from("user_roles").select("role").eq("user_id", memberId!).single(),
        supabase.rpc("get_signup_providers", { _user_ids: [memberId!] }),
      ]);
      const provider = (providerRes.data || [])[0]?.signup_provider || "email";
      return {
        profile: profileRes.data,
        progress: progressRes.data,
        memberRole: roleRes.data?.role || "member",
        signupProvider: provider,
      };
    },
  });

  // Pending submissions
  const { data: missionSubs } = useQuery({
    queryKey: ["member-mission-subs", memberId],
    enabled: !!memberId && isManagerRole(role),
    queryFn: async () => {
      const { data } = await supabase
        .from("mission_submissions")
        .select("*, missions(*)")
        .eq("user_id", memberId!)
        .order("requested_at", { ascending: false });
      return data || [];
    },
  });

  // Level status
  const { data: levelStatuses } = useQuery({
    queryKey: ["member-level-status", memberId],
    enabled: !!memberId && isManagerRole(role),
    queryFn: async () => {
      const { data } = await supabase
        .from("level_status")
        .select("*")
        .eq("user_id", memberId!);
      return data || [];
    },
  });

  // XP logs (activity)
  const { data: xpLogs } = useQuery({
    queryKey: ["member-xp-logs", memberId],
    enabled: !!memberId && isManagerRole(role) && activeTab === "activity",
    queryFn: async () => {
      const { data } = await supabase
        .from("xp_logs")
        .select("*")
        .eq("user_id", memberId!)
        .order("created_at", { ascending: false })
        .limit(50);
      return data || [];
    },
  });

  // 앱·커뮤니티 활동 — 본사만 (2026-10-16 대표님: "나는 모든 활동을 확인할수있게해줘", admin_member_activity)
  const isHq = role === "super_admin" || role === "admin";
  const [actShowAll, setActShowAll] = useState(false);
  const { data: appActivity, isLoading: appActivityLoading } = useQuery({
    queryKey: ["member-app-activity", memberId],
    enabled: !!memberId && isHq && activeTab === "activity",
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("admin_member_activity", { p_user_id: memberId, p_limit: 200 });
      if (error) throw error;
      return ((data?.items ?? []) as AppActivityItem[]).filter((x) => x && x.at);
    },
  });

  // 회원 메모 — 지점장·관리자·전체관리자만 (2026-10-15 대표님: 회원 본인과 다른 사람은 못 보는 회원 특성 기록)
  const canMemo = role === "branch_manager" || role === "admin" || role === "super_admin";
  const { data: notes } = useQuery({
    queryKey: ["manager-notes", memberId],
    enabled: !!memberId && canMemo && activeTab === "notes",
    queryFn: async () => {
      const { data } = await supabase
        .from("manager_notes")
        .select("*")
        .eq("user_id", memberId!)
        .eq("note_type", "internal") // 오늘 운영 보드의 코치 처리 기록(daily_ops)은 빼고 회원 메모만
        .order("created_at", { ascending: false });
      const rows = data || [];
      // 누가 쓴 메모인지 — 이름을 못 읽으면(다른 지점 관리자 등) '관리자'
      const ids = Array.from(new Set(rows.map((r) => r.manager_id)));
      const names: Record<string, string> = {};
      if (ids.length > 0) {
        const { data: ps } = await supabase.from("profiles").select("user_id, nickname, name").in("user_id", ids);
        (ps || []).forEach((x) => { names[x.user_id] = x.name || x.nickname || "관리자"; });
      }
      return rows.map((r) => ({ ...r, author: names[r.manager_id] ?? "관리자" }));
    },
  });

  // 153 마일리지 — 데스크 결제 할인 (지점장·전체관리자, 2026-10-15)
  const canMileage = role === "branch_manager" || role === "super_admin";
  const [mlPay, setMlPay] = useState("");
  const [mlUse, setMlUse] = useState("");
  const [mlMemo, setMlMemo] = useState("");
  // 무엇을 결제하나 — 수강료 · 운동복 · 락카 = 10% / 153마켓 용품 = 5% (2026-11-23 대표님 · 서버 admin_use_mileage p_kind 가 다시 검사)
  const [mlKind, setMlKind] = useState<"membership" | "market">("membership");
  const mlRate = mlKind === "market" ? 5 : 10;
  // 받은·쓴 기록 전부 펼치기 (2026-10-16 대표님: "회원님 마일리지 어떻게 받은건지 기록을 볼수있도록 해줘~")
  const [mlShowAll, setMlShowAll] = useState(false);
  const { data: mileage, refetch: refetchMileage } = useQuery({
    queryKey: ["member-mileage", memberId],
    enabled: !!memberId && canMileage,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("get_member_mileage", { p_user_id: memberId });
      if (error) throw error;
      return data as {
        balance: number;
        count?: number;
        summary?: Array<{ kind: string; count: number; earned: number; spent: number }>;
        items: Array<{ amount: number; kind?: string; reason: string; at: string }>;
      };
    },
  });
  const useMileageMut = useMutation({
    mutationFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("admin_use_mileage", {
        p_user_id: memberId,
        p_amount: Number(mlUse.replace(/\D/g, "")),
        p_payment_amount: Number(mlPay.replace(/\D/g, "")),
        p_memo: mlMemo.trim() || null,
        p_kind: mlKind,
      });
      if (error) throw error;
      return data as { balance: number };
    },
    onSuccess: (d) => {
      toast.success(`마일리지 ${Number(mlUse.replace(/\D/g, "")).toLocaleString("ko-KR")}점 사용 · 남은 ${Number(d?.balance ?? 0).toLocaleString("ko-KR")}점`);
      setMlUse("");
      setMlPay("");
      setMlMemo("");
      void refetchMileage();
    },
    onError: (e: Error) => toast.error(e.message || "마일리지를 쓰지 못했어요"),
  });
  const mlMax = (() => {
    const pay = Number(mlPay.replace(/\D/g, "")) || 0;
    const bal = mileage?.balance ?? 0;
    return Math.max(0, Math.min(Math.floor(Math.max(bal, 0) / 1000) * 1000, Math.floor(pay / (1000 * (100 / mlRate))) * 1000));
  })();

  // 마일리지 지급 — 전체관리자(대표님)만 · 챔피언 머니처럼 (2026-11-09 대표님 「챔피언 머니처럼 회원님들 마일리지 드리는거 내 계정으로 할수있게 만들자」)
  //   서버 admin_grant_mileage 가 다시 검사한다(전체관리자 · 1 ~ 100,000점 · 사유 60자 · 같은 요청 id 는 한 번만).
  //   사유는 회원 마일리지 내역에 그대로 보이고, '회원에게 알림 보내기'면 알림함 + 휴대폰 알림이 한 통 간다.
  const canGrantMileage = role === "super_admin";
  const [mlGrantAmt, setMlGrantAmt] = useState("");
  const [mlGrantReason, setMlGrantReason] = useState("");
  const [mlGrantNotify, setMlGrantNotify] = useState(true);
  // 요청 id — 지급이 끝나야 새로 만든다(실패 뒤 다시 눌러도 · 두 번 눌려도 한 번만 들어가게)
  const [mlGrantReq, setMlGrantReq] = useState(newGrantRequestId);
  const grantMileageMut = useMutation({
    mutationFn: async (v: { amount: number; reason: string; notify: boolean; requestId: string }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("admin_grant_mileage", {
        p_user_id: memberId,
        p_amount: v.amount,
        p_reason: v.reason,
        p_request_id: v.requestId,
        p_notify: v.notify,
      });
      if (error) throw error;
      return data as { granted?: boolean; balance?: number };
    },
    onSuccess: (d, v) => {
      if (d?.granted) {
        toast.success(`마일리지 ${v.amount.toLocaleString("ko-KR")}점 지급 · 지금 ${Number(d.balance ?? 0).toLocaleString("ko-KR")}점`);
      } else {
        toast.info("이미 들어간 지급이에요 — 두 번 들어가지 않았어요");
      }
      setMlGrantAmt("");
      setMlGrantReason("");
      setMlGrantReq(newGrantRequestId());
      void refetchMileage();
    },
    onError: (e: Error) => toast.error(e.message || "마일리지를 주지 못했어요"),
  });

  // 출석 기록 전체 — 관리자 · 지점장만 (2026-10-21 대표님: "관리자와 지점장은 회원 상세보기에서 총 몇 회 · 전체 출석 확인")
  //   서버 get_attendance_history 가 같은 범위만 허락한다(전체관리자 · 관리자 · 같은 지점 지점장). 코치님은 출석 기록을 못 읽는다(RLS).
  //   개요 요약 카드 · '출석' 탭 · 위 요약 숫자가 같은 캐시를 쓴다.
  const canAttendance = role === "super_admin" || role === "admin" || role === "branch_manager";
  // 볼 권한이 없는데 ?tab=myinfo 로 들어오면 개요로
  // '수강' 탭(수강권 · 락카 · 운동복 · 결제 내역)은 처음엔 전체관리자만 (2026-10-27 대표님 보고서 10번)
  const canPass = role === "super_admin";
  useEffect(() => {
    if (activeTab === "myinfo" && role && !canAttendance) setActiveTab("overview");
    if (activeTab === "pass" && role && !canPass) setActiveTab("overview");
  }, [activeTab, role, canAttendance, canPass]);
  const attHist = useAttendanceHistory(memberId, !!memberId && canAttendance);

  // Mutations
  const approveMission = useMutation({
    mutationFn: async (subId: string) => {
      const { data, error } = await supabase.rpc("approve_mission_submission", { _submission_id: subId, _coach_note: actionNote || null });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success("승인 완료!");
      qc.invalidateQueries({ queryKey: ["member-mission-subs", memberId] });
      qc.invalidateQueries({ queryKey: ["member-detail", memberId] });
      refreshMemberList(qc);
      setActionNote("");
    },
    onError: (e) => toast.error(saveFailed(e)),
  });

  const rejectMission = useMutation({
    mutationFn: async (subId: string) => {
      const { error } = await supabase.rpc("reject_mission_submission", { _submission_id: subId, _coach_note: actionNote || "다시 도전해보세요" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.info("반려 완료");
      qc.invalidateQueries({ queryKey: ["member-mission-subs", memberId] });
      setActionNote("");
    },
    onError: (e) => toast.error(saveFailed(e)),
  });

  const revisionMission = useMutation({
    mutationFn: async (subId: string) => {
      const { error } = await supabase.rpc("request_mission_revision", { _submission_id: subId, _coach_note: actionNote || "보완이 필요합니다" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.info("수정요청 완료");
      qc.invalidateQueries({ queryKey: ["member-mission-subs", memberId] });
      setActionNote("");
    },
    onError: (e) => toast.error(saveFailed(e)),
  });

  const setLevelStatusMut = useMutation({
    mutationFn: async ({ rank, level, status, note }: { rank: string; level: number; status: string; note?: string }) => {
      const { data, error } = await supabase.rpc("set_level_status", {
        _member_id: memberId!,
        _rank: rank as any,
        _level: level,
        _status: status as any,
        _note: note || null,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success("레벨 상태 변경 완료");
      qc.invalidateQueries({ queryKey: ["member-level-status", memberId] });
      qc.invalidateQueries({ queryKey: ["member-detail", memberId] });
    },
    onError: (e) => toast.error(saveFailed(e)),
  });

  const bossBattleMut = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("pass_boss_battle", { _member_id: memberId! });
      if (error) throw error;
      return data as any;
    },
    onSuccess: (result) => {
      if (result?.ranked_up) {
        toast.success(`리그 승격! ${RANK_LABELS[result.new_rank]} 리그 레벨 1 해금! 🏆`);
      } else {
        toast.success("보스전 합격 처리 완료! 🏆");
      }
      qc.invalidateQueries({ queryKey: ["member-detail", memberId] });
      qc.invalidateQueries({ queryKey: ["member-level-status", memberId] });
    },
    onError: (e) => toast.error(saveFailed(e)),
  });

  const addNote = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("manager_notes").insert({
        user_id: memberId!,
        manager_id: (await supabase.auth.getUser()).data.user!.id,
        note_type: "internal", // 회원에게 보이는 메모는 쓰지 않는다 (2026-10-15)
        content: noteContent.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("메모 저장 완료");
      setNoteContent("");
      qc.invalidateQueries({ queryKey: ["manager-notes", memberId] });
    },
    onError: () => toast.error("메모를 저장하지 못했어요 — 같은 지점 회원만 메모할 수 있어요"),
  });

  const deleteNote = useMutation({
    mutationFn: async (noteId: string) => {
      const { error } = await supabase.from("manager_notes").delete().eq("id", noteId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["manager-notes", memberId] }),
    onError: () => toast.error("내가 쓴 메모만 지울 수 있어요"),
  });

  // 락카 (2026-10-19 대표님: 회원이 수강권 화면에서 락카 번호를 본다) — 브로제이에서 가져오기 전까지 데스크에서 넣는다.
  //   권한은 서버(set_member_locker)가 본다: 관리자 = 전체, 지점장·코치 = 같은 지점 회원.
  const [lockerDraft, setLockerDraft] = useState<string | null>(null);
  const saveLocker = useMutation({
    mutationFn: async (label: string) => {
      type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>;
      const { error } = await (supabase as unknown as { rpc: Rpc }).rpc("set_member_locker", { p_user_id: memberId, p_label: label });
      if (error) throw error;
      return label.trim();
    },
    onSuccess: (label) => {
      toast.success(label ? "락카를 저장했어요 — 회원 수강권 화면에 보여요" : "락카를 지웠어요");
      setLockerDraft(null);
      qc.invalidateQueries({ queryKey: ["member-detail", memberId] });
    },
    onError: (e: Error) => toast.error(e.message || "락카를 저장하지 못했어요"),
  });

  const deleteUserMut = useMutation({
    mutationFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ targetUserId: memberId }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "삭제 실패");
      return result;
    },
    onSuccess: () => {
      toast.success("계정이 삭제되었습니다");
      refreshMemberList(qc);
      qc.invalidateQueries({ queryKey: ["approval-inbox"] });
      navigate(-1);
    },
    onError: (e: any) => toast.error(e.message),
  });

  if (isLoading || !member?.profile || !member?.progress) {
    // RouteLoader 와 톤 일치 — iframe wrapper / Suspense fallback / 본체 로딩이
    // 모두 같은 어두운 radial 배경 + 부드러운 호흡 로고로 통일되어
    // 회원 클릭 → iframe 새로고침 → 페이지 본체 로드 시 깜빡임이 사라진다.
    return <RouteLoader label="회원 정보를 불러오는 중" />;
  }

  const p = member.profile;
  const prog = member.progress;
  const pendingSubs = (missionSubs || []).filter(s => s.status === "pending");
  const globalLevel = RANK_ORDER.indexOf(prog.current_rank as any) * 10 + prog.current_level;

  const getLevelStatus = (rank: string, level: number) => {
    const found = (levelStatuses || []).find(ls => ls.rank_name === rank && ls.level_number === level);
    return found?.status || "locked";
  };

  // 생성된 타입에 아직 없는 회원권 칸 — DB 에는 있음
  const memberPlan = p as typeof p & { gym_reg_date?: string | null; membership_end?: string | null };

  const TABS: { key: TabKey; label: string; icon: any }[] = [
    { key: "overview", label: "개요", icon: User },
    ...(canPass ? [{ key: "pass" as TabKey, label: "수강", icon: Ticket }] : []),
    // 회원이 내정보에서 보는 것 그대로 — 출석 요약 · 지금까지 이룬 것 (2026-10-21 대표님)
    ...(canAttendance ? [{ key: "myinfo" as TabKey, label: "내정보", icon: CircleUser }] : []),
    ...(canAttendance ? [{ key: "attendance" as TabKey, label: "출석", icon: CalendarCheck }] : []),
    { key: "missions", label: "미션 승인", icon: FileText },
    { key: "levelmap", label: "로드맵 체크", icon: Map },
    { key: "activity", label: "활동", icon: Activity },
    ...(canMemo ? [{ key: "notes" as TabKey, label: "회원 메모", icon: MessageSquare }] : []),
  ];

  return (
    <div className="mx-auto max-w-lg px-4 pb-32 pt-4">
      {/* Header */}
      <div className="mb-4 flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="rounded-full bg-secondary p-2 active:scale-95">
          <ArrowLeft className="h-5 w-5 text-secondary-foreground" />
        </button>
        {/* 회원 확인 사진 — 그 지점 지도진 · 본사만 · 누르면 크게 · 찍기/바꾸기 (2026-12-10 대표님 「얼굴을 알면 회원관리할때 더편할것같아」) */}
        {!isStaffProfile(p) && <MemberFacePhoto memberId={p.user_id} name={p.nickname || p.name || "회원"} />}
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-lg text-foreground">{p.nickname || p.name}</h1>
            {isStaffProfile(p) ? (
              // 153OS 지도진 명단에 있는 코치님·지점장님 — 역할이 member 여도 회원이 아니다 (2026-09-23)
              // 대표님 지시: 코치님은 모두 챔피언 · Lv.77 (화면 전용)
              <span className="rounded-full bg-reward/20 px-2 py-0.5 text-[10px] font-bold text-reward">{staffChampionLine(p)}</span>
            ) : member.memberRole === "branch_manager" || member.memberRole === "coach" ? (
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">관장님</span>
            ) : member.memberRole === "super_admin" || member.memberRole === "admin" ? (
              <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-bold text-destructive">관리자</span>
            ) : (
              <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-muted-foreground">회원</span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {p.branch_name}
            {" · "}
            {member.signupProvider === "google" ? "Google 가입" : member.signupProvider === "apple" ? "Apple 가입" : "일반 가입"}
          </p>
        </div>
        {!isStaffProfile(p) && (
          <RankBadge rank={prog.current_rank as Enums<"rank_name">} level={prog.current_level} size="sm" />
        )}
      </div>

      {/* Summary Card */}
      <div className="mb-4 rounded-2xl border border-border bg-card p-4 shadow-elev-1">
        <div className="grid grid-cols-4 gap-2 text-center">
          <MiniStat label="총 XP" value={prog.total_xp.toLocaleString()} />
          {canAttendance
            ? <MiniStat label="총 운동" value={attHist.data ? `${minutesToHours(attHist.data.totalMinutes)}시간` : "…"} />
            : <MiniStat label="출석일" value={`${prog.streak_days}일`} />}
          {isStaffProfile(p)
            ? <MiniStat label={STAFF_CHAMPION_LABEL} value={`Lv.${STAFF_CHAMPION_LEVEL}`} />
            : <MiniStat label="진행" value={`${globalLevel}/40`} />}
          <MiniStat label="대기" value={`${pendingSubs.length}건`} highlight={pendingSubs.length > 0} />
        </div>
      </div>

      {/* ─── 관리자 레벨 조정 패널 (super_admin / branch_manager / coach 만 자동 표시) ─── */}
      <div className="mb-4">
        <LevelAdminPanel
          memberId={p.user_id}
          memberName={p.nickname || p.name}
          currentRank={prog.current_rank}
          currentLevel={prog.current_level}
          mode="full"
        />
      </div>

      {/* Tabs */}
      <div className="mb-4 flex gap-1 overflow-x-auto scrollbar-hide">
        {TABS.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition-all active:scale-95 ${
              activeTab === tab.key ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
            }`}
          >
            <tab.icon className="h-3 w-3" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Overview Tab ── */}
      {activeTab === "overview" && (
        <div className="space-y-3">
          {/* 운동 요약 — 총 운동 시간 · 이번 달 · 지난달 · 연속 출석 → '출석' 탭에 그래프 · 날짜별 전체 (2026-10-22 횟수 → 시간) */}
          {canAttendance && <AttendanceSummaryCard userId={memberId} audience="staff" onOpenAll={() => setActiveTab("attendance")} />}
          {canAttendance && (
            <button
              type="button"
              onClick={() => setActiveTab("myinfo")}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/5 text-[13.5px] font-bold text-primary transition-transform active:scale-[0.98]"
            >
              <CircleUser className="h-4 w-4" /> 회원 내정보 보기 · 출석 · 지금까지 이룬 것
            </button>
          )}
          {(memberPlan.gym_reg_date || memberPlan.membership_end) && (
            <InfoCard label="회원권" value={`${memberPlan.gym_reg_date ?? "?"} ~ ${memberPlan.membership_end ?? "?"}`} />
          )}
          {(p.pt_ticket || p.pt_remaining != null || p.pt_until) && (
            <InfoCard
              label="PT"
              value={[p.pt_ticket, p.pt_remaining != null ? `남은 ${p.pt_remaining}회` : null, (p.pt_end_date ?? p.pt_until) ? `~${p.pt_end_date ?? p.pt_until}` : null]
                .filter(Boolean)
                .join(" · ") || "-"}
            />
          )}
          {/* 락카 — 회원 수강권 화면에 보인다 (2026-10-19) */}
          <div className="rounded-xl border border-border bg-card px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-muted-foreground">락카</span>
              {lockerDraft === null && (
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium text-foreground">{p.locker_label || "없음"}</span>
                  <button
                    onClick={() => setLockerDraft(p.locker_label ?? "")}
                    className="shrink-0 rounded-lg bg-secondary px-2.5 py-1 text-xs font-bold text-secondary-foreground active:scale-95"
                  >
                    {p.locker_label ? "바꾸기" : "넣기"}
                  </button>
                </div>
              )}
            </div>
            {lockerDraft !== null && (
              <>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    autoFocus
                    value={lockerDraft}
                    onChange={(e) => setLockerDraft(e.target.value.slice(0, 30))}
                    onKeyDown={(e) => { if (e.key === "Enter" && !saveLocker.isPending) saveLocker.mutate(lockerDraft); }}
                    placeholder="예: 54 · 개인락카 / 54"
                    className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                  <button
                    disabled={saveLocker.isPending || !lockerDraft.trim()}
                    onClick={() => saveLocker.mutate(lockerDraft)}
                    className="shrink-0 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground active:scale-95 disabled:opacity-50"
                  >
                    저장
                  </button>
                  <button
                    disabled={saveLocker.isPending}
                    onClick={() => setLockerDraft(null)}
                    className="shrink-0 rounded-lg bg-secondary px-3 py-2 text-xs font-bold text-secondary-foreground active:scale-95"
                  >
                    취소
                  </button>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>본인과 지도진만 볼 수 있어요{p.branch_name === BROJ_ENTRY_BRANCH ? ` · ${BROJ_RENTAL_HINT}` : ""}</span>
                  {p.locker_label && (
                    <button
                      disabled={saveLocker.isPending}
                      onClick={() => saveLocker.mutate("")}
                      className="shrink-0 font-bold text-destructive disabled:opacity-50"
                    >
                      락카 지우기
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          {/* 보호자(엄마 · 아빠) — 연결 보기 · 데스크 QR · 끊기 (2026-11-23). 권한 · 함수가 없으면 칸이 안 그려진다 */}
          {memberId && <GuardianStaffSection memberId={memberId} memberName={p.nickname || p.name || "회원"} />}
          <InfoCard label="현재 랭크" value={formatRank(prog.current_rank, prog.current_level)} />
          <InfoCard label="보스전 클리어" value={`${prog.bosses_cleared}회`} />
          {handWrap.data && handWrap.data.goal > 0 && (
            <InfoCard
              label="붕대 집 연습"
              value={
                handWrap.data.days === 0
                  ? "아직 기록 없음"
                  : `${Math.min(handWrap.data.days, handWrap.data.goal)}/${handWrap.data.goal}일${
                      handWrap.data.rewarded || handWrap.data.days >= handWrap.data.goal ? " 완료" : ""
                    }${handWrap.data.lastOn ? ` · 마지막 ${handWrap.data.lastOn.slice(5).replace("-", "/")}` : ""}`
              }
            />
          )}
          <InfoCard label="이름" value={p.name} />
          <InfoCard label="전화번호" value={p.phone_number || "미등록"} />

          {/* Quick Actions */}
          <div className="space-y-2 pt-2">
            <h3 className="text-sm font-bold text-foreground">빠른 액션</h3>
            <div className="grid grid-cols-2 gap-2">
              <ActionBtn label="승인대기 보기" onClick={() => setActiveTab("missions")} count={pendingSubs.length} />
              <ActionBtn label="로드맵 체크" onClick={() => setActiveTab("levelmap")} />
              <button
                onClick={() => navigate(`/manager/member/${memberId}/preview`)}
                className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/5 py-3 text-sm font-bold text-primary transition-all active:scale-[0.98]"
              >
                <Eye className="h-4 w-4" /> 회원 앱으로 보기
              </button>
              {prog.current_level === 10 && (
                <button
                  onClick={() => bossBattleMut.mutate()}
                  disabled={bossBattleMut.isPending}
                  className="col-span-2 rounded-xl bg-reward py-3 text-sm font-bold text-reward-foreground shadow transition-all active:scale-[0.98] disabled:opacity-50"
                >
                  🏆 보스전 합격 처리
                </button>
              )}
            </div>
          </div>

          {/* 153 마일리지 — 데스크 결제 할인 */}
          {canMileage && mileage && (
            <div className="space-y-2 pt-2 border-t border-border">
              <h3 className="text-sm font-bold text-foreground">🪙 153 마일리지 · 데스크 결제 할인</h3>
              <div className="rounded-xl bg-amber-500/10 p-3 text-center">
                <span className="text-2xl font-bold text-foreground">{mileage.balance.toLocaleString("ko-KR")}점</span>
                <p className="mt-1 text-xs text-muted-foreground">1점 = 1원 · 수강료 · 운동복 · 락카 10% · 153마켓 용품 5%까지 · 1,000점 단위</p>
              </div>
              {(mileage.summary ?? []).length > 0 && (
                <div className="flex flex-wrap gap-1.5" aria-label="마일리지 받은 곳 합계">
                  {(mileage.summary ?? []).map((sm) => (
                    <span key={sm.kind} className="rounded-pill border border-border bg-card px-2.5 py-1 text-[11.5px] font-bold text-foreground">
                      {MILEAGE_KIND_LABEL[sm.kind] ?? sm.kind}{" "}
                      {sm.earned > 0 && <span className="text-amber-600">+{sm.earned.toLocaleString("ko-KR")}</span>}
                      {sm.spent < 0 && <span className="text-muted-foreground"> {sm.spent.toLocaleString("ko-KR")}</span>}
                      <span className="font-medium text-muted-foreground"> · {sm.count.toLocaleString("ko-KR")}건</span>
                    </span>
                  ))}
                </div>
              )}
              {/* 마일리지 지급 — 전체관리자(대표님)만 · 챔피언 머니처럼 (2026-11-09) */}
              {canGrantMileage && (
                <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                  <p className="text-xs font-bold text-foreground">
                    마일리지 지급 <span className="font-medium text-muted-foreground">· 전체관리자</span>
                  </p>
                  <div className="flex gap-2">
                    <input
                      inputMode="numeric"
                      value={mlGrantAmt}
                      onChange={(e) => setMlGrantAmt(formatGrantInput(e.target.value))}
                      placeholder="줄 점수"
                      aria-label="줄 마일리지 점수"
                      className="w-28 shrink-0 rounded-lg border border-border bg-background px-3 py-2 text-sm"
                    />
                    <input
                      value={mlGrantReason}
                      onChange={(e) => setMlGrantReason(e.target.value)}
                      maxLength={MILEAGE_GRANT_REASON_MAX}
                      placeholder="사유 (회원 내역에 보여요)"
                      aria-label="지급 사유"
                      className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={mlGrantNotify}
                      onChange={(e) => setMlGrantNotify(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    회원에게 알림 보내기
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const amount = parseGrantAmount(mlGrantAmt);
                      const err = grantAmountError(amount);
                      if (err) {
                        toast.error(err);
                        return;
                      }
                      const reason = grantReason(mlGrantReason);
                      if (!window.confirm(grantConfirmText(p.name || p.nickname || "", amount, reason, mlGrantNotify))) return;
                      grantMileageMut.mutate({ amount, reason, notify: mlGrantNotify, requestId: mlGrantReq });
                    }}
                    disabled={grantMileageMut.isPending || !mlGrantAmt}
                    className="w-full rounded-xl bg-status-complete/20 py-2.5 text-sm font-bold text-status-complete active:scale-95 disabled:opacity-40"
                  >
                    {grantMileageMut.isPending ? "주는 중..." : "마일리지 지급"}
                  </button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="무엇을 결제하나요">
                {([
                  ["membership", "수강료 · 운동복 · 락카", "10%까지"],
                  ["market", "153마켓 용품", "5%까지"],
                ] as const).map(([k, label, sub]) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={mlKind === k}
                    onClick={() => setMlKind(k)}
                    className={`rounded-xl border px-2 py-2 text-xs font-bold leading-tight ${mlKind === k ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-muted-foreground"}`}
                  >
                    {label}
                    <span className="block font-medium">{sub}</span>
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  inputMode="numeric"
                  value={mlPay}
                  onChange={(e) => setMlPay(e.target.value)}
                  placeholder="결제 금액(원)"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
                />
                <input
                  inputMode="numeric"
                  value={mlUse}
                  onChange={(e) => setMlUse(e.target.value)}
                  placeholder={mlMax > 0 ? `사용 점수 (최대 ${mlMax.toLocaleString("ko-KR")})` : "사용 점수"}
                  className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
                />
              </div>
              <input
                value={mlMemo}
                onChange={(e) => setMlMemo(e.target.value)}
                placeholder="메모 (예: 3개월권 재등록)"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => mlMax > 0 && setMlUse(String(mlMax))}
                  disabled={mlMax <= 0}
                  className="rounded-xl border border-border bg-card py-2.5 text-sm font-bold text-foreground active:scale-95 disabled:opacity-40"
                >
                  최대로 쓰기
                </button>
                <button
                  type="button"
                  onClick={() => useMileageMut.mutate()}
                  disabled={useMileageMut.isPending || !mlUse || !mlPay}
                  className="rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground active:scale-95 disabled:opacity-40"
                >
                  {useMileageMut.isPending ? "처리 중..." : "마일리지 사용"}
                </button>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                차감한 만큼 브로제이 결제 금액에서 직접 빼 주세요. 누가 언제 얼마를 썼는지 기록이 남아요.
              </p>
              {mileage.items.length > 0 && (
                <div className="space-y-1.5">
                  <p className="px-0.5 text-xs font-bold text-foreground">
                    받은·쓴 기록 <span className="font-medium text-muted-foreground">· {(mileage.count ?? mileage.items.length).toLocaleString("ko-KR")}건</span>
                  </p>
                  <ul className="divide-y divide-border/60 rounded-xl border border-border bg-card px-3">
                    {(mlShowAll ? mileage.items : mileage.items.slice(0, 8)).map((it, i) => (
                      <li key={`${it.at}-${i}`} className="flex items-start gap-2 py-2">
                        <span className="w-16 shrink-0 pt-0.5 text-[11px] text-muted-foreground">{fmtDay(it.at)}</span>
                        <span className="min-w-0 flex-1 text-[12px] leading-snug text-foreground">
                          {it.kind && (
                            <span className="mr-1 rounded bg-secondary px-1 py-px text-[10px] font-bold text-muted-foreground">
                              {MILEAGE_KIND_LABEL[it.kind] ?? it.kind}
                            </span>
                          )}
                          {it.reason || "마일리지"}
                        </span>
                        <span className={`shrink-0 pt-0.5 text-[12px] font-bold ${it.amount >= 0 ? "text-amber-600" : "text-muted-foreground"}`}>
                          {it.amount > 0 ? "+" : ""}
                          {it.amount.toLocaleString("ko-KR")}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {mileage.items.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setMlShowAll((v) => !v)}
                      className="w-full rounded-xl border border-border bg-card py-2 text-[12px] font-bold text-foreground active:scale-[0.99]"
                    >
                      {mlShowAll ? "접기" : `전체 ${mileage.items.length.toLocaleString("ko-KR")}건 보기`}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Fight Money Management */}
          <div className="space-y-2 pt-2 border-t border-border">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
              <Banknote className="h-4 w-4 text-reward" /> 챔피언 머니 관리
            </h3>
            <div className="rounded-xl bg-reward/10 p-3 text-center">
              <span className="text-2xl font-bold text-reward-foreground">💵 {memberWallet.data?.gems_balance?.toLocaleString() || 0}</span>
              <p className="text-xs text-muted-foreground mt-1">현재 보유 챔피언 머니</p>
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                value={gemAmount}
                onChange={e => setGemAmount(e.target.value)}
                placeholder="수량"
                className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={gemReason}
                onChange={e => setGemReason(e.target.value)}
                placeholder="사유"
                className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  const amt = parseInt(gemAmount);
                  if (!amt || amt <= 0) { toast.error("수량을 입력하세요"); return; }
                  grantGems.mutate({ userId: memberId!, amount: amt, reason: gemReason || "관리자 수동 지급" }, {
                    onSuccess: () => { toast.success(`+${amt} 챔피언 머니 지급!`); setGemAmount(""); setGemReason(""); memberWallet.refetch(); }
                  });
                }}
                disabled={grantGems.isPending}
                className="rounded-xl bg-status-complete/20 py-2.5 text-sm font-bold text-status-complete active:scale-95 disabled:opacity-50"
              >
                💵 지급
              </button>
              <button
                onClick={() => {
                  const amt = parseInt(gemAmount);
                  if (!amt || amt <= 0) { toast.error("수량을 입력하세요"); return; }
                  grantGems.mutate({ userId: memberId!, amount: -amt, reason: gemReason || "관리자 수동 차감" }, {
                    onSuccess: () => { toast.success(`-${amt} 챔피언 머니 차감`); setGemAmount(""); setGemReason(""); memberWallet.refetch(); }
                  });
                }}
                disabled={grantGems.isPending}
                className="rounded-xl bg-destructive/20 py-2.5 text-sm font-bold text-destructive active:scale-95 disabled:opacity-50"
              >
                💵 차감
              </button>
            </div>
          </div>

          {/* Super Admin: Bulk Complete */}
          {role === "super_admin" && (
            <div className="space-y-2 pt-2 border-t border-border">
              <h3 className="text-sm font-bold text-destructive flex items-center gap-1.5">
                <Shield className="h-4 w-4" /> 전체관리자 전용
              </h3>
              <button
                onClick={() => setShowBulkComplete(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-destructive/30 bg-destructive/5 py-3 text-sm font-bold text-destructive transition-all active:scale-[0.98] hover:bg-destructive/10"
              >
                <Crown className="h-4 w-4" /> 회원 전체 완료 처리
              </button>
              <button
                onClick={() => {
                  if (confirm(`"${p.nickname || p.name}" 계정을 완전히 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`)) {
                    deleteUserMut.mutate();
                  }
                }}
                disabled={deleteUserMut.isPending}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-destructive py-3 text-sm font-bold text-destructive-foreground transition-all active:scale-[0.98] disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                {deleteUserMut.isPending ? "삭제 중..." : "계정 삭제"}
              </button>
              <p className="text-center text-[10px] text-muted-foreground">모든 데이터가 영구 삭제됩니다</p>
            </div>
          )}
        </div>
      )}

      {/* ── Attendance Tab — 출석 기록 전체 (관리자 · 지점장) ── */}
      {activeTab === "pass" && canPass && <MemberPassPanel profile={p as Parameters<typeof MemberPassPanel>[0]["profile"]} />}

      {activeTab === "attendance" && canAttendance && <AttendanceHistoryPanel userId={memberId} audience="staff" />}

      {/* ── 내정보 Tab — 회원이 내정보 '내 기록'에서 보는 화면 (관리자 · 지점장) ── */}
      {activeTab === "myinfo" && canAttendance && memberId && (
        <MemberMyInfoView userId={memberId} name={p.nickname || p.name} onOpenAttendance={() => setActiveTab("attendance")} />
      )}

      {/* ── Missions Tab ── */}
      {activeTab === "missions" && (
        <div className="space-y-3">
          {(missionSubs || []).length === 0 ? (
            <EmptyState text="제출된 미션이 없습니다" />
          ) : (
            (missionSubs || []).map(sub => (
              <div key={sub.id} className={`rounded-2xl border p-4 ${
                sub.status === "pending" ? "border-status-pending/30 bg-status-pending/5" : "border-border bg-card"
              }`}>
                <div className="mb-2">
                  <p className="text-sm font-bold text-foreground">{sub.missions?.title || "미션"}</p>
                  <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{new Date(sub.requested_at).toLocaleDateString("ko-KR")}</span>
                    <span className={`font-bold ${STATUS_LABELS[sub.status]?.color || ""}`}>
                      {STATUS_LABELS[sub.status]?.label || sub.status}
                    </span>
                  </div>
                  {sub.coach_note && (
                    <p className="mt-1 text-xs text-muted-foreground italic">💬 {sub.coach_note}</p>
                  )}
                </div>

                {/* Video evidence */}
                {((sub as any).video_url || sub.status === "pending") && (
                  <div className="mb-3">
                    <MissionVideoUpload
                      submissionId={sub.id}
                      videoUrl={(sub as any).video_url}
                      timestampComments={((sub as any).video_timestamp_comments as any[]) || []}
                      isManager={true}
                    />
                  </div>
                )}

                {sub.status === "pending" && (
                  <div className="space-y-2">
                    <input
                      value={actionNote}
                      onChange={e => setActionNote(e.target.value)}
                      placeholder="코멘트 (선택)"
                      className="w-full rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
                    />
                    <div className="flex gap-2">
                      <button onClick={() => approveMission.mutate(sub.id)} disabled={approveMission.isPending}
                        className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-status-complete py-2 text-xs font-bold text-primary-foreground active:scale-95 disabled:opacity-50">
                        <Check className="h-3 w-3" /> 승인
                      </button>
                      <button onClick={() => revisionMission.mutate(sub.id)} disabled={revisionMission.isPending}
                        className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-amber-500 py-2 text-xs font-bold text-white active:scale-95 disabled:opacity-50">
                        <Pencil className="h-3 w-3" /> 수정요청
                      </button>
                      <button onClick={() => rejectMission.mutate(sub.id)} disabled={rejectMission.isPending}
                        className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-destructive py-2 text-xs font-bold text-destructive-foreground active:scale-95 disabled:opacity-50">
                        <X className="h-3 w-3" /> 반려
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ── Level Map Tab ── */}
      {activeTab === "levelmap" && (
        <div className="space-y-5">
          {RANK_ORDER.map((rank, ri) => (
            <div key={rank}>
              <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-foreground">
                <span>{RANK_ICONS[rank]}</span>
                {RANK_LABELS[rank]} 리그
              </h3>
              <div className="grid grid-cols-5 gap-1.5">
                {Array.from({ length: 10 }, (_, i) => i + 1).map(lvl => {
                  const status = getLevelStatus(rank, lvl);
                  const gLvl = ri * 10 + lvl;
                  const isCurrent = gLvl === globalLevel;
                  const statusInfo = STATUS_LABELS[status] || STATUS_LABELS.locked;

                  return (
                    <button
                      key={lvl}
                      onClick={() => setActionSheet({ rank: rank as Enums<"rank_name">, level: lvl, status })}
                      className={`flex flex-col items-center rounded-xl border-2 p-1.5 text-center transition-all active:scale-95 ${
                        isCurrent ? "border-primary bg-primary/10" :
                        status === "approved" || status === "boss_cleared" ? "border-status-complete/30 bg-status-complete/5" :
                        status === "pending" ? "border-status-pending/30 bg-status-pending/5" :
                        status === "revision_requested" ? "border-amber-500/30 bg-amber-500/5" :
                        status === "rejected" ? "border-destructive/30 bg-destructive/5" :
                        status === "in_progress" ? "border-primary/30 bg-primary/5" :
                        "border-border bg-card"
                      }`}
                    >
                      <span className="text-[10px] font-bold text-foreground">{gLvl}</span>
                      <span className={`text-[8px] font-medium ${statusInfo.color}`}>
                        {status === "approved" ? "✅" : status === "boss_cleared" ? "🏆" : status === "pending" ? "⏳" : status === "revision_requested" ? "✏️" : status === "rejected" ? "❌" : status === "in_progress" ? "▶️" : "🔒"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <p className="text-[10px] text-muted-foreground text-center">
            노드를 탭하면 상태 변경 액션시트가 열립니다. 변경 이력과 되돌리기가 가능합니다.
          </p>

          {/* Action Sheet */}
          {actionSheet && memberId && (
            <LevelStatusActionSheet
              open={!!actionSheet}
              onOpenChange={(open) => !open && setActionSheet(null)}
              memberId={memberId}
              rank={actionSheet.rank}
              level={actionSheet.level}
              currentStatus={actionSheet.status}
            />
          )}
        </div>
      )}

      {/* ── Activity Tab ── */}
      {activeTab === "activity" && (
        <div className="space-y-2">
          {isHq && (
            <>
              <h3 className="px-1 pt-1 text-sm font-bold text-foreground">
                앱·커뮤니티 활동 <span className="text-muted-foreground">· 전체관리자만</span>
              </h3>
              <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
                글·댓글·153·응원·복싱파트너·같이 운동·하트·퀴즈·컨디션·게임·챌린지·153 PB·레벨·설문 참여·마일리지. 메시지(DM) 내용과 설문 답변(익명)은 보이지 않아요.
              </p>
              {appActivityLoading ? (
                <p className="px-1 py-3 text-xs text-muted-foreground">불러오는 중…</p>
              ) : (appActivity ?? []).length === 0 ? (
                <EmptyState text="앱·커뮤니티 활동이 없습니다" />
              ) : (
                <>
                  <div className="overflow-hidden rounded-xl border border-border bg-card">
                    {(actShowAll ? appActivity ?? [] : (appActivity ?? []).slice(0, 30)).map((a, i) => (
                      <div key={`${a.type}-${a.at}-${i}`} className={`px-4 py-2.5 ${i > 0 ? "border-t border-border" : ""}`}>
                        <div className="flex items-center gap-1.5">
                          <span className="shrink-0 rounded bg-secondary px-1.5 py-px text-[10px] font-bold text-muted-foreground">
                            {APP_ACTIVITY_LABEL[a.type] ?? a.type}
                          </span>
                          <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{a.title}</p>
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            {fmtDay(a.at)} {fmtTime(a.at)}
                          </span>
                        </div>
                        {(a.detail || a.meta?.visibility === "partners" || a.meta?.visibility === "private" || a.meta?.hidden) && (
                          <p className="mt-1 whitespace-pre-wrap break-words text-[12.5px] leading-relaxed text-muted-foreground">
                            {/* 공개 범위 — 전체 공개는 표시 안 함 (2026-10-18 친구만 · 나만 보기) */}
                            {a.meta?.visibility === "partners" && <span className="mr-1 font-bold">[친구만]</span>}
                            {a.meta?.visibility === "private" && <span className="mr-1 font-bold">[나만 보기]</span>}
                            {a.meta?.hidden && <span className="mr-1 font-bold text-destructive">[숨긴 글]</span>}
                            {a.detail}
                          </p>
                        )}
                        {a.meta?.photo && (
                          <img src={a.meta.photo} alt="회원이 올린 사진" loading="lazy" className="mt-1.5 max-h-48 rounded-lg object-cover" />
                        )}
                      </div>
                    ))}
                  </div>
                  {(appActivity ?? []).length > 30 && (
                    <button
                      type="button"
                      onClick={() => setActShowAll((v) => !v)}
                      className="w-full rounded-xl border border-border bg-card py-2 text-[12px] font-bold text-foreground active:scale-[0.99]"
                    >
                      {actShowAll ? "접기" : `전체 ${(appActivity ?? []).length}건 보기`}
                    </button>
                  )}
                </>
              )}
            </>
          )}
          <h3 className="px-1 pt-3 text-sm font-bold text-foreground">XP 기록</h3>
          {(xpLogs || []).length === 0 ? (
            <EmptyState text="활동 기록이 없습니다" />
          ) : (
            (xpLogs || []).map(log => (
              <div key={log.id} className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-foreground">{log.reason}</p>
                  <p className="text-xs text-muted-foreground">{new Date(log.created_at).toLocaleDateString("ko-KR")} {new Date(log.created_at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</p>
                </div>
                <span className={`text-xs font-bold ${log.amount > 0 ? "text-primary" : "text-muted-foreground"}`}>
                  {log.amount > 0 ? "+" : ""}{log.amount} XP
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* ── Notes Tab ── */}
      {activeTab === "notes" && (
        <div className="space-y-4">
          {/* Add note */}
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">
              🔒 지점장·전체관리자만 봐요. 회원 본인과 다른 회원·코치님에게는 보이지 않아요.
            </p>
            <textarea
              value={noteContent}
              onChange={e => setNoteContent(e.target.value)}
              placeholder="예) 왼쪽 어깨 수술 이력 · 평일 저녁 7시 운동 · 다이어트 목표"
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
              rows={3}
            />
            <button
              onClick={() => noteContent.trim() && addNote.mutate()}
              disabled={!noteContent.trim() || addNote.isPending}
              className="mt-2 w-full rounded-xl bg-primary py-2.5 text-sm font-bold text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-50"
            >
              저장
            </button>
          </div>

          {/* Notes list */}
          {(notes || []).length === 0 && <EmptyState text="아직 메모가 없어요" />}
          {(notes || []).map(note => (
            <div key={note.id} className="rounded-xl border border-border bg-card p-3">
              <div className="mb-1 flex items-center gap-2">
                <span className="text-[11px] font-bold text-foreground">{note.author}</span>
                <span className="text-[10px] text-muted-foreground">
                  {new Date(note.created_at).toLocaleDateString("ko-KR")}
                </span>
                {(note.manager_id === myId || role === "super_admin") && (
                  <button
                    onClick={() => deleteNote.mutate(note.id)}
                    disabled={deleteNote.isPending}
                    className="ml-auto text-[11px] font-bold text-muted-foreground underline disabled:opacity-50"
                  >
                    지우기
                  </button>
                )}
              </div>
              <p className="whitespace-pre-wrap text-sm text-foreground">{note.content}</p>
            </div>
          ))}
        </div>
      )}

      {/* Bulk Complete Modal (super_admin only) */}
      {role === "super_admin" && memberId && (
        <BulkCompleteModal
          open={showBulkComplete}
          onClose={() => setShowBulkComplete(false)}
          memberId={memberId}
          memberName={p.nickname || p.name}
          currentRank={prog.current_rank}
          currentLevel={prog.current_level}
          currentXp={prog.total_xp}
          bossesCleard={prog.bosses_cleared}
        />
      )}
    </div>
  );
};

/** 마일리지 종류 (mileage_ledger.kind) */
const MILEAGE_KIND_LABEL: Record<string, string> = {
  attendance: "출석",
  level_up: "레벨업",
  title_match: "타이틀매치",
  record: "153 레코드",
  milestone: "출석 축하",
  pt: "PT 수업",
  adjust: "사용·조정",
};

/** 앱·커뮤니티 활동 한 줄 (admin_member_activity) */
interface AppActivityItem {
  type: string;
  at: string;
  title: string;
  detail: string | null;
  meta?: { visibility?: string; hidden?: boolean; photo?: string | null } | null;
}

const APP_ACTIVITY_LABEL: Record<string, string> = {
  post: "글",
  comment: "댓글",
  "153": "153",
  cheer_sent: "응원",
  cheer_got: "응원",
  birthday_sent: "생일",
  birthday_got: "생일",
  cornerman: "복싱파트너",
  partner_call: "같이 운동",
  partner_join: "같이 운동",
  heart: "하트",
  quiz: "퀴즈",
  condition: "컨디션",
  game: "게임",
  challenge: "챌린지",
  test153: "153 PB",
  handwrap: "붕대",
  level: "레벨",
  survey: "설문",
  mileage: "마일리지",
};

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", weekday: "short" });
const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false });

const MiniStat = ({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) => (
  <div>
    <p className="text-[10px] text-muted-foreground">{label}</p>
    <p className={`text-sm font-bold ${highlight ? "text-status-pending" : "text-foreground"}`}>{value}</p>
  </div>
);

const InfoCard = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
    {/* 이름 칸은 줄지 않게 — 값이 길면 'P/T' 처럼 두 줄로 쪼개지던 것 (2026-10-19) */}
    <span className="shrink-0 whitespace-nowrap text-sm text-muted-foreground">{label}</span>
    <span className="min-w-0 text-right text-sm font-medium text-foreground">{value}</span>
  </div>
);

const ActionBtn = ({ label, onClick, count }: { label: string; onClick: () => void; count?: number }) => (
  <button onClick={onClick} className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card py-3 text-xs font-bold text-foreground transition-all active:scale-95">
    {label}
    {count !== undefined && count > 0 && (
      <span className="rounded-full bg-status-pending/20 px-1.5 py-0.5 text-[9px] font-bold text-status-pending">{count}</span>
    )}
  </button>
);

const EmptyState = ({ text }: { text: string }) => (
  <div className="rounded-2xl border border-dashed border-border p-8 text-center">
    <span className="text-3xl">📋</span>
    <p className="mt-2 text-sm text-muted-foreground">{text}</p>
  </div>
);

export default MemberDetailPage;

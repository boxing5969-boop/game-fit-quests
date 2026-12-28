import { useState, useEffect, useCallback } from "react";
import { openLevelGuide } from "@/lib/levelGuide";
import { useOnboardingState } from "@/hooks/useOnboardingState";
import DietSettingsSection from "@/components/diet/DietSettingsSection";
import AdConsentSettings from "@/components/consent/AdConsentSettings";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Save, Plus, Trash2, Pencil, Check, X, Clock, LogOut } from "lucide-react";
import { canUsePasskey, registerPasskey } from "@/lib/passkey";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { isManagerRole } from "@/lib/rankLabels";
import LaunchEventSettingsCard from "@/components/admin/LaunchEventSettingsCard";
import MileageSettingsCard from "@/components/admin/MileageSettingsCard";
import LevelTestCard from "@/components/admin/LevelTestCard";
import WelcomeLetterSettingsCard from "@/components/admin/WelcomeLetterSettingsCard";
import PushOptInCard from "@/components/notifications/PushOptInCard";
import TextScaleToggle from "@/components/profile/TextScaleToggle";
import AccountDeleteDialog from "@/components/account/AccountDeleteDialog";
import AppShareCard from "@/components/share/AppShareCard";
import GuardianLinkCard from "@/components/guardian/GuardianLinkCard";
import KidsModeRow, { KidsPreviewRow } from "@/components/kids/KidsModeRow";
import { useKidsMode } from "@/hooks/useKidsMode";
import { SettingsExpandRow, SettingsGroup, SettingsLinkRow, SettingsSwitchRow } from "@/components/settings/SettingsList";

// ── Home widget toggle helpers ──
const HOME_PREFS_KEY = "home-widget-prefs";

export interface HomeWidgetPrefs {
  showRestartRoutine: boolean;
  showWeeklyPrescription: boolean;
}

export function loadHomeWidgetPrefs(): HomeWidgetPrefs {
  try {
    const raw = localStorage.getItem(HOME_PREFS_KEY);
    if (raw) return { ...{ showRestartRoutine: true, showWeeklyPrescription: true }, ...JSON.parse(raw) };
  } catch {
    // storage 깨지거나 JSON 파싱 실패해도 기본값으로 fallback.
  }
  return { showRestartRoutine: true, showWeeklyPrescription: true };
}

function saveHomeWidgetPrefs(prefs: HomeWidgetPrefs) {
  localStorage.setItem(HOME_PREFS_KEY, JSON.stringify(prefs));
}

const useBranches = () =>
  useQuery({
    queryKey: ["branches"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("branches")
        .select("*")
        .order("name");
      if (error) throw error;
      return data;
    },
  });

/** 받침에 맞는 조사 — "선릉역점으로", "잠실로" (받침 없음·ㄹ 받침은 "로") */
const withRo = (word: string): string => {
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return "(으)로";
  const jong = code % 28;
  return jong === 0 || jong === 8 ? "로" : "으로";
};

const SettingsPage = () => {
  const navigate = useNavigate();
  const { profile, user, role, realRole, viewAsMember, setViewAsMember, refreshProfile, signOut } = useAuth();
  // 👦 키즈 화면이면 어른용 줄(153 다이어트)을 뺀다 (문서 89 · 2026-12-15 검수) — 훅이라 아래 「profile 없으면 return」보다 위에
  const kids = useKidsMode();
  const { data: branches } = useBranches();
  // 알림(/settings?guardian=1)으로 오면 「엄마 · 아빠 연결」 칸을 펼쳐 둔다 (카드가 스스로 그 자리로 내려간다)
  const [searchParams] = useSearchParams();
  const guardianLink = searchParams.get("guardian") === "1";
  // 광고 수신 동의 처리 결과 알림(/settings?focus=ad-consent)으로 오면 「광고 수신」 칸을 펼쳐 둔다 (문서 93)
  const adConsentLink = searchParams.get("focus") === "ad-consent";
  const { resetOnboarding } = useOnboardingState();
  const qc = useQueryClient();
  const [deleteOpen, setDeleteOpen] = useState(false); // 계정 삭제 확인 창

  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [saving, setSaving] = useState(false);
  const [switchingBranch, setSwitchingBranch] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  // 지문·얼굴 로그인 — 도메인·기기가 지원할 때만 화면에 띄운다.
  const [passkeyReady, setPasskeyReady] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyDone, setPasskeyDone] = useState(false);

  // Home widget prefs
  const [widgetPrefs, setWidgetPrefs] = useState<HomeWidgetPrefs>(loadHomeWidgetPrefs);
  const toggleWidget = useCallback((key: keyof HomeWidgetPrefs) => {
    setWidgetPrefs(prev => {
      const next = { ...prev, [key]: !prev[key] };
      saveHomeWidgetPrefs(next);
      return next;
    });
  }, []);

  // Branch transfer
  const [transferBranch, setTransferBranch] = useState("");
  const [transferReason, setTransferReason] = useState("");

  // Branch management (admin only)
  const [newBranch, setNewBranch] = useState("");
  const [addingBranch, setAddingBranch] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  useEffect(() => {
    if (profile) {
      setName(profile.name || "");
      setNickname(profile.nickname || "");
    }
  }, [profile]);

  // Pending transfer requests
  const { data: transferRequests } = useQuery({
    queryKey: ["my-transfer-requests", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase
        .from("branch_transfer_requests" as any)
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(5);
      return (data || []) as any[];
    },
  });

  // Manager: pending transfer requests for branch
  const { data: branchTransfers } = useQuery({
    queryKey: ["branch-transfer-requests", profile?.branch_name],
    enabled: !!profile && isManagerRole(role),
    queryFn: async () => {
      const { data } = await supabase
        .from("branch_transfer_requests" as any)
        .select("*")
        .eq("status", "pending");
      return (data || []) as any[];
    },
  });

  const requestTransferMut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("request_branch_transfer", { _to_branch: transferBranch });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("지점 이전 요청이 접수되었습니다");
      setTransferBranch("");
      setTransferReason("");
      qc.invalidateQueries({ queryKey: ["my-transfer-requests"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const approveTransferMut = useMutation({
    mutationFn: async (reqId: string) => {
      const { error } = await supabase.rpc("approve_branch_transfer", { _request_id: reqId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("지점 이전 승인 완료");
      qc.invalidateQueries({ queryKey: ["branch-transfer-requests"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const rejectTransferMut = useMutation({
    mutationFn: async (reqId: string) => {
      const { error } = await supabase.rpc("reject_branch_transfer", { _request_id: reqId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.info("지점 이전 반려 완료");
      qc.invalidateQueries({ queryKey: ["branch-transfer-requests"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ name, nickname })
        .eq("user_id", user.id);
      if (error) throw error;
      await refreshProfile();
      toast.success("프로필이 저장되었습니다 ✅");
      navigate("/mypage");
    } catch (e) {
      // 서버 가드 메시지(예: 닉네임 12자)를 그대로 보여 준다
      const msg = (e as { message?: string } | null)?.message;
      toast.error(msg && /[가-힣]/.test(msg) ? msg : "저장에 실패했습니다");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    let alive = true;
    canUsePasskey().then((ok) => { if (alive) setPasskeyReady(ok); });
    return () => { alive = false; };
  }, []);

  // 이 기기를 지문·얼굴로 등록. 실제 인증창은 브라우저가 띄운다.
  const handleRegisterPasskey = useCallback(async () => {
    setPasskeyBusy(true);
    const err = await registerPasskey("마이복서153");
    setPasskeyBusy(false);
    if (err) { toast.error(err); return; }
    setPasskeyDone(true);
    toast.success("이 기기로 지문·얼굴 로그인이 가능해졌어요");
  }, []);

  // 구글 계정을 '지금 로그인된 아이디 계정'에 연결 (Supabase manual identity linking).
  // 연결 후엔 로그인 화면의 구글 버튼으로도 동일 계정에 로그인됨. 기존 로그인 경로는 변경 없음.
  const handleLinkGoogle = async () => {
    setLinkingGoogle(true);
    try {
      const { error } = await supabase.auth.linkIdentity({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/settings` },
      });
      if (error) {
        toast.error(
          /already|exists|linked|registered|duplicate/i.test(error.message ?? "")
            ? "이 구글 계정은 이미 다른 계정에 연결되어 있어요. 관리자에게 문의해주세요."
            : "구글 연결에 실패했어요. 잠시 후 다시 시도해주세요.",
        );
        setLinkingGoogle(false);
      }
      // 성공 시 구글 동의 페이지로 이동 → /settings 로 복귀하면 자동 반영
    } catch {
      toast.error("구글 연결에 실패했어요.");
      setLinkingGoogle(false);
    }
  };

  if (!profile) return null;

  const isAdmin = role === "admin" || role === "super_admin";
  const isManager = isManagerRole(role);
  const googleLinked = (user?.identities ?? []).some((i) => i.provider === "google");
  const hasPendingTransfer = (transferRequests || []).some((r: any) => r.status === "pending");
  // 꺼진 지점(아래 '지점 관리' 스위치)은 이전 대상에서 뺀다 (2026-10-15)
  const otherBranches = (branches || []).filter(
    (b) => b.name !== profile.branch_name && (b as { is_visible?: boolean }).is_visible !== false,
  );
  // 진짜 전체관리자 — '회원으로 보기' 중(role 은 member)에도 이 카드는 보여야 끄고 지점을 바꿀 수 있다 (2026-10-21)
  const isRealSuperAdmin = realRole === "super_admin";

  // 지점 표시 켜기/끄기 — 꺼진 지점은 랭킹 · 명예의 전당 · 지점 선택에서 안 보인다 (회원·출석 데이터는 그대로)
  const toggleBranchVisible = async (id: string, visible: boolean) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).rpc("set_branch_visible", { p_branch_id: id, p_visible: visible });
    if (error) {
      toast.error(error.message || "바꾸지 못했어요");
      return;
    }
    toast.success(visible ? "앱에 보이게 했어요" : "앱에서 숨겼어요");
    qc.invalidateQueries({ queryKey: ["branches"] });
    qc.invalidateQueries({ queryKey: ["branches-list"] });
    qc.invalidateQueries({ queryKey: ["division-ranking"] });
  };

  // 전체관리자 전용 — 내 소속 지점을 바로 바꾼다 (2026-09-23 대표님 지시: 지점을 골라 커뮤니티 등 회원 화면을 체험).
  // 회원은 '지점 이전 요청' 승인 절차를 타지만, 본사 계정은 승인자가 자기 자신이라 즉시 전환한다.
  // 지점 기준으로 읽는 화면(커뮤니티·라이브보드·회원관리 통계 등)이 많아 캐시를 전부 비운다.
  const handleAdminSwitchBranch = async (name: string) => {
    if (!user || !name || name === profile.branch_name || switchingBranch) return;
    setSwitchingBranch(true);
    try {
      const { error } = await supabase.from("profiles").update({ branch_name: name }).eq("user_id", user.id);
      if (error) { toast.error(`지점 전환 실패: ${error.message}`); return; }
      await refreshProfile();
      await qc.invalidateQueries();
      toast.success(`${name}${withRo(name)} 전환했습니다. 이제 이 지점 회원 화면으로 보여요.`);
    } finally {
      setSwitchingBranch(false);
    }
  };

  const handleAddBranch = async () => {
    const trimmed = newBranch.trim();
    if (!trimmed) return;
    setAddingBranch(true);
    try {
      const { error } = await supabase.from("branches").insert({ name: trimmed });
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ["branches"] });
      setNewBranch("");
      toast.success("지점이 추가되었습니다 ✅");
    } catch {
      toast.error("지점 추가 실패");
    } finally {
      setAddingBranch(false);
    }
  };

  const handleEditBranch = async (id: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    try {
      const { data, error } = await supabase.from("branches").update({ name: trimmed }).eq("id", id).select("id");
      if (error || !data?.length) throw error ?? new Error("no_row"); // 권한이 없으면 오류 없이 0줄이다
      qc.invalidateQueries({ queryKey: ["branches"] });
      setEditingId(null);
      toast.success("지점명이 수정되었습니다 ✅");
    } catch {
      toast.error("수정 실패");
    }
  };

  const handleDeleteBranch = async (id: string, bName: string) => {
    if (!confirm(`"${bName}" 지점을 삭제하시겠습니까?`)) return;
    try {
      const { data, error } = await supabase.from("branches").delete().eq("id", id).select("id");
      if (error || !data?.length) throw error ?? new Error("no_row");
      qc.invalidateQueries({ queryKey: ["branches"] });
      toast.success("지점이 삭제되었습니다");
    } catch {
      toast.error("삭제 실패");
    }
  };

  const shortBranch = (n: string | null | undefined) => (n || "미지정").replace(/^153복싱짐\s*/, "");
  const isStaff = role === "coach" || role === "admin" || role === "branch_manager" || role === "super_admin";
  const showAdminGroup = isAdmin || isRealSuperAdmin;

  // 2026-12-03 대표님 「설정탭 … 너무 많은 글과 내가 보기 편하게 심플하게 정리해줘」 —
  //   칸 20개(설명 글이 긴 카드)를 한 줄 칸 4묶음으로: 내 계정 / 화면 · 알림 / 관리자(대표님 · 관리자만) / 기타.
  //   자세한 설정은 칸을 누르면 그 자리에서 펼쳐진다. 겹치던 '소속 지점' 고르기(관리자)는 '테스트 지점' 하나로 합쳤고,
  //   관리자 계정은 '지점 이전 요청'(바로 바꾸면 되는 칸)을 보지 않는다.
  return (
    <div className="light-surface min-h-screen mx-auto max-w-lg px-4 pb-24 pt-4">
      <div className="mb-6 flex items-center gap-3">
        <button onClick={() => navigate(-1)} aria-label="뒤로" className="rounded-full bg-secondary p-2 active:scale-95">
          <ArrowLeft className="h-5 w-5 text-secondary-foreground" />
        </button>
        <h1 className="text-title text-foreground">설정</h1>
      </div>

      <div className="space-y-6">
        {/* 지점 이전 승인 대기 — 관장님 · 지점장님 할 일 (있을 때만 맨 위) */}
        {isManager && branchTransfers && branchTransfers.length > 0 && (
          <div className="rounded-2xl border border-status-pending/30 bg-card p-4 shadow-elev-1">
            <h2 className="mb-3 text-body font-bold text-foreground">지점 이전 승인 대기 {branchTransfers.length}건</h2>
            <div className="space-y-2">
              {branchTransfers.map((req: any) => (
                <div key={req.id} className="rounded-xl border border-border bg-background p-3">
                  <p className="text-body font-medium text-foreground">{req.from_branch} → {req.to_branch}</p>
                  <p className="text-label text-muted-foreground">{new Date(req.created_at).toLocaleDateString("ko-KR")}</p>
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={() => approveTransferMut.mutate(req.id)}
                      disabled={approveTransferMut.isPending}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-status-complete py-2 text-label font-bold text-primary-foreground active:scale-95 disabled:opacity-50"
                    >
                      <Check className="h-3 w-3" /> 승인
                    </button>
                    <button
                      onClick={() => rejectTransferMut.mutate(req.id)}
                      disabled={rejectTransferMut.isPending}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-destructive py-2 text-label font-bold text-destructive-foreground active:scale-95 disabled:opacity-50"
                    >
                      <X className="h-3 w-3" /> 반려
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── 내 계정 ── */}
        <SettingsGroup title="내 계정">
          <SettingsExpandRow label="이름 · 닉네임" value={profile.nickname || profile.name || undefined}>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name" className="text-body text-muted-foreground">이름</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="이름을 입력하세요" className="rounded-xl" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="nickname" className="text-body text-muted-foreground">닉네임</Label>
                <Input id="nickname" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="닉네임을 입력하세요" maxLength={12} className="rounded-xl" />
                <p className="text-label text-muted-foreground">12자 이내 · 순위와 체육관 TV에 이 이름이 보여요</p>
              </div>
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? "저장 중..." : "저장하기"}
              </button>
            </div>
          </SettingsExpandRow>

          {passkeyReady && (
            <SettingsLinkRow
              label="지문 · 얼굴 로그인"
              value={passkeyDone ? "등록됨" : passkeyBusy ? "확인 중…" : "이 기기 등록"}
              onClick={passkeyDone ? undefined : handleRegisterPasskey}
              disabled={passkeyBusy}
            />
          )}

          <SettingsLinkRow
            label="구글 계정 연결"
            value={googleLinked ? "연결됨" : linkingGoogle ? "이동 중…" : "연결하기"}
            onClick={googleLinked ? undefined : handleLinkGoogle}
            disabled={linkingGoogle}
          />

          {/* 지점 옮기기 — 회원 · 코치님 (관리자는 아래 '테스트 지점'에서 바로 바꾼다) */}
          {!isAdmin && (
            <SettingsExpandRow label="지점 옮기기" value={hasPendingTransfer ? "승인 대기" : shortBranch(profile.branch_name)}>
              {hasPendingTransfer ? (
                <div className="rounded-xl border border-status-pending/30 bg-status-pending/5 p-4">
                  <p className="text-body font-bold text-status-pending">이전 요청 대기 중</p>
                  <p className="mt-1 text-label text-muted-foreground">관장님이 승인하면 지점이 바뀌어요</p>
                </div>
              ) : otherBranches.length > 0 ? (
                <div className="space-y-3">
                  <Select value={transferBranch} onValueChange={setTransferBranch}>
                    <SelectTrigger className="rounded-xl">
                      <SelectValue placeholder="옮길 지점 선택" />
                    </SelectTrigger>
                    <SelectContent>
                      {otherBranches.map((b) => (
                        <SelectItem key={b.id} value={b.name}>{b.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <button
                    onClick={() => transferBranch && requestTransferMut.mutate()}
                    disabled={!transferBranch || requestTransferMut.isPending}
                    className="w-full rounded-xl bg-primary py-2.5 text-body font-bold text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-50"
                  >
                    {requestTransferMut.isPending ? "요청 중..." : "이전 요청하기"}
                  </button>
                </div>
              ) : (
                <p className="text-center text-body text-muted-foreground">옮길 수 있는 지점이 없어요</p>
              )}

              {transferRequests && transferRequests.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="flex items-center gap-1 text-label font-bold text-muted-foreground">
                    <Clock className="h-3 w-3" /> 이전 이력
                  </p>
                  {transferRequests.map((req: any) => (
                    <div key={req.id} className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2">
                      <div>
                        <p className="text-label text-foreground">{req.from_branch} → {req.to_branch}</p>
                        <p className="text-label text-muted-foreground">{new Date(req.created_at).toLocaleDateString("ko-KR")}</p>
                      </div>
                      <span
                        className={`text-micro font-bold ${
                          req.status === "approved" ? "text-status-complete" : req.status === "rejected" ? "text-destructive" : "text-status-pending"
                        }`}
                      >
                        {req.status === "approved" ? "승인" : req.status === "rejected" ? "반려" : "대기"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SettingsExpandRow>
          )}

          {/* 엄마 · 아빠 연결 — 회원에게만 · 기능이 켜졌을 때만(아니면 칸이 숨는다). 알림(/settings?guardian=1)으로 오면 펼쳐 둔다 */}
          <SettingsExpandRow label="엄마 · 아빠 연결" embed defaultOpen={guardianLink}>
            <GuardianLinkCard />
          </SettingsExpandRow>
        </SettingsGroup>

        {/* ── 화면 · 알림 ── */}
        <SettingsGroup title="화면 · 알림">
          {/* 👦 키즈 화면 — 만 13세 이하 회원 · ?kids=1 미리 보기 중에만 (문서 89) */}
          <KidsModeRow />
          {/* 🌱 키즈 화면으로 보기 — 관리자 칸이 없는 코치 · 지점장은 여기에(관리자는 관리자 칸에 하나만 · 2026-12-15 검수) */}
          {!showAdminGroup && <KidsPreviewRow />}
          <div className="flex min-h-14 items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1 text-body font-medium text-foreground">화면 모드</span>
            <ThemeToggle variant="segment" className="w-52 shrink-0" />
          </div>
          <SettingsExpandRow label="글씨 크기" embed>
            <TextScaleToggle />
          </SettingsExpandRow>
          <SettingsExpandRow label="휴대폰 알림" embed>
            <PushOptInCard variant="settings" />
          </SettingsExpandRow>
          {/* 📨 광고 수신 — 앱 알림 · 문자 · 카카오톡 따로 (회원만 · 아니면 칸이 숨는다 · 문서 93) */}
          <SettingsExpandRow label="광고 수신" embed defaultOpen={adConsentLink}>
            <AdConsentSettings />
          </SettingsExpandRow>
          <SettingsExpandRow label="홈 화면 표시">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-body font-medium text-foreground">리스타트 루틴</p>
                  <p className="text-label text-muted-foreground">5일 넘게 안 오면 복귀 배너</p>
                </div>
                <Switch checked={widgetPrefs.showRestartRoutine} onCheckedChange={() => toggleWidget("showRestartRoutine")} aria-label="리스타트 루틴" />
              </div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-body font-medium text-foreground">이번 주 추천</p>
                  <p className="text-label text-muted-foreground">주간 처방 카드</p>
                </div>
                <Switch checked={widgetPrefs.showWeeklyPrescription} onCheckedChange={() => toggleWidget("showWeeklyPrescription")} aria-label="이번 주 추천" />
              </div>
            </div>
          </SettingsExpandRow>
          {/* 153 다이어트 알림 — 기능이 켜진 회원에게만 (아니면 칸이 숨는다) */}
          <SettingsExpandRow label="153 다이어트 알림" embed>
            <DietSettingsSection />
          </SettingsExpandRow>
        </SettingsGroup>

        {/* ── 관리자 — 대표님 · 관리자만. '회원으로 보기' 중에도 대표님 계정엔 보여야 끌 수 있다 ── */}
        {showAdminGroup && (
          <SettingsGroup title="관리자">
            {isRealSuperAdmin && (
              <SettingsSwitchRow
                label="👀 회원으로 보기"
                sub="관리자 화면을 숨기고 회원 화면으로 · 이 폰에서만"
                checked={viewAsMember}
                onCheckedChange={(on) => {
                  setViewAsMember(on);
                  toast.success(on ? "회원 화면으로 보는 중이에요 · 아래 띠를 누르면 돌아와요" : "관리자 화면으로 돌아왔어요");
                  if (on) navigate("/home");
                }}
              />
            )}
            {/* 🌱 키즈 화면으로 보기 — 내 계정에서 아이 회원(만 13세 이하) 홈 보기 · 이 폰에서만 (2026-12-15 · 문서 89) */}
            <KidsPreviewRow />
            {/* 테스트 지점 — 누르면 내 소속 지점이 바로 바뀌어 그 지점 회원 화면으로 보인다 (2026-10-15).
                앱에서 숨긴 지점도 고를 수 있다. 예전 '프로필 수정'의 소속 지점 고르기와 같은 일이라 여기 하나로 합쳤다 */}
            <SettingsExpandRow label="테스트 지점" value={switchingBranch ? "바꾸는 중…" : shortBranch(profile.branch_name)}>
              <div className="flex flex-wrap gap-2">
                {(branches || []).map((b) => {
                  const active = b.name === profile.branch_name;
                  const hidden = (b as { is_visible?: boolean }).is_visible === false;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      disabled={switchingBranch || active}
                      onClick={() => handleAdminSwitchBranch(b.name)}
                      className={`rounded-pill border px-3.5 py-2 text-label font-bold transition-all active:scale-95 disabled:cursor-default ${
                        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary/50"
                      }`}
                    >
                      {shortBranch(b.name)}
                      {hidden && !active && <span className="ml-1 text-micro font-medium opacity-60">(숨김)</span>}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-label text-muted-foreground">끝나면 '153본사'로 돌려 주세요</p>
            </SettingsExpandRow>
            {/* 레벨 테스트 — 체험용 계정 · 전체관리자만 (그 외엔 카드가 비어 칸이 숨는다) */}
            <SettingsExpandRow label="레벨 테스트" embed>
              <LevelTestCard />
            </SettingsExpandRow>
            {isAdmin && (
              <>
                <SettingsExpandRow label="런칭 이벤트 기간" embed>
                  <LaunchEventSettingsCard />
                </SettingsExpandRow>
                <SettingsExpandRow label="마일리지 규칙" embed>
                  <MileageSettingsCard />
                </SettingsExpandRow>
                <SettingsExpandRow label="웰컴 편지" embed>
                  <WelcomeLetterSettingsCard />
                </SettingsExpandRow>
                <SettingsExpandRow label="지점 관리" value={branches ? `${branches.length}곳` : undefined}>
                  <p className="mb-3 text-label text-muted-foreground">스위치를 끈 지점은 랭킹 · 지점 선택에서 안 보여요 · 기록은 그대로</p>
                  <div className="mb-3 flex gap-2">
                    <Input
                      value={newBranch}
                      onChange={(e) => setNewBranch(e.target.value)}
                      placeholder="새 지점명 입력"
                      className="rounded-xl"
                      onKeyDown={(e) => e.key === "Enter" && handleAddBranch()}
                    />
                    <button
                      onClick={handleAddBranch}
                      disabled={addingBranch || !newBranch.trim()}
                      className="flex shrink-0 items-center gap-1 rounded-xl bg-primary px-4 py-2 text-body font-bold text-primary-foreground transition-all active:scale-95 disabled:opacity-50"
                    >
                      <Plus className="h-4 w-4" /> 추가
                    </button>
                  </div>
                  <div className="space-y-2">
                    {(branches || []).map((b) => (
                      <div key={b.id} className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2">
                        {editingId === b.id ? (
                          <>
                            <Input
                              value={editingName}
                              onChange={(e) => setEditingName(e.target.value)}
                              className="h-8 flex-1 rounded-lg text-body"
                              onKeyDown={(e) => e.key === "Enter" && handleEditBranch(b.id)}
                              autoFocus
                            />
                            <button onClick={() => handleEditBranch(b.id)} className="rounded-lg bg-status-complete/20 p-1.5 text-status-complete active:scale-95">
                              <Check className="h-4 w-4" />
                            </button>
                            <button onClick={() => setEditingId(null)} className="rounded-lg bg-muted p-1.5 text-muted-foreground active:scale-95">
                              <X className="h-4 w-4" />
                            </button>
                          </>
                        ) : (
                          <>
                            <span
                              className={`flex-1 text-body ${
                                (b as { is_visible?: boolean }).is_visible === false ? "text-muted-foreground line-through" : "text-foreground"
                              }`}
                            >
                              {b.name}
                            </span>
                            <Switch
                              checked={(b as { is_visible?: boolean }).is_visible !== false}
                              onCheckedChange={(on) => toggleBranchVisible(b.id, on)}
                              aria-label={`${b.name} 앱에 보이기`}
                            />
                            <button
                              onClick={() => {
                                setEditingId(b.id);
                                setEditingName(b.name);
                              }}
                              aria-label={`${b.name} 이름 고치기`}
                              className="rounded-lg bg-muted p-1.5 text-muted-foreground transition-colors hover:text-foreground active:scale-95"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteBranch(b.id, b.name)}
                              aria-label={`${b.name} 지우기`}
                              className="rounded-lg bg-destructive/10 p-1.5 text-destructive transition-colors hover:bg-destructive/20 active:scale-95"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                    {(!branches || branches.length === 0) && <p className="py-3 text-center text-body text-muted-foreground">등록된 지점이 없어요</p>}
                  </div>
                </SettingsExpandRow>
              </>
            )}
          </SettingsGroup>
        )}

        {/* ── 기타 ── */}
        <SettingsGroup title="기타">
          <SettingsExpandRow label="앱 공유하기" sub="카톡 · 문자 · QR" embed>
            <AppShareCard />
          </SettingsExpandRow>
          {/* 온보딩 · 레벨업 안내 다시 보기 (2026-11-27 레벨업 안내 = 새 튜토리얼 5장) */}
          <SettingsExpandRow label="안내 다시 보기">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  resetOnboarding();
                  navigate("/onboarding");
                }}
                className="rounded-xl bg-primary/10 px-4 py-2.5 text-body font-bold text-primary transition-all active:scale-95"
              >
                앱 소개
              </button>
              <button
                type="button"
                onClick={() => openLevelGuide("settings")}
                className="rounded-xl bg-reward/15 px-4 py-2.5 text-body font-bold text-reward transition-all active:scale-95"
              >
                레벨업 안내
              </button>
            </div>
          </SettingsExpandRow>
          {isStaff && <SettingsLinkRow label="회원 관리" onClick={() => navigate("/manager")} />}
          <SettingsLinkRow label="가이드" onClick={() => navigate("/guide")} />
          {!kids.on && <SettingsLinkRow label="153 다이어트" onClick={() => navigate("/diet")} />}
          {/* 정적 페이지(public/privacy) — SPA 라우터 밖이라 a 태그로 이동 */}
          <SettingsLinkRow label="개인정보처리방침" href="/privacy" />
          {/* 계정 삭제 — 앱 안에서 바로 요청 (App Store 심사 5.1.1, 2026-10-19). 자세한 안내는 창 안 링크(/account-delete) */}
          <SettingsLinkRow label="계정 삭제" onClick={() => setDeleteOpen(true)} />
          <SettingsLinkRow
            label="로그아웃"
            danger
            icon={<LogOut className="h-4 w-4 shrink-0 text-destructive" />}
            onClick={async () => {
              await signOut();
              navigate("/");
            }}
          />
        </SettingsGroup>
        <AccountDeleteDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          onDone={async () => {
            await signOut().catch(() => undefined);
            navigate("/");
          }}
        />
      </div>
    </div>
  );
};

export default SettingsPage;
  
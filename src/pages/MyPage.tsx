import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { openLevelGuide } from "@/lib/levelGuide";
import RankBadge from "@/components/RankBadge";
import MembershipCard from "@/components/MembershipCard";
import AvatarUpload from "@/components/AvatarUpload";
import DisplayModeToggle from "@/components/profile/DisplayModeToggle";
import TextScaleToggle from "@/components/profile/TextScaleToggle";
import TimeCrewCard from "@/components/engagement/TimeCrewCard";
import AttendanceRecordCard from "@/components/profile/AttendanceRecordCard";
import RenewalStoryCard from "@/components/attendance/RenewalStoryCard";
import PayCertCard from "@/components/cert/PayCertCard";
import MileageCard from "@/components/home/MileageCard";
import MyPayHistorySheet from "@/components/membership/MyPayHistorySheet";
import NicknameEditSheet from "@/components/license/NicknameEditSheet";
import { hasOwnNickname, shownName, withRo } from "@/lib/nicknameRules";
import { setCommunityAutoPost } from "@/services/communityFeedService";
import { setCheerNotify } from "@/services/cheerService";
import { useMyReceivedCheers } from "@/hooks/useSecondCheer";
import ReceivedCheersSheet from "@/components/engagement/ReceivedCheersSheet";
import { Switch } from "@/components/ui/switch";
import XPBar from "@/components/XPBar";
import CharacterSprite from "@/components/CharacterSprite";
import { useMemberCharacterAssignment } from "@/hooks/useCharacterData";
import { ArrowLeft, MapPin, Calendar, ChevronRight, KeyRound, Award, Palette, Banknote, Sparkles, Clock, Receipt, PenLine } from "lucide-react";
import { isManagerRole } from "@/lib/rankLabels";
import { useKidsMode } from "@/hooks/useKidsMode";
import { isStaffProfile, staffChampionLine, staffDisplayName } from "@/lib/staffDisplay";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useBadges, useMyBadges, useXpLogs } from "@/hooks/useQuestData";
import { toast } from "sonner";
import type { Enums } from "@/integrations/supabase/types";
import { useWallet } from "@/hooks/useWallet";
import {
  EarnedBadgeGrid,
  LockedBadgeGrid,
  LevelUpHistory,
  RecentXpList,
  StatCard,
} from "@/components/shared/BadgeGrid";
import {
  BoxingHallSummaryCard,
  BoxingIqLeagueCard,
  HiddenMissionPanel,
  BoxerStyleDiagnosisCard,
  GrowthReportCard,
  ShadowBoxerCard,
} from "@/components/engagement";
import { useCaptcha } from "@/hooks/useCaptcha";
import { openCredentialChange } from "@/lib/appEvents";
import { CAPTCHA_FAIL_TEXT, isCaptchaError } from "@/lib/errorMessages";

const MyPage = () => {
  const navigate = useNavigate();
  const { user, profile, progress, role, refreshProfile } = useAuth();
  // 👦 키즈 화면 — 수강권(결제는 보호자 계정) · 설문 줄을 뺀다 (문서 89 · 2026-12-15 검수)
  const kids = useKidsMode();
  const { data: xpLogs } = useXpLogs(30);
  const { data: allBadges, isLoading: badgesLoading } = useBadges();
  const { data: myBadges } = useMyBadges();
  const { data: walletData } = useWallet();
  const { data: myCharacter } = useMemberCharacterAssignment();
  const [showPwChange, setShowPwChange] = useState(false);
  // 🔒 사람 확인 — 비밀번호 바꾸기 칸을 펼쳤을 때만 · 사이트 키 없으면 꺼짐 (문서 90)
  const captcha = useCaptcha(showPwChange);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState("");
  const [showBirthEdit, setShowBirthEdit] = useState(false);
  const [birthInput, setBirthInput] = useState(profile?.birth_date ?? "");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [autoPost, setAutoPost] = useState<boolean>((profile as any)?.community_auto_post ?? true);
  const [autoPostSaving, setAutoPostSaving] = useState(false);
  // 받은 응원함 · 응원 알림 받기 (2026-10-16 응원 업그레이드) — 응원 알림은 /mypage?cheers=1 로 온다
  const [showCheers, setShowCheers] = useState(false);
  const [cheerNotify, setCheerNotifyOn] = useState<boolean>((profile as any)?.cheer_notify ?? true);
  const [cheerNotifySaving, setCheerNotifySaving] = useState(false);
  // 프로필이 늦게 오면 그 값으로 맞춘다
  const profileCheerNotify = (profile as any)?.cheer_notify;
  useEffect(() => {
    if (typeof profileCheerNotify === "boolean") setCheerNotifyOn(profileCheerNotify);
  }, [profileCheerNotify]);
  const { data: receivedCheers } = useMyReceivedCheers();
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get("cheers") !== "1") return;
    setShowCheers(true);
    const next = new URLSearchParams(searchParams);
    next.delete("cheers");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  // 라이브보드 「수상자 축하」 QR — /mypage?focus=mileage 면 153 마일리지 칸으로 내려간다 (2026-11-17).
  // 로그인 전이면 ProtectedRoute 가 주소를 기억해 로그인 뒤 여기로 돌아온다. 내려간 뒤 주소에서 지운다.
  useEffect(() => {
    if (searchParams.get("focus") !== "mileage") return;
    let tries = 0;
    // 마일리지 칸은 서버 값을 받은 뒤에 그려져서, 나타날 때까지 0.4초마다 3초 동안 찾아본다
    const t = window.setInterval(() => {
      const el = document.getElementById("my-mileage");
      tries += 1;
      if (!el && tries < 8) return;
      window.clearInterval(t);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      const next = new URLSearchParams(searchParams);
      next.delete("focus");
      next.delete("from");
      setSearchParams(next, { replace: true });
    }, 400);
    return () => window.clearInterval(t);
  }, [searchParams, setSearchParams]);
  const [birthLoading, setBirthLoading] = useState(false);
  const [birthError, setBirthError] = useState("");
  const [showGrowthTools, setShowGrowthTools] = useState(false);
  const [showPayHistory, setShowPayHistory] = useState(false); // 결제 · 마일리지 내역 (2026-10-27)
  // 닉네임(앱 카드 · 체육관 TV 이름) 바꾸기 — 맨 위 이름 ✏️ · 계정 · 정보 줄 (2026-11-28 대표님)
  const [nickEditOpen, setNickEditOpen] = useState(false);
  // 앱 업데이트 · 검색 · 오삼코치 링크 — /mypage?nick=1 이면 그 창을 바로 열고 주소에서 지운다
  useEffect(() => {
    if (searchParams.get("nick") !== "1") return;
    setNickEditOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete("nick");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  const [showAllXp, setShowAllXp] = useState(false);
  const [showLocked, setShowLocked] = useState(false);
  const [showAllMedals, setShowAllMedals] = useState(false);


  if (!profile || !progress) return null;

  const earnedIds = new Set((myBadges || []).map(mb => mb.badge_id));
  const earned = (allBadges || []).filter(b => earnedIds.has(b.id));
  const locked = (allBadges || []).filter(b => !earnedIds.has(b.id));
  const isMaster40 = progress.current_rank === "black" && progress.current_level === 10 && progress.bosses_cleared >= 4;
  // 지도진(profiles.is_staff)은 리그·레벨 배지 대신 직함 칩 (2026-09-22)
  const isStaff = isStaffProfile(profile);
  // 카드 · TV에 지금 보이는 이름(닉네임 → 실명) · 실명과 다른 닉네임을 직접 정했는지
  const myShownName = shownName(profile);
  const ownNick = hasOwnNickname(profile);
  const levelUpLogs = (xpLogs || []).filter(l => l.reason.includes("클리어") || l.reason.includes("타이틀매치"));

  // (수강권 계산·표시는 MembershipCard 컴포넌트로 이동)

  const handlePasswordChange = async () => {
    setPwError("");
    if (newPw.length < 6) { setPwError("새 비밀번호는 6자 이상이어야 합니다"); return; }
    if (newPw !== confirmPw) { setPwError("새 비밀번호가 일치하지 않습니다"); return; }
    setPwLoading(true);
    try {
      const { data: userData } = await supabase.auth.getUser();
      const email = userData.user?.email;
      if (!email) throw new Error("이메일을 찾을 수 없습니다");
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password: currentPw, options: { captchaToken: await captcha.take() } });
      if (signInErr) { setPwError(isCaptchaError(signInErr) ? CAPTCHA_FAIL_TEXT : "현재 비밀번호가 올바르지 않습니다"); return; }
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPw });
      if (updateErr) throw updateErr;
      toast.success("비밀번호가 변경되었습니다 ✅");
      setShowPwChange(false); setCurrentPw(""); setNewPw(""); setConfirmPw("");
    } catch (err: any) { setPwError(err.message || "비밀번호 변경 실패"); }
    finally { setPwLoading(false); }
  };

  const handleBirthSave = async () => {
    setBirthError("");
    if (!user?.id) { setBirthError("로그인 상태를 확인해 주세요"); return; }
    const trimmed = birthInput.trim();
    // YYYY-MM-DD 간단 포맷 검증 (비움 = 삭제 허용)
    if (trimmed && !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      setBirthError("YYYY-MM-DD 형식으로 입력해 주세요");
      return;
    }
    setBirthLoading(true);
    try {
      const { error: updErr } = await supabase
        .from("profiles")
        .update({ birth_date: trimmed === "" ? null : trimmed })
        .eq("user_id", user.id);
      if (updErr) throw updErr;
      await refreshProfile();
      toast.success("생년월일이 저장되었습니다 ✅");
      setShowBirthEdit(false);
    } catch (err: any) {
      setBirthError(err.message || "생년월일 저장 실패");
    } finally {
      setBirthLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 pb-24 pt-4">
      <div data-tour="mypage-profile" className="mb-6 flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="rounded-full bg-secondary p-2 active:scale-95">
          <ArrowLeft className="h-5 w-5 text-secondary-foreground" />
        </button>
        <h1 className="text-title text-foreground">내정보</h1>
      </div>

      <div className="space-y-7">
        {/* ═══════════ 프로필 ═══════════ */}
        <section className="animate-slide-up space-y-3">
          {/* Character Hero Card */}
          <div className="rounded-2xl border border-border bg-gradient-to-b from-card to-secondary/20 p-5 shadow-glow-soft">
            <div className="flex items-start gap-4">
              {/* 프로필 사진 (메인) */}
              <div data-tutorial-target="profile-photo-button" className="relative flex-shrink-0">
                <AvatarUpload size="xl" />
              </div>
              {/* Profile info */}
              <div className="min-w-0 flex-1 pt-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {isStaff ? (
                      <h2 className="truncate text-heading text-foreground">{staffDisplayName(profile)}</h2>
                    ) : (
                      // 이름을 누르면 닉네임(앱 카드 · 체육관 TV 이름) 바꾸기 (2026-11-28 대표님)
                      <h2 className="text-heading text-foreground">
                        <button
                          type="button"
                          onClick={() => setNickEditOpen(true)}
                          aria-label={`${myShownName} · 닉네임 바꾸기`}
                          className="-my-2.5 flex max-w-full items-center gap-1.5 py-2.5 text-left active:opacity-60"
                        >
                          <span className="min-w-0 truncate">{myShownName}</span>
                          <PenLine className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                        </button>
                      </h2>
                    )}
                  </div>
                  {/* 보유 젬 (기존 중복 버튼에서 프로필로 통합) */}
                  <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-reward/20 px-2.5 py-1">
                    <Banknote className="h-3.5 w-3.5 text-reward" />
                    <span className="text-label font-bold text-reward-foreground">
                      {role === "admin" || role === "super_admin"
                        ? "∞"
                        : walletData?.gems_balance?.toLocaleString() || 0}
                    </span>
                  </div>
                </div>
                {/* 직접 정한 닉네임이면 실명 한 줄 · 아직 실명 그대로면 이 이름이 어디에 보이는지.
                    젬 칸 아래까지 넓게 쓰도록 이름 줄 밖에 둔다(390px 에서 안 잘리게 · 2026-11-28) */}
                {!isStaff && (ownNick ? (
                  <p className="truncate text-body text-muted-foreground">{profile.name}</p>
                ) : (
                  <p className="truncate text-label text-muted-foreground">카드 · TV에 보이는 이름</p>
                ))}
                <div className="mt-1.5 flex items-center gap-2">
                  {isStaff ? (
                    // 대표님 지시(2026-09-23): 코치님은 모두 챔피언 · Lv.77 — 화면 전용 표기
                    <span className="rounded-full bg-reward/30 px-2 py-0.5 text-label font-bold text-reward-foreground">
                      {staffChampionLine(profile)}
                    </span>
                  ) : (
                    <RankBadge rank={progress.current_rank as Enums<"rank_name">} level={progress.current_level} isMaster={isManagerRole(role)} />
                  )}
                  {role && role !== "member" && !isStaff && (
                    <span className="rounded-full bg-reward/30 px-2 py-0.5 text-label font-bold text-reward-foreground">
                      {role === "branch_manager" || role === "coach" ? "관장님" : role === "super_admin" || role === "admin" ? "전체 관리자" : role}
                    </span>
                  )}
                </div>
                {/* 캐릭터 — 아이 회원 · 코치진만 (2026-12-22 대표님 「성인들에게는 모두빼」) */}
                {(kids.on || isStaff) && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => navigate("/character-studio")}
                    className="rounded-full bg-primary/10 px-3 py-1 text-label font-bold text-primary active:scale-95"
                  >
                    캐릭터 스튜디오
                  </button>
                  {/* 글러브 캐릭터 — 캐릭터 스튜디오 버튼 옆으로 이동 */}
                  <button
                    onClick={() => navigate("/character-studio")}
                    aria-label="캐릭터 스튜디오"
                    className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-border bg-secondary active:scale-95"
                  >
                    {myCharacter?.character_presets ? (
                      <CharacterSprite
                        style={(myCharacter.character_presets.parts_json as any)?.style}
                        userId={profile.user_id}
                        partsJson={myCharacter.character_presets.parts_json as any}
                        size="sm"
                        league={progress.current_rank as any}
                        level={progress.current_level}
                        className="!w-11 !h-11"
                      />
                    ) : (
                      <span className="text-heading">🥊</span>
                    )}
                  </button>
                </div>
                )}
              </div>
            </div>
          </div>

          {/* 수강권 — 멤버십 카드 (공용 컴포넌트, 수강권 없으면 자동 숨김) */}
          <MembershipCard />

          {/* 153 마일리지 — 홈에서 옮겨 옴 (2026-10-22 대표님: "홈에는 마일리지 정보 빼 줘"). 지도진은 적립 대상이 아니라 안 그린다 */}
          {!isStaff && <MileageCard />}

          {/* 결제 · 마일리지 내역 — 앱 결제(항목 · 기간 · 할인 · 취소) + 마일리지 들어오고 나간 것 (2026-10-27 대표님) */}
          <button
            type="button"
            onClick={() => setShowPayHistory(true)}
            className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-elev-1 transition-transform active:scale-[0.99]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Receipt className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1 text-body font-bold text-foreground">결제 · 마일리지 내역</span>
            <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
          </button>
          <MyPayHistorySheet open={showPayHistory} onOpenChange={setShowPayHistory} initialTab="pay" />

          {/* 결제 확인서 — 회사에 낼 서류(복지포인트 · 자기개발비). 지도진은 대상이 아니라 안 그린다 (2026-12-08 대표님) */}
          {!isStaff && <PayCertCard />}

          {/* 나의 153 기록 — 수강권이 끝나 갈 때만 (만료 21일 전 ~ 끝나고 14일 · 2026-10-21) */}
          <RenewalStoryCard />
        </section>

        {/* ═══════════ 내 기록 ═══════════ */}
        <section className="animate-slide-up space-y-3">
          <SectionHeader>내 기록</SectionHeader>

          {/* 운동 기록 — 이번 달 · 지난달 운동 시간 (횟수 없음) · 누르면 그래프 · 날짜별 상세 (2026-10-22 대표님) */}
          <AttendanceRecordCard />

          {/* 지금까지 이룬 것은 '운동 기록 자세히 보기'(내 운동 기록)로 옮겼다 — 같은 숫자가 두 화면에 나오지 않게 (2026-10-28 리디자인) */}

          {/* 같은 시간대에 오는 사람 — 153 커뮤니티에서 옮겨 옴 (2026-10-15 커뮤니티 개편) */}
          <TimeCrewCard />

          {/* XP & Stats */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-elev-1">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-title font-bold text-foreground">{progress.total_xp.toLocaleString()}</p>
                <p className="text-label text-muted-foreground">총 XP</p>
              </div>
              {isStaff ? (
                <span className="rounded-full bg-reward/30 px-3 py-1 text-body font-bold text-reward-foreground">{staffChampionLine(profile)}</span>
              ) : (
                <RankBadge rank={progress.current_rank as Enums<"rank_name">} level={progress.current_level} size="lg" isMaster={isManagerRole(role)} />
              )}
            </div>
            <XPBar current={progress.total_xp} max={getXpToNext(progress.current_level, progress.current_rank)} />
          </div>

          {/* Stats grid */}
          <div className="grid grid-cols-3 gap-3">
            <StatCard icon="🔥" label="연속 출석" value={`${progress.streak_days}일`} />
            <StatCard icon="🏆" label="보스 클리어" value={`${progress.bosses_cleared}회`} />
            <StatCard icon="🏅" label="메달" value={`${earned.length}개`} />
          </div>

          {/* Master League */}
          {isMaster40 && (
            <div className="animate-bounce-in rounded-2xl border-2 border-reward bg-gradient-to-br from-reward/20 via-primary/10 to-reward/20 p-6 text-center shadow-glow-reward">
              <span className="text-display">👑</span>
              <h3 className="mt-2 text-heading font-bold text-foreground">마스터 리그 달성</h3>
              <p className="text-body text-muted-foreground">블랙 리그 레벨 10 달성 + 모든 타이틀매치 클리어</p>
            </div>
          )}

          {/* 획득한 메달 (상위 3개만, 나머지는 접기) — 아직 없으면 칸을 그리지 않는다 (위 '메달 0개'로 충분 · 2026-10-28 리디자인) */}
          {(badgesLoading || earned.length > 0) && (
          <div>
            <h3 className="mb-3 text-body font-bold text-foreground">획득한 메달</h3>
            <EarnedBadgeGrid badges={showAllMedals ? earned : earned.slice(0, 3)} loading={badgesLoading} />
            {earned.length > 3 && (
              <button
                onClick={() => setShowAllMedals((v) => !v)}
                className="mt-2 h-11 w-full rounded-xl border border-border text-label font-bold text-muted-foreground active:scale-[0.98]"
              >
                {showAllMedals ? "접기" : `더보기 (${earned.length - 3}개 더)`}
              </button>
            )}
          </div>
          )}

          {locked.length > 0 && (
            <div>
              <button
                onClick={() => setShowLocked((v) => !v)}
                className="mb-3 flex w-full items-center justify-between"
              >
                <h3 className="text-body font-bold text-muted-foreground">미획득 ({locked.length})</h3>
                <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${showLocked ? "rotate-90" : ""}`} />
              </button>
              {showLocked && <LockedBadgeGrid badges={locked} />}
            </div>
          )}

          {levelUpLogs.length > 0 && (
            <div>
              <h3 className="mb-3 text-body font-bold text-foreground">레벨업 기록</h3>
              <LevelUpHistory logs={levelUpLogs} />
            </div>
          )}

          {xpLogs && xpLogs.length > 0 && (
            <div>
              <h3 className="mb-3 text-body font-bold text-foreground">최근 XP 획득</h3>
              <RecentXpList logs={showAllXp ? xpLogs : xpLogs.slice(0, 1)} />
              {xpLogs.length > 1 && (
                <button
                  onClick={() => setShowAllXp((v) => !v)}
                  className="mt-2 h-11 w-full rounded-xl border border-border text-label font-bold text-muted-foreground active:scale-[0.98]"
                >
                  {showAllXp ? "접기" : `더보기 (${xpLogs.length - 1}개 더)`}
                </button>
              )}
            </div>
          )}
        </section>

        {/* ═══════════ 성장 도구 (기본 접힘) ═══════════ */}
        <section className="animate-slide-up space-y-3">
          <button
            onClick={() => setShowGrowthTools((v) => !v)}
            className="flex w-full items-center justify-between px-1"
          >
            <span className="text-heading text-foreground">성장 도구</span>
            <span className="flex items-center gap-1 text-label font-bold text-muted-foreground">
              {showGrowthTools ? "접기" : "펼치기"}
              <ChevronRight className={`h-4 w-4 transition-transform ${showGrowthTools ? "rotate-90" : ""}`} />
            </span>
          </button>
          {showGrowthTools && (
            <div className="space-y-3">
              <div data-tour="boxing-hall-card">
                <BoxingHallSummaryCard />
              </div>
              <BoxingIqLeagueCard />
              <BoxerStyleDiagnosisCard />
              <ShadowBoxerCard />
              <GrowthReportCard />
              <HiddenMissionPanel />
            </div>
          )}
        </section>

        {/* ═══════════ 계정 · 정보 ═══════════ */}
        <section className="animate-slide-up space-y-3">
          <SectionHeader>계정 · 정보</SectionHeader>

          {/* 닉네임 = 앱 카드 · 체육관 TV 이름 — 맨 위 이름 ✏️ 와 같은 창 (2026-11-28 대표님 「내정보에서 이름 바꿀수있도록」).
              지도진은 카드 · TV에 실명 + 직함으로 서서 줄을 두지 않는다 */}
          {!isStaff && (
            <button
              type="button"
              onClick={() => setNickEditOpen(true)}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-4 text-left shadow-elev-1 active:bg-secondary/50"
            >
              <div className="flex min-w-0 items-center gap-3">
                <PenLine className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="flex min-w-0 flex-col items-start">
                  <span className="text-body text-foreground">닉네임 바꾸기</span>
                  <span className="max-w-full truncate text-label text-muted-foreground">카드 · TV에 {withRo(myShownName)} 보여요</span>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          )}

          {/* 라이센스 카드 표시 — 설정이라 계정 · 정보로 옮겼다 (2026-10-28 리디자인) */}
          <DisplayModeToggle />
          {/* 글씨 크기 — 작게 · 보통 · 크게 (2026-10-28 UX 보고서 결정 4번) */}
          <TextScaleToggle />

          {/* Info */}
          <div className="rounded-2xl border border-border bg-card shadow-elev-1">
            <InfoRow icon={<MapPin className="h-4 w-4" />} label="소속 지점" value={profile.branch_name || "미설정"} />
            <InfoRow icon={<Calendar className="h-4 w-4" />} label="가입일" value={new Date(profile.created_at).toLocaleDateString("ko-KR")} last />
          </div>

          {/* Password Change */}
          <div className="rounded-2xl border border-border bg-card shadow-elev-1">
            <button onClick={() => setShowPwChange(!showPwChange)} className="flex w-full items-center justify-between px-4 py-4 active:bg-secondary/50">
              <div className="flex items-center gap-3">
                <KeyRound className="h-4 w-4 text-muted-foreground" />
                <span className="text-body text-foreground">비밀번호 변경</span>
              </div>
              <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${showPwChange ? "rotate-90" : ""}`} />
            </button>
            <button onClick={openCredentialChange} className="flex w-full items-center justify-between border-t border-border px-4 py-4 active:bg-secondary/50">
              <span className="flex items-center gap-3">
                <KeyRound className="h-4 w-4 text-muted-foreground" />
                <span className="text-body text-foreground">아이디 바꾸기</span>
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
            {showPwChange && (
              <div className="space-y-3 border-t border-border px-4 py-4">
                <input type="password" value={currentPw} onChange={e => setCurrentPw(e.target.value)} placeholder="현재 비밀번호"
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-body text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none" />
                <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)} placeholder="새 비밀번호 (6자 이상)"
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-body text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none" />
                <input type="password" value={confirmPw} onChange={e => setConfirmPw(e.target.value)} placeholder="새 비밀번호 확인"
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-body text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none" />
                {captcha.on && <div ref={captcha.ref} className="flex justify-center" style={captcha.needsTap ? undefined : { marginTop: 0 }} />}
                {pwError && <p className="text-label text-destructive">{pwError}</p>}
                <button onClick={handlePasswordChange} disabled={pwLoading}
                  className="w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground shadow-glow-soft hover:shadow-glow-primary transition-all active:scale-[0.98] disabled:opacity-50">
                  {pwLoading ? "처리 중..." : "비밀번호 변경 🥊"}
                </button>
              </div>
            )}
          </div>

          {/* Birth date edit — 다이어트 트랙 자동 판정에 사용됨 */}
          <div className="rounded-2xl border border-border bg-card shadow-elev-1">
            <button onClick={() => { setShowBirthEdit(!showBirthEdit); setBirthInput(profile?.birth_date ?? ""); setBirthError(""); }} className="flex w-full items-center justify-between px-4 py-4 active:bg-secondary/50">
              <div className="flex items-center gap-3">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <div className="flex flex-col items-start">
                  <span className="text-body text-foreground">생년월일 수정</span>
                  <span className="text-label text-muted-foreground">
                    {profile?.birth_date ? profile.birth_date : "등록되지 않음"}
                  </span>
                </div>
              </div>
              <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${showBirthEdit ? "rotate-90" : ""}`} />
            </button>
            {showBirthEdit && (
              <div className="space-y-3 border-t border-border px-4 py-4">
                <input
                  type="date"
                  value={birthInput}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setBirthInput(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-body text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                />
                <p className="text-label leading-relaxed text-muted-foreground">
                  153 다이어트 트랙 자동 판정(성인·청소년), 프로그램 맞춤 카피에 사용됩니다. 비워두면 '등록되지 않음' 처리됩니다.
                </p>
                {birthError && <p className="text-label text-destructive">{birthError}</p>}
                <button
                  onClick={handleBirthSave}
                  disabled={birthLoading}
                  className="w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground shadow-glow-soft hover:shadow-glow-primary transition-all active:scale-[0.98] disabled:opacity-50"
                >
                  {birthLoading ? "처리 중..." : "생년월일 저장"}
                </button>
              </div>
            )}
          </div>

          {/* Actions — 회원관리/가이드/153다이어트/설정/로그아웃 은 /settings 로 이관됨.
              보상(/rewards) + 튜토리얼 다시 시작 유지.
              수강권: 하단 탭에서 빠지면서 (2026-10-10 탭 4개) 내정보가 공식 진입점 — 맨 위 줄. */}
          <div className="rounded-2xl border border-border bg-card shadow-elev-1">
            {!kids.on && (
            <button onClick={() => navigate("/membership")} className="flex w-full items-center justify-between border-b border-border px-4 py-4 active:bg-secondary/50">
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground">🎟️</span>
                <span className="text-body text-foreground">수강권</span>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
            )}
            {/* 응원함 — 누가 어떤 응원을 보냈는지 · 고마워요 153 (2026-10-16) · 내가 보낸 응원 칸 (2026-10-28 회원 제안) */}
            <button onClick={() => setShowCheers(true)} className="flex w-full items-center justify-between border-b border-border px-4 py-4 active:bg-secondary/50">
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground">📣</span>
                <span className="text-body text-foreground">받은 · 보낸 응원</span>
              </div>
              <span className="flex items-center gap-1.5">
                <span className="number-font text-label font-bold text-muted-foreground">{receivedCheers?.total ?? 0}개</span>
                {(receivedCheers?.unthanked ?? 0) > 0 && (
                  <span className="number-font min-w-[18px] rounded-full bg-destructive px-1 text-center text-micro font-black leading-[18px] text-white">
                    {receivedCheers!.unthanked}
                  </span>
                )}
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </span>
            </button>
            {/* 153 커뮤니티 '오늘도 한 판' — 출석하면 피드에 내 이름이 올라가는 것 (기본 켬, 2026-10-15) */}
            <label className="flex w-full items-center justify-between border-b border-border px-4 py-4">
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground">🥊</span>
                <span className="min-w-0">
                  <span className="block text-body text-foreground">출석하면 커뮤니티에 알리기</span>
                  <span className="block text-label text-muted-foreground">'오늘도 한 판'과 '지금 운동 중'에 내 이름이 올라가요</span>
                </span>
              </div>
              <Switch
                checked={autoPost}
                disabled={autoPostSaving}
                onCheckedChange={async (on) => {
                  setAutoPostSaving(true);
                  try {
                    await setCommunityAutoPost(on);
                    setAutoPost(on);
                    await refreshProfile();
                  } catch (e) {
                    toast.error((e as Error).message);
                  } finally {
                    setAutoPostSaving(false);
                  }
                }}
                aria-label="출석하면 커뮤니티에 알리기"
              />
            </label>
            {/* 응원 알림 받기 — 끄면 알림함·휴대폰으로 안 오고 받은 응원함에만 쌓인다 (2026-10-16).
                2026-10-27 커뮤니티 1단계: 같은 스위치로 153 · 댓글 알림도 켜고 끈다 (profiles.cheer_notify) */}
            <label className="flex w-full items-center justify-between border-b border-border px-4 py-4">
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground">🔔</span>
                <span className="min-w-0">
                  <span className="block text-body text-foreground">응원 · 153 · 댓글 알림 받기</span>
                  <span className="block text-label text-muted-foreground">휴대폰은 하루 3번까지 · 밤과 주말은 쉬어요</span>
                </span>
              </div>
              <Switch
                checked={cheerNotify}
                disabled={cheerNotifySaving}
                onCheckedChange={async (on) => {
                  setCheerNotifySaving(true);
                  try {
                    await setCheerNotify(on);
                    setCheerNotifyOn(on);
                    await refreshProfile();
                  } catch (e) {
                    toast.error((e as Error).message);
                  } finally {
                    setCheerNotifySaving(false);
                  }
                }}
                aria-label="응원 · 153 · 댓글 알림 받기"
              />
            </label>
            {!kids.on && (
            <button onClick={() => navigate("/survey")} className="flex w-full items-center justify-between border-b border-border px-4 py-4 active:bg-secondary/50">
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground">⭐</span>
                <span className="text-body text-foreground">설문·고객의 소리</span>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
            )}
            <button onClick={() => navigate("/feedback")} className="flex w-full items-center justify-between border-b border-border px-4 py-4 active:bg-secondary/50">
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground">📮</span>
                <span className="text-body text-foreground">오류 신고</span>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
            <button onClick={() => navigate("/rewards")} className="flex w-full items-center justify-between border-b border-border px-4 py-4 active:bg-secondary/50">
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground">🎁</span>
                <span className="text-body text-foreground">보상</span>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
            {/* 레벨업 안내(새 튜토리얼 5장) 다시 보기 — 2026-11-27 옛 '튜토리얼 다시 시작'(오삼 5단계) 자리 */}
            <button
              type="button"
              onClick={() => openLevelGuide("mypage")}
              className="flex w-full items-center justify-between px-4 py-4 active:bg-secondary/50"
            >
              <div className="flex items-center gap-3">
                <span className="text-muted-foreground">🥊</span>
                <span className="text-body text-foreground">레벨업 안내 다시 보기</span>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
          </div>
        </section>
      </div>
      <ReceivedCheersSheet open={showCheers} onClose={() => setShowCheers(false)} />
      <NicknameEditSheet open={nickEditOpen} onClose={() => setNickEditOpen(false)} />
    </div>
  );
};

const SectionHeader =({ children }: { children: React.ReactNode }) => (
  <h2 className="px-1 text-heading text-foreground">{children}</h2>
);

const InfoRow = ({ icon, label, value, last = false }: { icon: React.ReactNode; label: string; value: string; last?: boolean }) => (
  <div className={`flex items-center justify-between px-4 py-3.5 ${!last ? "border-b border-border" : ""}`}>
    <div className="flex items-center gap-2.5">
      <span className="text-muted-foreground">{icon}</span>
      <span className="text-body text-muted-foreground">{label}</span>
    </div>
    <span className="text-body font-medium text-foreground">{value}</span>
  </div>
);


function getXpToNext(level: number, rank: string): number {
  const rankIdx = ["white", "blue", "red", "black"].indexOf(rank);
  return ((rankIdx * 10 + level) + 1) * 50;
}

export default MyPage;

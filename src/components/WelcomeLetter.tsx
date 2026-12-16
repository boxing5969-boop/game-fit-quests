/**
 * 마이복서153 — 감동편지 (Welcome / Promotion Letter).
 *
 * 말해보카의 "Welcome Letter" 처럼, 앱 경험 중간에 한 통의 손편지가 도착한다.
 * 레벨업 안내(새 튜토리얼 · components/levelGuide — 2026-11-27 옛 오삼 환영 모달 자리)와는 별개로,
 * "마음을 건드리는 편지" 하나를 정해진 순간에 단 1회 보여준다.
 *
 * 편지 종류 (총 5통):
 *   · welcome — 회원에게: 시작(화이트 리그)에 도착하는 환영 편지
 *   · coach   — 코치님에게: 지도진(is_staff)·코치·관장 계정이 처음 들어오면 도착하는 편지 (2026-09-23)
 *   · blue/red/black — 회원 리그 승급 시 도착하는 축하 편지
 *   · attendance — 출석 50회마다 도착하는 축하 편지 (2026-10-21 회원님들 요청 · lib/attendanceMilestone)
 *     '안 본 축하'는 서버가 안다(get_my_attendance_stats.unseen) — 닫으면 서버에 본 것으로 표시해 어느 기기에서도 한 번만.
 *     순서: 승급 편지 → 출석 축하 편지 → 이른 축하 · 첫 4주 편지 → 웰컴 편지 (한 접속에 한 통)
 *   · motivation — 동기부여 1단계(2026-11-12 대표님 「추천대로」 · 선릉역점만): 5 · 10 · 20 · 30번째 출석 축하(보상 없이)
 *     · 첫 4주 8번 달성(마일리지). '안 본 축하'는 서버 get_my_motivation.unseen — 닫으면 mark_my_motivation_seen (lib/motivation153)
 *   · growth — 「오늘의 1분 성장」 누적 도장(2026-11-17 대표님 「다음진행」 · 선릉역점부터): 읽은 날 10 · 30 · 100 · 365번째
 *     (보상 없이 편지만 · 연속이 아니라 누적). '안 본 도장'은 서버 get_my_growth.unseen — 닫으면 mark_my_growth_seen (lib/growthStage2).
 *     순서는 이른 축하 · 첫 4주 편지 다음, 웰컴 편지 앞.
 *   웰컴·코치 편지 문구는 설정 화면(관리자)에서 고친다 — src/lib/welcomeLetters.ts (app_settings.welcome_letters).
 *   전체관리자·관리자 계정은 자동 편지를 받지 않는다(예전엔 회원 편지가 닉네임 그대로 "…개발자님께" 로 떴다).
 *
 * 노출 규칙 (본 기록은 localStorage — 계정별 키):
 *   · 웰컴 · 코치 편지 = 첫 로그인 편지: 앱에 들어올 때마다 한 번씩, 처음 3번 접속까지 (lib/letterSchedule).
 *     (2026-10-21 대표님: "로그인 때는 앱 확인 차원에서 거의 대부분 건너뛰기를 해서 — 로그인 3회까지는 보이게")
 *     같은 접속(세션) 안에서는 다시 안 뜬다. 예전에 한 번 본 계정은 1번 본 것으로 이어서 센다.
 *   · 웰컴: 앱에 처음 들어온 회원 — 온보딩을 마치고, 소셜 가입이면 기존 회원 연동(전화번호)까지 끝난 뒤.
 *           (2026-09-28 대표님 제보 "기존 회원이 연동해 처음 들어와도 감동 편지가 안 뜬다" —
 *            예전엔 튜토리얼까지 마쳐야 와서 연동·일괄등록 회원은 사실상 아무도 못 받았다.)
 *           오삼 환영 모달과 같이 뜨면 편지가 위에 뜨고, 닫으면 오삼 안내가 이어진다.
 *   · 코치: 온보딩·튜토리얼과 무관하게 처음 3번 접속까지.
 *   · 승급: 처음 마운트 시 현재 리그를 "기준선"으로 silent 저장 →
 *           이후 다음 앱 진입에서 리그가 올라가 있으면 그 리그 편지 1회.
 *           (기존 회원이 현재 리그 편지로 도배되지 않도록 기준선 초기화)
 *   · 마운트 시 1회만 결정 — 세션 중 승급은 LevelUpModal 이 담당,
 *     편지는 다음 진입에서 도착 (두 모달 동시 노출 방지).
 *   · 셋업 라우트(/, /onboarding 등)와 QR 출석 화면에서는 노출 안 함.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Mail, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useAuth } from "@/contexts/AuthContext";
import { getGuideGate, guideHoldsLetters, subscribeGuideGate } from "@/lib/levelGuide";
import { isStaffProfile } from "@/lib/staffDisplay";
import { toGlobalLevel } from "@/lib/rankLabels";
import {
  WELCOME_LETTERS_KEY, buildLetter, fetchWelcomeLetters, resolveLetter,
  type LetterAudience, type LetterContent,
} from "@/lib/welcomeLetters";
import { firstLetterDue, firstLetterShownCount, parseShownCount } from "@/lib/letterSchedule";
import { attendanceLetter, type AttendanceUnseen } from "@/lib/attendanceMilestone";
import { useAttendanceStats, useMarkAttendanceMilestonesSeen } from "@/hooks/useAttendanceStats";
import { motivationLetter, type Motivation } from "@/lib/motivation153";
import { useMarkMotivationSeen, useMotivation } from "@/hooks/useMotivation";
import { GROWTH_STAMPS, growthLetter } from "@/lib/growthStage2";
import { useMarkGrowthSeen, useMyGrowth } from "@/services/growthStage2Service";

const RANK_ORDER = ["white", "blue", "red", "black"] as const;
type RankKey = (typeof RANK_ORDER)[number];
type RankLetterKey = "blue" | "red" | "black";
type LetterKey = "welcome" | "coach" | "attendance" | "motivation" | "growth" | RankLetterKey;

// 기기 단위 옛 키(2026-09-23 이전) — 이미 본 회원에게 다시 띄우지 않으려고 읽기만 한다
const LEGACY_WELCOME_KEY = "153_letter_welcome_v1";
const LEGACY_RANK_BASELINE_KEY = "153_letter_rank_baseline_v1";
// 계정 단위 키 — 한 기기를 여러 계정이 써도(짐 태블릿·가족 폰) 각자 한 번씩 받는다
const welcomeKey = (uid: string) => `153_letter_welcome_v2:${uid}`;
const coachKey = (uid: string) => `153_letter_coach_v1:${uid}`;
const rankBaselineKey = (uid: string) => `153_letter_rank_baseline_v2:${uid}`;
// 첫 로그인 편지를 보여 준 횟수 (접속 3번까지) · 이번 접속에 이미 보여 줬는지 (2026-10-21)
const welcomeCountKey = (uid: string) => `153_letter_welcome_count_v1:${uid}`;
const coachCountKey = (uid: string) => `153_letter_coach_count_v1:${uid}`;
const letterSessionKey = (uid: string) => `153_letter_session_v1:${uid}`;

// QR 출석 화면은 출석이 먼저 — 편지는 홈으로 넘어간 뒤에 뜬다
const SETUP_ROUTES = ["/", "/onboarding", "/select-branch", "/waiting-approval", "/qr-checkin"];
function isSetupPath(pathname: string): boolean {
  if (SETUP_ROUTES.includes(pathname)) return true;
  if (pathname.startsWith("/live-board")) return true;
  return false;
}

interface Letter {
  eyebrow: string;
  title: (n: string) => string;
  body: (n: string) => string;
  sign: string;
  cta: string;
}

// 웰컴(회원)·코치 편지 문구는 src/lib/welcomeLetters.ts (관리자가 설정 화면에서 고칠 수 있다). 여기는 승급 편지만.
const RANK_LETTERS: Record<RankLetterKey, Letter> = {
  blue: {
    eyebrow: "Promotion Letter",
    title: (n) => `블루 리그에 오른\n${n}님께`,
    body: (n) => `화이트에서 블루로.
${n}님은 한 단계를 스스로 넘었습니다.

이건 운이 아니에요.
빠지고 싶던 날에도 글러브를 다시 낀,
${n}님의 꾸준함이 만든 결과입니다.

블루 리그는 '기본을 갖춘 사람'의 자리예요.
이제부터는 힘이 아니라 정확함,
속도가 아니라 호흡을 배우게 됩니다.

조금 더 어려워질 거예요.
그런데 그 어려움이
${n}님을 더 멋진 복서로 만들어 줍니다.

증명은 이미 끝났어요.
${n}님은, 해내는 사람입니다.

다음 라운드에서 또 뵐게요.`,
    sign: "— 153 일동",
    cta: "블루 리그, 계속 가기 →",
  },
  red: {
    eyebrow: "Promotion Letter",
    title: (n) => `레드 리그에 닿은\n${n}님께`,
    body: (n) => `화이트, 블루를 지나 레드.
여기까지 온 사람은 많지 않아요.

${n}님은 이제 '잘하는 사람'을 넘어
'단단한 사람'이 되어가고 있어요.

레드 리그에서는
기술보다 멘탈이 먼저 시험받습니다.
지친 순간에 한 번 더,
무너질 것 같은 순간에 한 발 더.

그 한 번, 한 발이
${n}님을 여기까지 데려왔어요.

자부심을 가져도 됩니다.
다만 그 자부심을 오만이 아니라
다음 라운드의 연료로 쓰세요.

블랙이, 멀지 않았어요.`,
    sign: "— 153 일동",
    cta: "레드 리그, 끝까지 →",
  },
  black: {
    eyebrow: "Promotion Letter",
    title: (n) => `블랙 리그에 선\n${n}님께`,
    body: (n) => `블랙 리그.
${n}님이 처음 글러브를 꼈던 날을
기억하시나요?

그때의 떨림, 어색했던 스텝,
숨이 차서 멈추고 싶던 순간들.

그 모든 걸 지나
${n}님은 지금 여기에 서 있습니다.

블랙은 끝이 아니라
'증명을 마친 사람'의 새 출발점이에요.
이제 ${n}님의 복싱은
누군가에게 길이 되어줄 수 있습니다.

먼 길을 와줘서 고맙습니다.
153은 ${n}님의 모든 라운드를
곁에서 지켜봐 왔어요.

당신은, 진짜 복서입니다.`,
    sign: "— 153 일동",
    cta: "여기까지 온 나에게 박수 🥊",
  },
};

function lsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function lsSet(key: string, val: string) {
  try {
    window.localStorage.setItem(key, val);
  } catch {
    /* ignore */
  }
}
function ssGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function ssSet(key: string, val: string) {
  try {
    window.sessionStorage.setItem(key, val);
  } catch {
    /* ignore */
  }
}

/** 첫 로그인 편지 상태 — 보여 준 횟수 · 옛 '봤음' 표시 · 이번 접속에 보여 줬는지 */
function firstLetterState(uid: string, kind: "welcome" | "coach") {
  const legacySeen =
    kind === "welcome" ? !!lsGet(welcomeKey(uid)) || !!lsGet(LEGACY_WELCOME_KEY) : !!lsGet(coachKey(uid));
  return {
    storedCount: parseShownCount(lsGet(kind === "welcome" ? welcomeCountKey(uid) : coachCountKey(uid))),
    legacySeen,
    shownThisSession: ssGet(letterSessionKey(uid)) === "1",
  };
}

type LetterProfile = {
  nickname?: string | null;
  name?: string | null;
  staff_title?: string | null;
  phone_number?: string | null;
  onboarding_done?: boolean | null;
};

// 온보딩 완료 기기 표시 — useOnboardingState 와 같은 키(프로필 값이 늦게 오거나 저장이 실패해도 온보딩은 끝난 것)
const ONBOARDING_LS_KEY = "153_onboarding_done";
const RANK_KO: Record<RankKey, string> = { white: "화이트", blue: "블루", red: "레드", black: "블랙" };

/** 편지 화면 — 앱이 자동으로 띄우는 편지와 설정 화면(관리자) 미리보기가 같이 쓴다 */
export const LetterModal = ({ open, letter, onClose }: { open: boolean; letter: LetterContent | null; onClose: () => void }) => {
  if (typeof document === "undefined" || !letter) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="fixed inset-0 z-[114] bg-black/80 backdrop-blur-md"
            onClick={onClose}
          />

          {/* 편지 */}
          <motion.div
            initial={{ scale: 0.92, opacity: 0, y: 24 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ type: "spring", damping: 24, stiffness: 220 }}
            className="fixed inset-0 z-[115] flex items-center justify-center px-4 py-8"
            onClick={onClose}
          >
            <div
              className="relative max-h-[86vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-amber-400/35 bg-gradient-to-b from-[#0d1530] via-[#0a1024] to-[#080d1e] p-7 text-amber-50 shadow-[0_24px_70px_rgba(0,0,0,0.65),0_0_40px_rgba(246,196,83,0.12)]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* 닫기 */}
              <button
                onClick={onClose}
                className="absolute right-3 top-3 rounded-full bg-white/5 p-1.5 text-amber-200/60 transition hover:bg-white/10 hover:text-amber-200"
                aria-label="닫기"
              >
                <X className="h-4 w-4" />
              </button>

              {/* 헤더 — 편지 봉투 */}
              <div className="flex flex-col items-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-500/10 shadow-[0_0_24px_rgba(246,196,83,0.25)]">
                  <Mail className="h-5 w-5 text-amber-300" />
                </div>
                <p className="mt-3 text-label font-bold text-amber-300">
                  {letter.eyebrow}
                </p>
              </div>

              {/* 제목 */}
              <h2 className="mt-4 whitespace-pre-line text-center text-title font-black leading-[1.3] text-amber-50">
                {letter.title}
              </h2>

              {/* 본문 */}
              <p className="mt-5 whitespace-pre-line text-center text-label leading-[1.85] text-amber-100/80">
                {letter.body}
              </p>

              {/* 서명 */}
              <p className="mt-6 text-right text-label font-bold tracking-wide text-amber-300/90">
                {letter.sign}
              </p>

              {/* 구분선 */}
              <div className="my-5 h-px w-full bg-gradient-to-r from-transparent via-amber-400/25 to-transparent" />

              {/* CTA */}
              <button
                onClick={onClose}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-400 px-5 py-3.5 text-label font-black tracking-wide text-amber-950 transition hover:from-amber-400 hover:to-amber-300 active:scale-[0.98]"
              >
                {letter.cta}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
};

const WelcomeLetter = () => {
  const location = useLocation();
  const { user, profile, progress, role, realRole } = useAuth();

  const [activeKey, setActiveKey] = useState<LetterKey | null>(null);
  const [open, setOpen] = useState(false);
  const decidedRef = useRef(false);
  // 출석 축하 편지 — 보여 줄 때의 '안 본 축하'를 붙잡아 둔다(닫으면 서버가 비워도 닫히는 동안 문구가 그대로)
  const [attUnseen, setAttUnseen] = useState<AttendanceUnseen | null>(null);
  // 이른 축하 · 첫 4주 편지 — 보여 줄 때의 값을 붙잡아 둔다(같은 이유)
  const [motSnap, setMotSnap] = useState<Motivation | null>(null);
  // 1분 성장 누적 도장 편지 — 보여 줄 때의 도장(읽은 날 n번째)을 붙잡아 둔다
  const [growSnap, setGrowSnap] = useState<{ n: number; stamps: readonly number[] } | null>(null);

  // 받는 사람 — 관리자 계정은 자동 편지 없음, 지도진·코치·관장은 코치 편지, 나머지는 회원 편지
  // '회원으로 보기' 중이어도 진짜 관리자 계정이면 자동 편지는 없다 (role 은 member 로 보인다 · 2026-10-21)
  const isAdminRole = realRole === "super_admin" || realRole === "admin" || role === "super_admin" || role === "admin";
  const isCoach = !isAdminRole && (isStaffProfile(profile) || role === "coach" || role === "branch_manager");

  // 출석 축하(50회마다) — 회원만. 셋업 · QR 출석 화면에선 읽지 않는다(출석 뒤 홈에서 새로 읽게)
  const attEnabled = !!user && !!profile && !isAdminRole && !isCoach && !isSetupPath(location.pathname);
  const attQ = useAttendanceStats(attEnabled);
  const attSettled = !attEnabled || attQ.isFetched || attQ.isError;
  const attPending = attQ.data?.unseen ?? null;
  const markAttendanceSeen = useMarkAttendanceMilestonesSeen();
  // 이른 축하 · 첫 4주 달성 — 켠 지점 회원만 서버가 값을 준다(그 밖은 {on:false} → 편지 없음)
  const motQ = useMotivation(attEnabled);
  const motSettled = !attEnabled || motQ.isFetched || motQ.isError;
  const motPending = motQ.data?.on && motQ.data.unseen ? motQ.data : null;
  const markMotivationSeen = useMarkMotivationSeen();
  // 1분 성장 누적 도장 — 켠 지점 회원만 서버가 값을 준다(그 밖 · 함수가 없는 서버는 꺼진 값 → 편지 없음)
  const growQ = useMyGrowth(attEnabled);
  const growSettled = !attEnabled || growQ.isFetched || growQ.isError;
  const growPending = growQ.data?.on ? growQ.data.unseen : null;
  const growStamps = growQ.data?.stamps;
  const markGrowthSeen = useMarkGrowthSeen();

  // 레벨업 안내(새 튜토리얼 · 2026-11-27)와 순서 — 안내를 확인 중 · 띄울 차례 · 띄우는 중 · 이번 접속에 띄웠으면 편지는 기다린다
  const guideHold = guideHoldsLetters(useSyncExternalStore(subscribeGuideGate, getGuideGate, getGuideGate));

  // 관리자가 설정 화면에서 고친 문구 — 웰컴·코치 편지를 띄울 때만 읽는다(없으면 기본 문구)
  const needsTemplate = activeKey === "welcome" || activeKey === "coach";
  const lettersQ = useQuery({
    queryKey: WELCOME_LETTERS_KEY,
    queryFn: fetchWelcomeLetters,
    enabled: needsTemplate,
    staleTime: 5 * 60_000,
  });

  // 어떤 편지를 보여줄지 한 번만 결정 (세션 중 승급은 LevelUpModal 담당).
  // 값이 막 바뀌는 중일 수 있다 — 기존 회원 연동 직후엔 프로필 → 리그 순서로 다시 읽는다. 그래서 마지막 변화 뒤
  // 1.2초 기다렸다 판단하고, 그 사이 값이 또 바뀌면 타이머를 새로 건다. 예전 리그로 기준선을 잡으면 다음 접속에
  // 엉뚱한 승급 편지가 온다(2026-09-28).
  useEffect(() => {
    if (decidedRef.current) return;
    if (!user || !profile) return;
    if (isSetupPath(location.pathname)) return;
    const uid = user.id;

    const decide = () => {
      if (decidedRef.current) return;

      // 관리자 계정 — 자동 편지 없음 (편지는 설정 화면 미리보기로 확인)
      if (isAdminRole) {
        decidedRef.current = true;
        return;
      }

      // 코치님 — 처음 3번 접속까지 코치 편지. 온보딩·튜토리얼과 무관하고 승급 편지도 없다.
      if (isCoach) {
        decidedRef.current = true;
        if (firstLetterDue(firstLetterState(uid, "coach"))) setActiveKey("coach");
        return;
      }

      // 레벨업 안내가 먼저 (2026-11-27 — 옛 7일 캠프 보류 자리). 안내를 띄운 접속에는 편지를 다음 접속으로 미룬다 —
      // 창이 연달아 뜨지 않게. 결정을 잠그지 않고 돌아간다(안내 상태가 바뀌면 다시 판단 · 다음 접속에 도착).
      if (guideHold) return;

      const p = profile as unknown as LetterProfile;
      // 아래 경우엔 결정을 미룬다(잠그지 않는다) — 조건이 갖춰지면 같은 세션 안에서도 다시 판단한다.
      //   · 리그 정보가 아직 안 옴: 기본값(화이트)으로 기준선을 잘못 잡으면 다음 접속에 엉뚱한 승급 편지가 온다
      //   · 온보딩 전: 온보딩을 마치고 홈에 오면 그때 판단(예전엔 여기서 결정이 잠겨 첫 접속에 편지가 안 왔다)
      //   · 소셜 가입 회원이 기존 회원 연동(전화번호) 전: 연동이 끝나야 이름·리그가 기존 회원 것으로 바뀐다
      if (!progress) return;
      const onboarded = !!p.onboarding_done || lsGet(ONBOARDING_LS_KEY) === "true";
      if (!onboarded) return;
      if (role === "member" && !(p.phone_number ?? "").trim()) return;

      // 출석 기록을 읽는 중 — 다 읽으면 다시 판단 (축하 편지가 웰컴 편지보다 먼저라서)
      if (!attSettled || !motSettled || !growSettled) return;

      const rank = ((progress as unknown as { current_rank?: string } | null)?.current_rank ??
        "white") as RankKey;
      const rankIdx = Math.max(0, RANK_ORDER.indexOf(rank));

      decidedRef.current = true;

      // 1) 승급 편지 — 기준선과 비교 (계정별 기준선. 옛 기기 단위 기준선이 있으면 이어받는다)
      const ownBaseline = lsGet(rankBaselineKey(uid));
      const baseline = ownBaseline ?? lsGet(LEGACY_RANK_BASELINE_KEY);
      if (baseline === null) {
        // 최초: 현재 리그를 기준선으로 silent 저장 (도배 방지)
        lsSet(rankBaselineKey(uid), rank);
      } else {
        if (ownBaseline === null) lsSet(rankBaselineKey(uid), baseline);
        const baseIdx = Math.max(0, RANK_ORDER.indexOf(baseline as RankKey));
        if (rankIdx > baseIdx && rankIdx >= 1) {
          setActiveKey(RANK_ORDER[rankIdx] as LetterKey);
          return; // 승급 편지가 웰컴보다 우선
        }
      }

      // 2) 출석 축하 편지 — 50회마다 (안 본 것이 있으면). 여러 개면 가장 높은 횟수 한 통 · 선물은 모두 더해서
      if (attPending) {
        setAttUnseen(attPending);
        setActiveKey("attendance");
        return;
      }

      // 2-1) 이른 축하(5 · 10 · 20 · 30번째) · 첫 4주 8번 달성 편지 — 첫 4주 달성이 먼저 (2026-11-12)
      if (motPending) {
        setMotSnap(motPending);
        setActiveKey("motivation");
        return;
      }

      // 2-2) 1분 성장 누적 도장 편지 — 읽은 날 10 · 30 · 100 · 365번째 (2026-11-17)
      if (growPending) {
        setGrowSnap({ n: growPending, stamps: growStamps ?? GROWTH_STAMPS });
        setActiveKey("growth");
        return;
      }

      // 3) 웰컴 편지 — 처음 3번 접속까지 (2026-10-21 대표님: 첫 로그인엔 대부분 건너뛴다).
      //    튜토리얼 조건은 뺐다(2026-09-28) — 기존 회원은 튜토리얼을 거의 안 해서 편지가 영영 안 왔다.
      if (firstLetterDue(firstLetterState(uid, "welcome"))) {
        setActiveKey("welcome");
      }
    };
    const t = window.setTimeout(decide, 1200);
    return () => window.clearTimeout(t);
  }, [user, profile, progress, role, isAdminRole, isCoach, location.pathname, attSettled, attPending, motSettled, motPending, growSettled, growPending, growStamps, guideHold]);

  // 결정되면 살짝 지연 후 등장 (스플래시/다른 모달 정리 후). 문구를 읽는 중이면 기다린다(기본 문구 깜빡임 방지).
  const templateLoading = needsTemplate && lettersQ.isLoading;
  useEffect(() => {
    if (!activeKey || templateLoading) return;
    let t = 0;
    const tryOpen = () => {
      // 만료 3일 전 안내 창(문서 91)이 떠 있으면 닫힐 때까지 기다린다 — 두 창이 겹쳐 쌓이지 않게 (2026-12-16 검수)
      if (document.getElementById("renew-notice-heading")) {
        t = window.setTimeout(tryOpen, 1500);
        return;
      }
      setOpen(true);
      // 첫 로그인 편지는 '보여 준 횟수'로 센다 — 닫는 방법과 상관없이 보여 주는 순간 1 늘리고, 이번 접속엔 다시 안 띄운다
      const uid = user?.id;
      if (uid && (activeKey === "welcome" || activeKey === "coach")) {
        const kind = activeKey;
        const shown = firstLetterShownCount(firstLetterState(uid, kind));
        lsSet(kind === "welcome" ? welcomeCountKey(uid) : coachCountKey(uid), String(shown + 1));
        ssSet(letterSessionKey(uid), "1");
      }
    };
    t = window.setTimeout(tryOpen, 1000);
    return () => window.clearTimeout(t);
  }, [activeKey, templateLoading, user?.id]);

  const handleClose = () => {
    const uid = user?.id;
    if (uid) {
      if (activeKey === "welcome") lsSet(welcomeKey(uid), "1");
      else if (activeKey === "coach") lsSet(coachKey(uid), "1");
      else if (activeKey === "attendance") void markAttendanceSeen();
      else if (activeKey === "motivation") void markMotivationSeen();
      else if (activeKey === "growth") void markGrowthSeen();
      // 승급 편지 닫으면 기준선을 현재 리그로 올림
      else if (activeKey) lsSet(rankBaselineKey(uid), activeKey);
    }
    setOpen(false);
  };

  if (!activeKey) return null;

  const p = profile as unknown as LetterProfile;
  const memberName = (p?.nickname || p?.name || "복서").toString().trim() || "복서";
  // {리그레벨} — 기존 회원은 화이트 L1 이 아닐 수 있다(예: "블루 리그, 레벨 13" — 레벨은 누적 표시)
  const prog = progress as unknown as { current_rank?: string; current_level?: number } | null;
  const rankKo = RANK_KO[(prog?.current_rank ?? "white") as RankKey] ?? RANK_KO.white;
  const leagueLevel = `${rankKo} 리그, 레벨 ${toGlobalLevel(prog?.current_rank ?? "white", Math.max(1, Number(prog?.current_level) || 1))}`;
  // 코치님은 "이름 직함" — 제목이 "…님께" 로 끝나므로 직함에서 '님' 을 뗀다 (홍길동 코치 → 홍길동 코치님께)
  const coachTitle = ((p?.staff_title ?? "").trim() || (role === "branch_manager" ? "관장" : "코치")).replace(/님$/, "");
  const coachBase = ((p?.name ?? "").trim() || (p?.nickname ?? "").trim());
  const coachName = coachBase ? `${coachBase} ${coachTitle}` : coachTitle;

  let letter: LetterContent;
  if (activeKey === "welcome" || activeKey === "coach") {
    const aud: LetterAudience = activeKey === "coach" ? "coach" : "member";
    letter = buildLetter(aud, resolveLetter(lettersQ.data, aud), aud === "coach" ? coachName : memberName, leagueLevel);
  } else if (activeKey === "attendance") {
    if (!attUnseen) return null;
    letter = attendanceLetter(memberName, attUnseen);
  } else if (activeKey === "motivation") {
    const l = motSnap ? motivationLetter(memberName, motSnap) : null;
    if (!l) return null;
    letter = l;
  } else if (activeKey === "growth") {
    if (!growSnap) return null;
    letter = growthLetter(memberName, growSnap.n, growSnap.stamps);
  } else {
    const r = RANK_LETTERS[activeKey];
    letter = { eyebrow: r.eyebrow, title: r.title(memberName), body: r.body(memberName), sign: r.sign, cta: r.cta };
  }

  return <LetterModal open={open} letter={letter} onClose={handleClose} />;
};

export default WelcomeLetter;

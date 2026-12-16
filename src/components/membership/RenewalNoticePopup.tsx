/**
 * 🗓 수강권 끝나기 3일 전 안내 — 홈에 딱 한 번 뜨는 창 (2026-12-15 대표님 「적용」 · 문서 91)
 *   대표님: "최대한 영업 느낌이 나지 않고 회원님들 감정이 부담을 느끼면 안 돼"
 *   · 대상: 선릉역점 회원(지도진 · 관리자 제외) · 이번 수강권이 3일 안에 끝남 · 다음 수강권이 아직 없음
 *     (결제하면 membership_end 가 늘어나 대상에서 빠진다)
 *   · 딱 1번: 그 사이 운동한 날 앱을 열면 그때, 운동이 없으면 만료일에. 뜨는 순간 본 것으로 — 닫으면 다시 안 띄운다
 *     (전자상거래법 반복 간섭 · 애플도 평점 창은 1년 3번까지)
 *   · 앱을 열었을 때만 — 푸시 · 문자 없음(광고 수신 동의와 상관없이 같은 창)
 *   · 다른 창(환영 편지 · 레벨업 · 오늘 도전)이 떠 있으면 닫힌 뒤에 — 창이 두 겹으로 쌓이지 않게
 *   · 숫자는 잘한 것만: 운동 시간 5시간 이상일 때만 숫자 · 마일리지는 결제 화면과 같은 계산
 *   · 닫기와 「수강권 탭 보기」는 같은 크기 (닫기를 흐리게 숨기지 않는다)
 *   문구 = 캔버스 시안(마이복서153 수강권 만료 3일 전 안내 팝업) 그대로 — 고치면 시안 · 문서 91 도 같이.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { CalendarHeart, Coins, Smartphone } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useAttendanceStats } from "@/hooks/useAttendanceStats";
import { useKidsMode } from "@/hooks/useKidsMode";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { useMyMileage } from "@/hooks/useMileage";
import { useMyWorkoutToday } from "@/hooks/useWorkoutTime";
import { useRenewalMinPrice } from "@/hooks/useRenewalMinPrice";
import { kstToday } from "@/lib/attendanceCheer";
import { MILEAGE_UNIT } from "@/lib/mileagePay";
import { isManagerRole } from "@/lib/rankLabels";
import { isStaffProfile } from "@/lib/staffDisplay";
import {
  RENEWAL_NOTICE_BRANCH,
  RENEWAL_POPUP_TIMING,
  renewalHours,
  renewalMileageUse,
  renewalNoticeDdays,
  renewalNoticeKey,
  renewalPopupMileageLine,
  renewalTitleTail,
  shouldShowRenewalNotice,
} from "@/lib/renewalNotice";

// 저장이 막힌 기기(사파리 개인 정보 보호 등)에서도 이번 실행 동안은 다시 안 뜨게 — 메모리에도 적는다 (2026-12-16 검수)
const seenThisRun = new Set<string>();
const seen = (key: string): boolean => {
  if (seenThisRun.has(key)) return true;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};
const markSeen = (key: string) => {
  seenThisRun.add(key);
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    /* 저장이 막혀도 이번 실행에서는 다시 안 뜬다 */
  }
};
/** 뜨자마자 바깥을 잘못 건드려 닫히지 않게 — 열린 뒤 이 시간 동안은 바깥 탭을 무시 */
const OUTSIDE_TAP_GUARD_MS = 500;

const otherOverlayOpen = (): boolean => {
  if (document.querySelector('[aria-modal="true"], [role="dialog"], [role="alertdialog"]')) return true;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(".fixed.inset-0"))) {
    const z = Number.parseInt(window.getComputedStyle(el).zIndex, 10);
    if (!Number.isFinite(z) || z < 50) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return true;
  }
  return false;
};

const RenewalNoticePopup = () => {
  const navigate = useNavigate();
  const { user, role, profile } = useAuth();
  // 키즈 화면에서는 띄우지 않는다 — 수강권 · 결제는 보호자 계정 몫(문서 89 · KIDS_HIDDEN_MENU 에 /membership) (2026-12-16 검수)
  const kidsOn = useKidsMode().on;
  const branch = (profile?.branch_name as string | null | undefined) ?? null;
  const memEnd = (profile as { membership_end?: string | null } | null)?.membership_end ?? null;
  const today = kstToday();
  const ddays =
    !!user?.id && !kidsOn && !isManagerRole(role) && !isStaffProfile(profile) && branch === RENEWAL_NOTICE_BRANCH
      ? renewalNoticeDdays(memEnd, today)
      : null;
  const key = user?.id && memEnd ? renewalNoticeKey(user.id, memEnd) : "";
  const alreadySeen = !key || seen(key);
  const inWindow = ddays !== null && !alreadySeen;

  const workout = useMyWorkoutToday(inWindow && ddays !== 0);
  const attendedToday = !workout.isPlaceholderData && !!workout.data?.checked_in;
  const due = shouldShowRenewalNotice({ ddays, attendedToday, seen: alreadySeen });

  const mileage = useMyMileage(due);
  const stats = useAttendanceStats(due);
  const minPrice = useRenewalMinPrice(branch, due);
  const ready = due && !mileage.isLoading && !stats.isLoading && !minPrice.isLoading;

  const [open, setOpen] = useState(false);
  const openedAt = useRef(0);

  useEffect(() => {
    if (!ready || !key || seen(key)) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      if (otherOverlayOpen()) {
        // 다른 창(오늘 도전 · 채팅 · 편지)이 오래 떠 있어도 포기하지 않는다 — 처음엔 촘촘히, 그 뒤로는 느리게 (2026-12-16 검수)
        tries += 1;
        timer = setTimeout(tick, tries < RENEWAL_POPUP_TIMING.waitTries ? RENEWAL_POPUP_TIMING.waitMs : RENEWAL_POPUP_TIMING.slowWaitMs);
        return;
      }
      // 뜨는 순간 본 것으로 — 딱 한 번 (앱을 꺼도 다시 안 뜬다)
      markSeen(key);
      openedAt.current = Date.now();
      setOpen(true);
    };
    timer = setTimeout(tick, RENEWAL_POPUP_TIMING.firstCheckMs);
    return () => clearTimeout(timer);
  }, [ready, key]);

  const close = useCallback(() => setOpen(false), []);
  const closeOutside = useCallback(() => {
    if (Date.now() - openedAt.current < OUTSIDE_TAP_GUARD_MS) return;
    setOpen(false);
  }, []);
  const visible = open && ddays !== null && !!memEnd;
  // 열린 채로 날짜가 바뀌어 창이 사라지면 스크롤 잠금도 같이 풀리게 — 보이는 동안만 (2026-12-16 검수)
  useModalDismiss(visible, close);

  if (!visible || ddays === null || !memEnd) return null;

  const name = ((profile?.nickname || profile?.name || "") as string).trim() || "회원";
  const hours = renewalHours(stats.data?.totalMinutes);
  const balance = Math.max(0, Math.floor(mileage.data?.balance ?? 0));
  const hasMileage = !mileage.isError && balance >= MILEAGE_UNIT;
  const use = renewalMileageUse(balance, minPrice.data ?? null);

  return createPortal(
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center bg-black/60 px-5 py-8 backdrop-blur-[2px]"
      onClick={closeOutside}
    >
      {/* 작은 화면 · 글씨 크게에서도 단추가 보이게 — 높이는 화면 안, 안쪽 글만 스크롤 (2026-12-16 검수) */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="renew-notice-heading"
        className="flex max-h-full w-full max-w-sm flex-col overflow-hidden rounded-3xl bg-card shadow-elev-3 animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="px-6 pb-4 pt-7 text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/15 ring-4 ring-primary/10">
            <CalendarHeart className="h-8 w-8 text-primary" strokeWidth={2.2} aria-hidden />
          </span>
          <p className="mt-4 text-label font-bold text-primary">수강권 안내</p>
          <h2 id="renew-notice-heading" className="mt-1 text-heading font-black leading-snug text-foreground">
            {name}님, 이번 수강권이
            <br />
            {renewalTitleTail(ddays, memEnd)}
          </h2>
          <p className="mt-2 text-label leading-relaxed text-muted-foreground">
            {hours ? `그동안 153에서 ${hours}시간,` : "그동안 153에서"}
            <br />
            함께 땀 흘려 주셔서 고마워요.
          </p>
        </div>

        {hasMileage ? (
          <div className="mx-5 rounded-2xl border border-amber-400/40 bg-amber-400/15 px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-label font-bold text-amber-800 dark:text-reward">
              <Coins className="h-4 w-4 shrink-0" aria-hidden />
              모아 두신 153 마일리지
            </p>
            <p className="mt-0.5 text-title font-black tabular-nums text-foreground">{balance.toLocaleString("ko-KR")}점</p>
            <p className="mt-0.5 text-label font-semibold text-foreground">{renewalPopupMileageLine(use)}</p>
            <p className="mt-0.5 text-micro text-muted-foreground">1,000점 단위 · 결제 금액의 10%까지</p>
          </div>
        ) : (
          <div className="mx-5 rounded-2xl bg-secondary px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-label font-bold text-foreground">
              <Smartphone className="h-4 w-4 shrink-0" aria-hidden />
              연장은 앱에서도 바로 돼요
            </p>
            <p className="mt-1 text-label leading-relaxed text-secondary-foreground">
              수강권 탭에서 고르고 그 자리에서 결제할 수 있어요.
            </p>
          </div>
        )}

        <div className="px-6 pt-4 text-center">
          {hasMileage && (
            <p className="text-label leading-relaxed text-secondary-foreground">
              연장은 수강권 탭에서 바로 돼요.
              <br />
              마일리지는 결제 화면에 미리 넣어 둘게요.
            </p>
          )}
          <p className={`text-label leading-relaxed text-muted-foreground${hasMileage ? " mt-2" : ""}`}>
            편하실 때 보셔도 괜찮아요.
            <br />
            데스크에 말씀하셔도 똑같이 도와드려요.
          </p>
          {/* 데스크(브로제이)에서 연장한 날은 앱에 다음 날 새벽에 들어온다 — 방금 연장한 분이 당황하지 않게 (2026-12-16 검수) */}
          <p className="mt-2 text-micro leading-relaxed text-muted-foreground">이미 연장하셨다면 이 안내는 넘겨 주세요.</p>
        </div>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 p-5">
          <button
            type="button"
            onClick={close}
            className="flex h-12 items-center justify-center rounded-2xl bg-secondary text-body font-bold text-secondary-foreground transition-transform active:scale-[0.98]"
          >
            닫기
          </button>
          <button
            type="button"
            onClick={() => {
              close();
              navigate("/membership");
            }}
            className="flex h-12 items-center justify-center rounded-2xl bg-primary text-body font-black text-primary-foreground transition-transform active:scale-[0.98]"
          >
            수강권 탭 보기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default RenewalNoticePopup;

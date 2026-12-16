/**
 * 🗓 수강권 끝나기 3일 전 안내 — 계산만 (화면: components/membership/RenewalNoticePopup · RenewalMileageLine · 문서 91)
 *   2026-12-15 대표님 「적용」: 영업 느낌 없이, 회원님이 부담 느끼지 않게.
 *   · 선릉역점만 · 만료 3일 전 ~ 만료일 · 딱 1번(운동한 날 먼저, 운동이 없으면 만료일) · 닫으면 다시 안 띄운다
 *   · 숫자는 잘한 것만 — 운동 시간 5시간 이상일 때만 숫자
 *   · 마일리지는 결제 화면과 같은 계산(lib/mileagePay — 1,000점 단위 · 결제 금액의 10%까지)
 */
import { MILEAGE_UNIT } from "@/lib/mileagePay";

/** 먼저 여는 지점 */
export const RENEWAL_NOTICE_BRANCH = "153복싱짐 선릉역점";
/** 만료 며칠 전부터 */
export const RENEWAL_NOTICE_BEFORE_DAYS = 3;
/** 운동 시간을 숫자로 말하는 최소 시간(분) — 이보다 적으면 숫자 없이 고마움만 */
export const RENEWAL_NOTICE_MIN_MINUTES = 5 * 60;
/** 창 띄우는 때 — 첫 확인 · 다른 창이 떠 있으면 기다리는 간격 · 횟수(최대 약 1분). 시험에서만 줄인다 */
// 첫 확인은 환영 · 축하 편지가 뜰 틈(스플래시 끝 + 약 2.2초) 뒤에 — 편지가 먼저 뜨면 닫힐 때까지 기다린다.
// 다른 창이 오래 떠 있어도 포기하지 않는다: waitTries 번은 waitMs 간격, 그 뒤로는 slowWaitMs 간격으로 화면을 떠날 때까지 (2026-12-16 검수)
export const RENEWAL_POPUP_TIMING = { firstCheckMs: 5000, waitMs: 1500, waitTries: 40, slowWaitMs: 4000 };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

const dayUtc = (day: string): number =>
  Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** 만료일까지 남은 날(0 = 오늘까지) — 0~3일이 아니면 null */
export function renewalNoticeDdays(membershipEnd: string | null | undefined, today: string): number | null {
  const end = (membershipEnd ?? "").slice(0, 10);
  if (!DAY_RE.test(end) || !DAY_RE.test(today)) return null;
  const d = Math.round((dayUtc(end) - dayUtc(today)) / 86400000);
  return d >= 0 && d <= RENEWAL_NOTICE_BEFORE_DAYS ? d : null;
}

/** 이 창을 띄울 때인가 — 본 적 없고, 만료일이거나 오늘 운동한 날 */
export function shouldShowRenewalNotice(p: { ddays: number | null; attendedToday: boolean; seen: boolean }): boolean {
  if (p.ddays === null || p.seen) return false;
  return p.ddays === 0 || p.attendedToday;
}

/** 한 번 보면 다시 안 띄우는 표시 — 수강권(끝나는 날)마다 따로 */
export const renewalNoticeKey = (userId: string, membershipEnd: string): string =>
  `153renew:notice:${userId}:${membershipEnd.slice(0, 10)}`;

/** '2026-12-18' → '12월 18일(금)' */
export function renewalEndLabel(membershipEnd: string): string {
  const end = membershipEnd.slice(0, 10);
  if (!DAY_RE.test(end)) return "";
  const w = WEEKDAYS[new Date(dayUtc(end)).getUTCDay()];
  return `${Number(end.slice(5, 7))}월 ${Number(end.slice(8, 10))}일(${w})`;
}

/** 제목 둘째 줄 — '12월 18일(금)까지예요' · 만료일엔 '오늘까지예요' */
export const renewalTitleTail = (ddays: number, membershipEnd: string): string =>
  ddays === 0 ? "오늘까지예요" : `${renewalEndLabel(membershipEnd)}까지예요`;

/** 운동 시간 — 5시간 이상이면 '23'(시간, 내림), 아니면 null (숫자 없이 쓴다) */
export function renewalHours(totalMinutes: number | null | undefined): string | null {
  const m = Number(totalMinutes);
  if (!Number.isFinite(m) || m < RENEWAL_NOTICE_MIN_MINUTES) return null;
  return Math.floor(m / 60).toLocaleString("ko-KR");
}

/**
 * 마일리지로 이번 수강권 결제에 쓸 수 있는 금액
 *   · usable = 보유 점수를 1,000 단위로 내린 것
 *   · exact = 가장 싼 수강권의 10% 한도 안이라 어느 수강권이든 그대로 쓰인다 — 아니면 '최대'를 붙인다
 *   · minMembershipPrice 를 모르면 '최대'로 (틀린 금액을 말하지 않게)
 */
export function renewalMileageUse(balance: number, minMembershipPrice: number | null | undefined): { usable: number; exact: boolean } {
  const b = Number.isFinite(balance) && balance > 0 ? Math.floor(balance) : 0;
  const usable = Math.floor(b / MILEAGE_UNIT) * MILEAGE_UNIT;
  const p = Number(minMembershipPrice);
  const cap = Number.isFinite(p) && p > 0 ? Math.floor(p / (MILEAGE_UNIT * 10)) * MILEAGE_UNIT : 0;
  return { usable, exact: cap > 0 && usable <= cap };
}

const won = (n: number) => n.toLocaleString("ko-KR");

/** 팝업 마일리지 칸 셋째 줄 */
export const renewalPopupMileageLine = (u: { usable: number; exact: boolean }): string =>
  u.exact ? `수강권 결제 때 ${won(u.usable)}원으로 쓸 수 있어요` : `수강권 결제 때 최대 ${won(u.usable)}원까지 쓸 수 있어요`;

/** 수강권 탭 노란 줄 둘째 줄 */
export const renewalTabMileageLine = (u: { usable: number; exact: boolean }): string =>
  u.exact ? `결제 화면에 ${won(u.usable)}원 할인이 미리 들어가 있어요` : `결제 화면에 최대 ${won(u.usable)}원 할인이 미리 들어가 있어요`;

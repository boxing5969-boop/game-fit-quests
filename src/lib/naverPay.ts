/**
 * 🟢 네이버 예약으로 결제한 손님 가입 (2026-12-11 대표님 「네이버 통해 결제하면 … 마이복서 153 가입링크를 보내주고
 *    네이버로 결제등록했어요 라는 버튼이 마이복서 153에 있고 얼굴등록부터 신규 가입까지 완료하게 하자」 → 「안내 문구로 가자」 · 문서 87)
 *
 *   · 네이버 예약 확정 안내 문구에 myboxer153.com/naver 링크(안내 칸이 = 를 못 받아 ?naver=1 대신 경로로).
 *     /naver · /?naver=1 · /signup?naver=1 모두 같은 길.
 *   · 손님: 가입(선릉역점 · 결제 단계 없음) → 「네이버 결제 확인」(예약자 이름 · 번호 · 산 수강권 · 결제한 날) → 승인 대기
 *     → 대기 화면에서 출입문 얼굴 사진 → 데스크가 네이버 예약과 맞춰 보고 「맞아요」 → 가입 승인 + 수강권 기간.
 *   · 네이버 예약 정보는 앱 · DB 어디에도 없다(톡톡 웹훅에 예약 확정 카드가 안 옴 · 12/11 시험) → 맞춰 보기는 데스크가 한다.
 *   · 브로제이: 데스크가 「이미 넣었어요」 하거나, 로봇(naver_broj_pending)이 넣는다 — 로봇 지시문은 대표님 확인 뒤 붙인다.
 */

/** 안내 문구에 넣는 주소 */
export const NAVER_LINK = "myboxer153.com/naver";
/** 앱 경로 */
export const NAVER_PATH = "/naver";
/** 네이버 예약을 받는 지점 */
export const NAVER_BRANCH = "153복싱짐 선릉역점";
export const NAVER_DESK_PHONE = "0507-1468-5969";
/** 결제한 날은 오늘부터 며칠 전까지 받나 (서버도 같은 값) */
export const NAVER_PAID_MAX_AGO_DAYS = 60;

/** 네이버 결제 손님 길로 왔나 — /naver · ?naver=1 (안내 칸이 = 를 못 받아 경로가 기본) */
export function isNaverPay(search: string, pathname?: string): boolean {
  if (pathname && pathname.replace(/\/+$/, "") === NAVER_PATH) return true;
  try {
    const v = new URLSearchParams(search).get("naver");
    return v === "1" || v === "true";
  } catch {
    return false;
  }
}

export type NaverClaimStatus = "waiting" | "matched" | "rejected" | "cancelled";

export interface NaverClaim {
  id: string;
  status: NaverClaimStatus;
  booker_name: string;
  booker_phone: string;
  product_id: string | null;
  product_name: string;
  duration_days: number;
  paid_on: string;
  booking_no: string | null;
  reject_reason: string | null;
  membership_start: string | null;
  membership_end: string | null;
  created_at: string;
}

/** 관리자 목록 한 줄 — 가입한 사람 정보가 붙는다 */
export interface NaverClaimAdmin extends NaverClaim {
  user_id: string;
  member_name: string | null;
  member_nickname: string | null;
  member_phone: string | null;
  approved: boolean;
  broj_status: "done" | "skipped" | "desk" | "failed" | null;
  broj_note: string | null;
}

/** 손님이 고를 수강권 (membership_products 한 줄) */
export interface NaverProductLike {
  id: string;
  name: string;
  price: number;
  duration_days: number;
  is_active?: boolean | null;
  category?: string | null;
  promo?: string | null;
  branch_name?: string | null;
  sort_order?: number | null;
}

/** 네이버로 살 수 있는 상품 — 선릉역점 · 켜진 · 행사 아닌 수강권 · 1일권 (락카 · 운동복 · PT · 행사 상품은 뺀다 · 서버와 같은 기준) */
export function naverProducts<T extends NaverProductLike>(rows: readonly T[]): T[] {
  return rows
    .filter(
      (p) =>
        p.is_active !== false &&
        Number(p.duration_days) > 0 &&
        (p.category == null || p.category === "membership" || p.category === "daypass") &&
        !p.promo &&
        (!p.branch_name || p.branch_name === NAVER_BRANCH),
    )
    .slice()
    .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));
}

export interface NaverForm {
  bookerName: string;
  bookerPhone: string;
  productId: string;
  paidOn: string;
  bookingNo: string;
}

export const emptyNaverForm = (name = "", phone = "", today = ""): NaverForm => ({
  bookerName: name,
  bookerPhone: phone,
  productId: "",
  paidOn: today,
  bookingNo: "",
});

const digits = (s: string) => s.replace(/[^0-9]/g, "");

/** YYYY-MM-DD 두 날의 차이(일) — a − b */
function dayDiff(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return NaN;
  return Math.round((ta - tb) / 86_400_000);
}

/** 입력 확인 — 빈 글이면 통과 (서버가 다시 본다) */
export function validateNaverForm(f: NaverForm, today: string): string {
  if (!f.bookerName.trim()) return "네이버 예약자 이름을 적어 주세요";
  if (digits(f.bookerPhone).length < 10) return "네이버 예약자 휴대폰 번호를 정확히 적어 주세요";
  if (!f.productId) return "네이버에서 결제한 수강권을 골라 주세요";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.paidOn)) return "결제한 날을 골라 주세요";
  const ago = dayDiff(today, f.paidOn);
  if (!Number.isFinite(ago) || ago < 0) return "결제한 날이 오늘보다 뒤예요. 날짜를 다시 골라 주세요";
  if (ago > NAVER_PAID_MAX_AGO_DAYS) return `${NAVER_PAID_MAX_AGO_DAYS}일보다 전에 결제했다면 데스크(${NAVER_DESK_PHONE})에 말씀해 주세요`;
  if (f.bookingNo.trim().length > 40) return "예약 번호가 너무 길어요";
  return "";
}

/** 손님 화면 상태 글 */
export function naverStatusText(c: Pick<NaverClaim, "status" | "reject_reason" | "membership_end"> | null | undefined): {
  title: string;
  body: string;
  tone: "wait" | "ok" | "bad";
} | null {
  if (!c) return null;
  switch (c.status) {
    case "waiting":
      return {
        title: "데스크가 네이버 예약을 확인하고 있어요",
        body: "확인이 끝나면 앱이 바로 열려요. 처음 오시는 날 데스크에서 이름만 말씀해 주셔도 돼요.",
        tone: "wait",
      };
    case "matched":
      return {
        title: "네이버 결제가 확인됐어요",
        body: c.membership_end ? `수강권은 ${dayText(c.membership_end)}까지예요.` : "수강권이 곧 보여요.",
        tone: "ok",
      };
    case "rejected":
      return {
        title: "네이버 예약을 찾지 못했어요",
        body: c.reject_reason?.trim()
          ? `${c.reject_reason.trim()} 내용을 고쳐 다시 보내거나 데스크(${NAVER_DESK_PHONE})에 말씀해 주세요.`
          : `예약자 이름 · 번호를 고쳐 다시 보내거나 데스크(${NAVER_DESK_PHONE})에 말씀해 주세요.`,
        tone: "bad",
      };
    case "cancelled":
      return null;
    default:
      return null;
  }
}

/** "2026-12-11" → "12월 11일" */
export function dayText(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "";
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return `${m}월 ${d}일`;
}

/** 서버 오류 글 → 손님에게 보일 말 */
export function naverSubmitError(msg: string | null | undefined): string {
  const m = String(msg || "");
  if (m.includes("LOGIN_REQUIRED")) return "로그인이 풀렸어요. 다시 로그인해 주세요.";
  if (m.includes("NOT_NAVER_BRANCH")) return "네이버 예약 결제는 선릉역점 회원만 확인해 드려요.";
  if (m.includes("BAD_PRODUCT")) return "고른 수강권을 찾지 못했어요. 다시 골라 주세요.";
  if (m.includes("BAD_DATE")) return `결제한 날을 다시 골라 주세요(오늘부터 ${NAVER_PAID_MAX_AGO_DAYS}일 전까지).`;
  if (m.includes("BAD_BOOKER")) return "예약자 이름과 휴대폰 번호를 다시 확인해 주세요.";
  if (m.includes("ALREADY_MATCHED")) return "이 네이버 결제는 이미 확인이 끝났어요.";
  if (m.includes("TOO_MANY")) return `오늘은 더 보낼 수 없어요. 데스크(${NAVER_DESK_PHONE})에 말씀해 주세요.`;
  return "보내지 못했어요. 잠시 뒤 다시 해 주세요.";
}

/** 관리자 할 일 수 — 확인 기다림 · 브로제이 확인(로봇이 데스크 확인으로 남겼거나 3번 실패) */
export function naverTodo(rows: readonly Pick<NaverClaimAdmin, "status" | "broj_status">[]): { waiting: number; broj: number; total: number } {
  const waiting = rows.filter((r) => r.status === "waiting").length;
  const broj = rows.filter((r) => r.status === "matched" && (r.broj_status === "desk" || r.broj_status === "failed")).length;
  return { waiting, broj, total: waiting + broj };
}

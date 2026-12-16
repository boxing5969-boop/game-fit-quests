/**
 * 📨 이용 동의 · 광고성 정보 수신 동의 — 글과 판단 (2026-12-17 대표님 「추천대로 하자」 · 문서 93)
 *   필수: 개인정보 수집·이용 · 선택: 광고 수신(앱 알림 · 문자 · 카카오톡 — 처음엔 모두 꺼짐, 따로 고른다).
 *   서버: get_my_marketing_consent · set_my_marketing_consent (표는 화면이 직접 쓰지 못한다).
 *   처음 한 번 + 동의한 지 23개월이 지나면 다시 확인(reconfirm). 처리 결과는 서버가 알림함에 한 통 넣는다.
 *   153OS 는 이 동의를 읽어 광고 문자를 거른다 — 앱에서 답한 회원은 앱 답이 이긴다(Edge os-consent).
 *   회원 문구는 im-not-ai 점검(줄표 없음 · 해요체).
 */

export type AdChannel = "push" | "sms" | "kakao";
export const AD_CHANNELS: readonly AdChannel[] = ["push", "sms", "kakao"];
export const AD_CHANNEL_LABEL: Record<AdChannel, string> = { push: "앱 알림", sms: "문자", kakao: "카카오톡" };

/** 서버 동의 문구 판 — set_my_marketing_consent 의 v_ver 와 같게 */
export const CONSENT_VERSION = "2026-12-17";

export interface MarketingConsent {
  answered: boolean;
  push: boolean;
  sms: boolean;
  kakao: boolean;
  /** 동의한 지 23개월이 지난 항목이 있음 → 다시 확인 */
  reconfirm: boolean;
  answeredAt: string | null;
}

export const EMPTY_CONSENT: MarketingConsent = { answered: false, push: false, sms: false, kakao: false, reconfirm: false, answeredAt: null };

export function parseMarketingConsent(raw: unknown): MarketingConsent {
  if (!raw || typeof raw !== "object") return { ...EMPTY_CONSENT };
  const r = raw as Record<string, unknown>;
  const b = (k: string) => r[k] === true;
  return {
    answered: b("answered"),
    push: b("push"),
    sms: b("sms"),
    kakao: b("kakao"),
    reconfirm: b("reconfirm"),
    answeredAt: typeof r.answered_at === "string" ? r.answered_at : null,
  };
}

/** 동의 화면을 띄울 때 — 답한 적이 없거나 다시 확인할 때가 됨 */
export const needsConsentPrompt = (c: MarketingConsent | null | undefined): boolean => !!c && (!c.answered || c.reconfirm);

/**
 * 만 나이 — 생년월일 글(YYYY-MM-DD · YYYY.MM.DD · YYYYMMDD)에서. 모르면 null.
 * 만 14세 미만은 광고 수신 동의를 스스로 할 수 없어 동의 화면 · 설정 칸을 보이지 않는다.
 */
export function ageFromBirth(birth: string | null | undefined, today: Date = new Date()): number | null {
  const d = (birth ?? "").replace(/\D/g, "");
  if (d.length !== 8) return null;
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(4, 6));
  const day = Number(d.slice(6, 8));
  if (!y || m < 1 || m > 12 || day < 1 || day > 31 || y < 1900) return null;
  const kst = new Date(today.getTime() + 9 * 3_600_000);
  const ty = kst.getUTCFullYear();
  const tm = kst.getUTCMonth() + 1;
  const td = kst.getUTCDate();
  let age = ty - y;
  if (tm < m || (tm === m && td < day)) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

export const UNDER_AGE = 14;
export const isUnder14 = (birth: string | null | undefined, today?: Date): boolean => {
  const a = ageFromBirth(birth, today);
  return a !== null && a < UNDER_AGE;
};

export interface ConsentChoice {
  privacy: boolean;
  push: boolean;
  sms: boolean;
  kakao: boolean;
}

/** 전체 동의 칸 — 넷 다 켜져 있을 때만 체크 */
export const allChecked = (c: ConsentChoice): boolean => c.privacy && c.push && c.sms && c.kakao;
/** 광고(선택) 칸 — 받을 방법이 하나라도 켜져 있으면 체크 */
export const anyAd = (c: Pick<ConsentChoice, AdChannel>): boolean => c.push || c.sms || c.kakao;

/** 처리 결과 한 줄 — 「앱 알림 받음 · 문자 안 받음 · 카카오톡 받음」 (저장 뒤 토스트 · 설정 칸) */
export function consentSummary(c: Pick<ConsentChoice, AdChannel>): string {
  return AD_CHANNELS.map((ch) => `${AD_CHANNEL_LABEL[ch]} ${c[ch] ? "받음" : "안 받음"}`).join(" · ");
}

/** 「2026년 12월 17일」 — 동의한 날(설정 칸) */
export function consentDateLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const k = new Date(t + 9 * 3_600_000);
  return `${k.getUTCFullYear()}년 ${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일`;
}

export const CONSENT_COPY = {
  title: "마이복서153 이용 동의",
  sub: "처음 한 번만 확인할게요.",
  reconfirmSub: "광고 수신에 동의하신 지 2년이 다 돼서 다시 여쭤봐요.",
  all: "전체 동의",
  allNote: "선택 항목까지 모두 동의해요",
  privacy: "개인정보 수집·이용 동의",
  ad: "광고성 정보 수신 동의",
  required: "필수",
  optional: "선택",
  adHow: "받을 방법을 골라 주세요",
  kakaoNote: "카카오톡은 153복싱짐 채널을 친구로 추가한 분께만 가요.",
  note: "선택 항목은 동의하지 않아도 앱을 그대로 쓸 수 있어요. 설정 > 광고 수신에서 언제든 바꿀 수 있어요.",
  view: "보기",
  hide: "접기",
  submit: "확인하고 시작하기",
  needRequired: "필수 항목에 동의해 주세요",
  saving: "저장하는 중이에요",
  saved: "동의 내용을 저장했어요",
  savedNote: "처리 결과는 알림함에서도 볼 수 있어요.",
  failed: "저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.",
} as const;

/** 「보기」 — 개인정보 수집·이용 (필수) · 개인정보처리방침(public/privacy) 1~3장을 줄인 것 */
export const PRIVACY_DETAIL: readonly { label: string; text: string }[] = [
  { label: "모으는 정보", text: "이름 · 닉네임 · 아이디 · 휴대전화번호 · 소속 지점 · 생년월일 · 성별, 앱을 쓰며 생기는 출석 · 레벨 · 결제 기록" },
  { label: "쓰는 곳", text: "회원 확인과 로그인, 수강권 · 출석 관리, 153랭크업(레벨 · 미션), 공지 · 알림, 문의 응대와 결제 관리" },
  { label: "보관 기간", text: "탈퇴(계정 삭제)할 때까지. 법으로 남겨야 하는 기록은 정해진 기간만(결제 기록 5년 등)" },
  { label: "동의하지 않으면", text: "필수 항목이라 동의하지 않으면 앱을 쓸 수 없어요." },
];
export const PRIVACY_POLICY_PATH = "/privacy";

/** 「보기」 — 광고성 정보 수신 (선택) · 정보통신망법 제50조 */
export const AD_DETAIL: readonly { label: string; text: string }[] = [
  { label: "보내는 곳", text: "153복싱짐(회원님이 다니는 지점)" },
  { label: "보내는 내용", text: "수강권 혜택 · 마일리지 할인 · 이벤트 · 새 프로그램 안내" },
  { label: "받는 방법", text: "고르신 것만(앱 알림 · 문자 · 카카오톡). 광고에는 「(광고)」를 붙여요." },
  { label: "보내는 시간", text: "오전 8시부터 밤 9시 전까지만 보내요." },
  { label: "쓰는 정보", text: "광고를 보내려고 이름 · 휴대전화번호를 써요." },
  { label: "기간", text: "동의를 거두실 때까지. 2년마다 동의 상태를 다시 알려 드려요." },
  { label: "동의하지 않으면", text: "앱은 그대로 쓸 수 있어요. 언제든 설정에서 끌 수 있어요." },
];

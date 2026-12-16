// 생활건강체육진흥회 신청자 — 명단 · 가입 링크 문자 규칙 (2026-12-08 대표님 「운영리포트에 생활체육진흥회사람들 신청했을때
// 링크 보내는 메뉴 만들어서 관리하자 앞으로 추가 신청자들이 계속있을것같아 총 20명 까지」 → 계획 「이대로 진행」).
// Edge Function kwsa-roster 와 회원관리 「진흥회」 창(src/components/admin/KwsaRoster*.tsx)이 같이 쓴다.
// Deno · Vite 둘 다 읽는 순수 TS — import 없음. 시험 src/lib/kwsaLink.test.ts · 문서 docs/features/80.

export const KWSA_CAMPAIGN = "kwsa_2026";
export const KWSA_BRANCH = "153복싱짐 선릉역점";
export const KWSA_LINK = "https://myboxer153.com/kwsa";
/** 1기 시작일(12/7 명단 5명) — 그 전에 넣으면 이 날, 그 뒤 신청자는 넣는 날이 기본 */
export const KWSA_FIRST_START = "2026-12-23";
export const KWSA_MONTHS = 3;
/** 밤 9시 ~ 아침 8시에는 보내지 않는다(그 사이에 누르면 아침 8시 예약) */
export const KWSA_QUIET_FROM = 21;
export const KWSA_QUIET_UNTIL = 8;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const KST_MS = 9 * 3600_000;
const WD = ["일", "월", "화", "수", "목", "금", "토"];

/** 숫자만 */
export const normPhone = (v: unknown): string => String(v ?? "").replace(/\D/g, "");
/** 휴대폰 번호(010 · 011 · 016~019 · 10~11자리) */
export const isMobile = (digits: string): boolean => /^01[016789]\d{7,8}$/.test(digits);
/** 010-1234-5678 (입력 중인 숫자도 앞에서부터 끊어 준다) */
export const fmtPhone = (v: unknown): string => {
  const d = normPhone(v).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
};
/** 이름 — 앞뒤 빈칸 · 겹친 빈칸 정리, 1~20자가 아니면 null */
export const cleanName = (v: unknown): string | null => {
  const n = String(v ?? "").replace(/\s+/g, " ").trim();
  const len = Array.from(n).length;
  return len >= 1 && len <= 20 ? n : null;
};
/** 김*진 — 153OS 문자 목록 이름 칸에 쓴다(12/7 문자와 같은 모양) */
export const maskName = (name: string): string => {
  const c = Array.from(String(name ?? "").trim());
  if (c.length <= 1) return c.join("");
  if (c.length === 2) return `${c[0]}*`;
  return `${c[0]}${"*".repeat(c.length - 2)}${c[c.length - 1]}`;
};

const part = (iso: string) => iso.split("-").map(Number) as [number, number, number];
const day = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
export const isIsoDay = (v: unknown): v is string => typeof v === "string" && ISO_DAY.test(v);

/** n달 뒤 같은 날(그달에 없는 날이면 말일) */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = part(iso);
  const t = y * 12 + (m - 1) + months;
  const ny = Math.floor(t / 12);
  const nm = (t % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return day(ny, nm, Math.min(d, last));
}
export function addDays(iso: string, days: number): string {
  const [y, m, d] = part(iso);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return day(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
/** 3개월 프로그램 마지막 날 — 12/23 → 3/22 */
export const programEnd = (start: string): string => addDays(addMonths(start, KWSA_MONTHS), -1);
/** 12월 23일(수) */
export function koDate(iso: string): string {
  const [y, m, d] = part(iso);
  return `${m}월 ${d}일(${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}
/** 12/23 */
export const shortDate = (iso: string): string => {
  const [, m, d] = part(iso);
  return `${m}/${d}`;
};

export const kstDay = (now: Date): string => new Date(now.getTime() + KST_MS).toISOString().slice(0, 10);
export const kstHour = (now: Date): number => new Date(now.getTime() + KST_MS).getUTCHours();
/** 낮(8~21시)인가 */
export const isDaytime = (now: Date): boolean => {
  const h = kstHour(now);
  return h >= KWSA_QUIET_UNTIL && h < KWSA_QUIET_FROM;
};
/** 문자 보낼 시각 — 낮이면 지금, 밤 9시 ~ 아침 8시면 다음 아침 8시(KST) */
export function nextSendAt(now: Date): Date {
  if (isDaytime(now)) return now;
  const d = kstHour(now) >= KWSA_QUIET_FROM ? addDays(kstDay(now), 1) : kstDay(now);
  return new Date(`${d}T${String(KWSA_QUIET_UNTIL).padStart(2, "0")}:00:00+09:00`);
}
/** 오전 11시 · 오후 1시 */
export function hourKo(d: Date): string {
  const h = kstHour(d);
  return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}시`;
}
/**
 * 가입 링크 문자가 나가는 때 — 「1분 안에」 · 「내일 오전 8시에」 (뒤에 「가요」를 붙여 쓴다).
 * 153OS 문자 디스패처가 12/9 13:09부터 매분 돈다(그 전엔 매시 정각 — 08:10 예약 → 09:01 발송) → 예약 시각이 되면 1분 안에 나간다.
 */
export function sendWhenKo(at: Date, now: Date): string {
  if (at.getTime() <= now.getTime() + 60_000) return "1분 안에";
  const d = kstDay(at);
  const prefix = d === kstDay(now) ? "" : d === addDays(kstDay(now), 1) ? "내일 " : `${shortDate(d)} `;
  const m = new Date(at.getTime() + KST_MS).getUTCMinutes();
  return `${prefix}${hourKo(at)}${m ? ` ${m}분` : ""}에`;
}
/** 신청자 넣기 시작일 기본값 */
export const defaultStart = (today: string): string => (today > KWSA_FIRST_START ? today : KWSA_FIRST_START);

/** 가입 링크 문자 — 12/7 21:00 에 5명에게 보낸 안내 글 그대로(이름 · 운동 기간만 사람마다) */
export function buildLinkSms(name: string, start: string): string {
  return [
    "[153복싱짐 선릉역점]",
    `${name}님, 생활건강체육진흥회 3개월 프로그램 등록을 확인했어요.`,
    "",
    `운동 기간: ${koDate(start)} ~ ${koDate(programEnd(start))}`,
    "수강권 결제는 진흥회에서 끝났어요.",
    "",
    "첫날 전에 아래 링크에서 앱 가입과 얼굴 출석 사진 등록을 해 주세요. 결제 없이 가입되고, 진흥회에 신청한 이름 · 휴대폰 번호를 그대로 넣으면 돼요.",
    KWSA_LINK,
    "",
    "꼭 챙길 것: 실내 운동화 · 글러브 · 붕대",
    "가지고 있는 글러브 · 붕대는 그대로 가져오세요. 없으면 링크에서 준비하는 방법을 볼 수 있어요.",
    "",
    "문의 0507-1468-5969",
    "153 건강과 행복. 153복싱짐 선릉역점",
  ].join("\n");
}
/** 153OS 문자 목록에 보이는 이름 */
export const linkSmsTitle = (name: string): string => `선릉 진흥회 가입 링크 · ${maskName(name)}`;

// ── 창에 보이는 한 사람 ──────────────────────────────────────────────
export type LinkStatus = "queued" | "sent" | "failed" | "cancelled";
/** none: 브로제이 기록 없음 · os: 브로제이 → 153OS 까지 옴(앱 계정 만드는 중 · 30분 안) · ok: 앱 계정까지 연결 */
export type BrojStep = "none" | "os" | "ok";
export type DoorStep = "none" | "received" | "done" | "withdraw";
/**
 * 코치 확인 사진 (2026-12-10 대표님 「진행회 회원 목록에 업로드한 사진도 확인할수있게」 · 문서 80 · 66)
 *   member_coach_photos · 비공개 저장소 coach-photos/<회원>/face.jpg — 회원이 얼굴 등록 때 직접 남겼거나(self)
 *   데스크 폰에서 동의를 누르고 찍은 것(staff). 얼굴 출석 등록 자체는 사진을 남기지 않는다(특징값만).
 */
export interface KwsaPhoto {
  /** 앱 회원 id — 「여기서 찍기」 창이 쓴다. 앱 계정이 없으면 null */
  member: string | null;
  /** 저장소 경로 — 사진이 없으면 null */
  path: string | null;
  by: "self" | "staff" | null;
  at: string | null;
  /** 마지막 「사진 부탁」 알림 */
  asked_at: string | null;
}
/** 「사진 부탁」 알림 — 누르면 수강권 화면 얼굴 출석 카드(코치 확인 사진 줄) */
export const PHOTO_ASK_LINK = "/membership?photo=1";
export const PHOTO_ASK_TITLE = "📷 회원 확인 사진을 남겨 주세요";
export const PHOTO_ASK_BODY =
  "수강권 화면 얼굴 출석 카드에서 한 장만 찍으면 돼요. 출입문이 얼굴로 열리고, 코치님이 얼굴을 알아보고 이름을 불러 드려요. 사진은 우리 지점 지도진만 봐요.";
/** 같은 분께 다시 부탁할 수 있기까지(시간) */
export const PHOTO_ASK_GAP_H = 20;
/** 사진 부탁을 보낼 수 있나 — 앱에 가입했고 · 사진이 없고 · 마지막 부탁에서 20시간이 지났을 때 */
export function canAskPhoto(r: { joined: boolean; photo: KwsaPhoto }, now: Date): boolean {
  if (!r.joined || !r.photo.member || r.photo.path) return false;
  if (!r.photo.asked_at) return true;
  const t = new Date(r.photo.asked_at).getTime();
  return !Number.isFinite(t) || now.getTime() - t >= PHOTO_ASK_GAP_H * 3600_000;
}
/** 앱 결제 → 브로제이 자동 입력 결과(broj_entries · 문서 82) — src/lib/brojEntry.ts BrojEntryLite 와 같은 모양 */
export interface KwsaBrojEntry {
  status: "done" | "skipped" | "desk" | "failed";
  note: string | null;
  entered_at: string | null;
  attempts: number;
  cancel_noticed_at: string | null;
}
/** 진흥회 3개월 브로제이 등록(로봇 · 2026-12-08 대표님 「붙히자」) — promo_roster.broj_* · kwsa_broj_mark */
export interface KwsaReg {
  status: "done" | "skipped" | "desk" | "failed";
  note: string | null;
  attempts: number;
  at: string | null;
  customer: string | null;
}
export type KwsaGender = "남성" | "여성";
export const isGender = (v: unknown): v is KwsaGender => v === "남성" || v === "여성";
/** MOU 용품 결제 한 건(앱 결제 · 2026-12-08 대표님 「mou 패키지 … 브로제이에 자동으로 입력 해주는 기능도 같이 앱에」) */
export interface KwsaMou {
  order_id: string;
  name: string;
  amount: number;
  paid_at: string;
  /** paid · canceled(결제 뒤 취소) */
  status: string;
  broj: KwsaBrojEntry | null;
}

export interface KwsaRow {
  phone: string;
  name: string;
  start_date: string;
  note: string | null;
  created_at: string;
  auto_send: boolean;
  link_status: LinkStatus | null;
  link_sched_at: string | null;
  link_sent_at: string | null;
  link_error: string | null;
  link_send_count: number;
  /** 브로제이 신규 등록에 꼭 필요(로봇) */
  gender: KwsaGender | null;
  birth_date: string | null;
  /** 로봇의 브로제이 3개월 등록 결과 — 아직이면 null */
  reg: KwsaReg | null;
  broj: BrojStep;
  /** 앱 수강권 끝 날짜(브로제이 → 153OS → 앱) */
  membership_end: string | null;
  /** 앱 수강권이 프로그램 기간을 덮는가(끝 날짜 ≥ 시작 + 2달) — 아니면 「수강권 기간 확인」 */
  covered: boolean;
  joined: boolean;
  face: boolean;
  door: DoorStep;
  /** 코치 확인 사진 · 사진 부탁 알림 (12/10) */
  photo: KwsaPhoto;
  /** MOU 용품 결제(브로제이 입력 상태 포함) */
  mou: KwsaMou[];
}
export interface KwsaList {
  ok: true;
  campaign: { active: boolean; max: number; count: number; branch: string; starts: string; ends: string; today: string };
  rows: KwsaRow[];
}
/** 한 번에 넣기 — 사람마다 결과 */
export interface KwsaAddResult {
  phone: string;
  name: string;
  ok: boolean;
  code?: string;
  message: string;
}
/** 넣기 전 확인 — 이미 명단 · 기존 회원(153OS 아무 지점) · 앱 계정 */
export interface KwsaCheck {
  phone: string;
  in_roster: boolean;
  member: { branch: string; status: string } | null;
  app: boolean;
}
export interface KwsaResult {
  ok: boolean;
  code?: string;
  message?: string;
  list?: KwsaList;
  results?: KwsaAddResult[];
  checks?: KwsaCheck[];
}

/** 문자를 보낼 수 있나 — 153OS 회원 + 앱 계정이 있어야 문자도, 결제 없는 가입도 된다 */
export const canSend = (r: Pick<KwsaRow, "broj" | "link_status">): boolean => r.broj === "ok" && r.link_status !== "queued";
/** 빼기 — 가입 전 · 용품 결제 전만 */
export const canRemove = (r: Pick<KwsaRow, "joined" | "mou">): boolean =>
  !r.joined && !r.mou.some((m) => m.status === "paid");
/**
 * 브로제이 입력이 데스크 손을 기다리는 MOU 결제(데스크 확인 · 3번 실패 · 결제 취소 뒤 환불).
 * 실패는 3번째부터 — 그 전에는 로봇이 다음 회차에 다시 넣는다(「브로제이」 칸 brojCounts · 「앱 현황」과 같은 셈 ·
 * 2026-12-16 대표님 「진흥회 1 … 클릭했을때 뭔지 모르겠어」 — 2번 실패한 글러브 세트가 할 일로 세였다).
 */
export const mouNeedsDesk = (m: KwsaMou): boolean =>
  !!m.broj &&
  (m.broj.status === "desk" ||
    (m.broj.status === "failed" && (m.broj.attempts | 0) >= 3) ||
    (m.broj.status === "done" && m.status === "canceled"));
/** 앱 수강권 끝 날짜가 프로그램을 덮는가 */
export const coversProgram = (membershipEnd: string | null, start: string): boolean =>
  !!membershipEnd && isIsoDay(membershipEnd.slice(0, 10)) && membershipEnd.slice(0, 10) >= addMonths(start, 2);

/** 브로제이 등록에 사람 손이 필요한가 — 로봇이 데스크로 넘김 · 3번 실패 · 성별이 없어 로봇이 못 넣음(153OS 에 아직 없을 때만) */
export const regNeedsDesk = (r: Pick<KwsaRow, "broj" | "reg" | "gender">): boolean =>
  r.broj === "none" &&
  (r.reg?.status === "desk" || (r.reg?.status === "failed" && r.reg.attempts >= 3) || (!r.reg && !r.gender));

/** 회원관리 「할 일」 숫자 — 로봇이 할 일(브로제이 등록 대기)은 세지 않는다 */
export function rosterTodo(rows: KwsaRow[]): { needBroj: number; failed: number; ready: number; desk: number; total: number } {
  const needBroj = rows.filter(regNeedsDesk).length;
  const failed = rows.filter((r) => r.link_status === "failed").length;
  const ready = rows.filter((r) => r.broj === "ok" && !r.link_status && !r.auto_send).length;
  const desk = rows.reduce((n, r) => n + r.mou.filter(mouNeedsDesk).length, 0);
  return { needBroj, failed, ready, desk, total: needBroj + failed + ready + desk };
}
export function todoLine(t: { needBroj: number; failed: number; ready: number; desk?: number }): string {
  const out: string[] = [];
  if (t.needBroj) out.push(`브로제이 확인 ${t.needBroj}명`);
  if (t.failed) out.push(`문자 실패 ${t.failed}명`);
  if (t.ready) out.push(`링크 보낼 사람 ${t.ready}명`);
  if (t.desk) out.push(`용품 데스크 확인 ${t.desk}건`);
  return out.join(" · ");
}

/** 153OS scheduled_messages 상태 → 명단 칸 */
export function linkFromOs(status: string | null | undefined): LinkStatus | null {
  if (status === "sent") return "sent";
  if (status === "failed") return "failed";
  if (status === "cancelled") return "cancelled";
  if (status === "pending" || status === "processing") return "queued";
  return null;
}

// ── 명단 한 번에 넣기 (2026-12-09 대표님 「이렇게 한번에 넣을수있는 기능 만들어줘 하나씩 하니까 시간도 오래 걸리고 불편해」) ──
// 진흥회가 카톡으로 보내는 명단(「노영균 010-4179-1686 서초구 남성 19세 이상」)을 그대로 붙여 넣으면 줄마다 사람을 찾는다.
// 인사말 · 안내 줄처럼 번호도 성별도 없는 줄은 건너뛴다.

/** 붙여 넣은 글 한 줄 = 한 사람 */
export interface KwsaPasteLine {
  /** 붙여 넣은 글의 몇째 줄(1부터) */
  line: number;
  raw: string;
  name: string | null;
  /** 숫자만 — 못 찾으면 "" */
  phone: string;
  gender: KwsaGender | null;
  birth_date: string | null;
  /** 이름 · 번호 · 성별 · 생년월일을 뺀 나머지(사는 곳 · 나이 등) — 메모에 들어간다 */
  extra: string;
  /** phone: 휴대폰 번호가 없거나 틀림 · name: 이름을 못 찾음 · dup: 위 줄과 같은 번호 · multi: 한 줄에 번호 둘 이상 */
  problem: "phone" | "name" | "dup" | "multi" | null;
}

const MOBILE_G = /(^|\D)(01[016789])[\s.-]?(\d{3,4})[\s.-]?(\d{4})(?!\d)/g;
const GENDER_WORD = new Map<string, KwsaGender>([
  ["남", "남성"], ["남성", "남성"], ["남자", "남성"], ["m", "남성"], ["male", "남성"],
  ["여", "여성"], ["여성", "여성"], ["여자", "여성"], ["f", "여성"], ["female", "여성"],
]);
const genderOf = (w: string): KwsaGender | null => GENDER_WORD.get(w.toLowerCase()) ?? null;
/** 칸 이름처럼 쓰는 말 — 이름으로도, 메모로도 쓰지 않는다 */
const LABEL_WORD = new Set([
  "이름", "성함", "성명", "연락처", "번호", "전화", "전화번호", "휴대폰", "핸드폰", "휴대전화", "성별", "지역", "주소", "거주지",
  "나이", "연령", "생년월일", "생일", "신청자", "명단", "비고", "메모",
]);
/** 이름은 아니지만 메모에는 남기는 말(「19세 이상」의 「이상」 등) */
const NOT_NAME = new Set(["이상", "이하", "미만", "초과", "성인", "학생", "직장인", "회원", "신규", "기존", "남녀", "서울", "경기", "인천"]);
const HANGUL_NAME = /^[가-힣]{2,6}$/;
const LATIN_NAME = /^[A-Za-z][A-Za-z.'-]{1,19}$/;
/** 사는 곳 이름 — 「홍길동」 · 「김민구」처럼 동 · 구로 끝나는 이름과 가르려고 서울 구 · 경기 시군 · 인천 구 · 강남 3구 동은 목록으로 본다 */
const KNOWN_AREA = new Set([
  "강남구", "강동구", "강북구", "강서구", "관악구", "광진구", "구로구", "금천구", "노원구", "도봉구", "동대문구", "동작구", "마포구",
  "서대문구", "서초구", "성동구", "성북구", "송파구", "양천구", "영등포구", "용산구", "은평구", "종로구", "중구", "중랑구",
  "수원시", "성남시", "고양시", "용인시", "부천시", "안산시", "안양시", "남양주시", "화성시", "평택시", "의정부시", "시흥시", "파주시",
  "김포시", "광명시", "광주시", "군포시", "하남시", "오산시", "이천시", "안성시", "의왕시", "양주시", "구리시", "포천시", "동두천시",
  "과천시", "여주시", "양평군", "가평군", "연천군", "미추홀구", "연수구", "남동구", "부평구", "계양구", "서구", "동구", "남구", "북구",
  "역삼동", "삼성동", "대치동", "논현동", "개포동", "도곡동", "일원동", "수서동", "세곡동", "자곡동", "청담동", "압구정동", "신사동",
  "잠원동", "반포동", "서초동", "방배동", "양재동", "우면동", "내곡동", "잠실동", "가락동", "문정동", "방이동", "오금동", "석촌동",
  "송파동", "풍납동", "거여동", "마천동", "장지동", "신천동",
]);
/** 사는 곳으로 보이는 말 — 목록에 있거나, 네 글자 넘게 구 · 시 · 군 · 동 · 읍 · 면으로 끝남 */
const isArea = (w: string): boolean => KNOWN_AREA.has(w) || (Array.from(w).length >= 4 && /(구|시|군|동|읍|면)$/.test(w));

/** 1990-01-02 · 1990.1.2 · 1990/01/02 · 19900102 → ISO(1920-01-01 ~ 오늘만) */
export function parseBirth(token: string, today: string): string | null {
  const t = token.replace(/\.$/, "");
  const m = /^((?:19|20)\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})$/.exec(t) ?? /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(t);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return null;
  if (d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  const iso = day(y, mo, d);
  return iso >= "1920-01-01" && iso <= today ? iso : null;
}

function tokens(s: string, stripNumbering: boolean): string[] {
  let t = s;
  if (stripNumbering) t = t.replace(/^\s*(?:\d{1,3}\s*[.)\]:]\s*|[-*•·▶▷■□●○◆◇✔✓]+\s*)/u, "");
  return t
    .replace(/[()[\]{}<>「」『』【】]/g, " ")
    .split(/[\s/,|;:·•]+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);
}
/** 「노영균님」 → 「노영균」 */
const dropHonorific = (w: string): string => (/^[가-힣]{2,6}님$/.test(w) ? w.slice(0, -1) : w);

/** 붙여 넣은 글 → 사람 줄. today 는 KST 날짜(생년월일 범위 확인) */
export function parseRosterPaste(text: string, today: string): KwsaPasteLine[] {
  const out: KwsaPasteLine[] = [];
  const seen = new Set<string>();
  String(text ?? "").split(/\r?\n/).forEach((rawLine, i) => {
    // +82 10-1234-5678 → 010-1234-5678 (「+」가 붙은 것만 — 010-8216-… 같은 번호를 건드리지 않게)
    const raw = rawLine.replace(/\+82[\s.-]?(1[016789])/g, "0$1").trim();
    if (!raw) return;
    const found = [...raw.matchAll(MOBILE_G)];
    let before = raw, after = "", phone = "";
    if (found.length) {
      const m = found[0];
      before = raw.slice(0, (m.index ?? 0) + m[1].length);
      after = raw.slice((m.index ?? 0) + m[0].length);
      phone = m[2] + m[3] + m[4];
    }
    const toksBefore = tokens(before, true).map(dropHonorific);
    const toksAfter = tokens(after, false).map(dropHonorific);
    const all = [...toksBefore, ...toksAfter];

    const used = new Set<string>();
    const genderTok = all.find((w) => genderOf(w)) ?? null;
    if (genderTok) used.add(genderTok);
    let birth: string | null = null;
    for (const w of all) {
      const b = parseBirth(w, today);
      if (b) { birth = b; used.add(w); break; }
    }
    const pick = (list: string[]) => {
      const cands = list.filter((w) =>
        !used.has(w) && !LABEL_WORD.has(w) && !NOT_NAME.has(w) && !genderOf(w) && (HANGUL_NAME.test(w) || LATIN_NAME.test(w)));
      return cands.find((w) => !isArea(w)) ?? cands[0] ?? null;
    };
    const nameTok = pick(toksBefore) ?? pick(toksAfter);

    // 휴대폰 번호가 없는 줄은 「다른 번호가 있는 줄」이나 「이름 + 성별 줄」만 사람으로 본다(인사말 · 안내 · 합계 줄은 건너뜀)
    if (!found.length) {
      const phoneLike = (raw.match(/\d/g)?.length ?? 0) >= 9 && /\d[\d\s.-]{7,}\d/.test(raw);
      if (!phoneLike && !(genderTok && nameTok)) return;
    }
    if (nameTok) used.add(nameTok);
    const extra = all.filter((w) => !used.has(w) && !LABEL_WORD.has(w) && !/^\d[\d.-]*$/.test(w)).join(" ").slice(0, 120);

    let problem: KwsaPasteLine["problem"] = null;
    if (found.length > 1) problem = "multi";
    else if (!phone || !isMobile(phone)) problem = "phone";
    else if (!nameTok || !cleanName(nameTok)) problem = "name";
    else if (seen.has(phone)) problem = "dup";
    if (phone && !problem) seen.add(phone);

    out.push({
      line: i + 1, raw, name: nameTok ? cleanName(nameTok) : null, phone,
      gender: genderTok ? genderOf(genderTok) : null, birth_date: birth, extra, problem,
    });
  });
  return out;
}

/** 한 번에 넣기 메모 — 「진흥회 12/9 명단 · 서초구 19세 이상」 */
export const pasteNote = (extra: string, today: string): string =>
  `진흥회 ${shortDate(today)} 명단${extra.trim() ? ` · ${extra.trim()}` : ""}`.slice(0, 200);

/** 153OS 회원 상태 → 우리말 */
export const memberStatusKo = (s: string): string =>
  (({ active: "유효", trial: "체험", expired: "만료", suspended: "정지", unpaid: "미납", withdrawn: "탈퇴" }) as Record<string, string>)[s] ?? s;

/** 미리보기 한 줄의 상태 — new(신규) · member(기존 회원 · 기본으로 안 넣음) · roster(이미 명단) · checking(확인 중) · 그 밖은 줄 문제 */
export type PasteState = "new" | "member" | "roster" | "checking" | "dup" | "phone" | "name" | "multi";
export function pasteState(l: Pick<KwsaPasteLine, "problem">, c: KwsaCheck | undefined): PasteState {
  if (l.problem) return l.problem;
  if (!c) return "checking";
  if (c.in_roster) return "roster";
  if (c.member) return "member";
  return "new";
}
/** 고를 수 있는 줄 — 신규 · 기존 회원(대표님이 고르면 넣는다) */
export const pasteSelectable = (s: PasteState): boolean => s === "new" || s === "member";

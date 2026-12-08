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
  /** MOU 용품 결제(브로제이 입력 상태 포함) */
  mou: KwsaMou[];
}
export interface KwsaList {
  ok: true;
  campaign: { active: boolean; max: number; count: number; branch: string; starts: string; ends: string; today: string };
  rows: KwsaRow[];
}
export interface KwsaResult {
  ok: boolean;
  code?: string;
  message?: string;
  list?: KwsaList;
}

/** 문자를 보낼 수 있나 — 153OS 회원 + 앱 계정이 있어야 문자도, 결제 없는 가입도 된다 */
export const canSend = (r: Pick<KwsaRow, "broj" | "link_status">): boolean => r.broj === "ok" && r.link_status !== "queued";
/** 빼기 — 가입 전 · 용품 결제 전만 */
export const canRemove = (r: Pick<KwsaRow, "joined" | "mou">): boolean =>
  !r.joined && !r.mou.some((m) => m.status === "paid");
/** 브로제이 입력이 데스크 손을 기다리는 MOU 결제(데스크 확인 · 실패 · 결제 취소 뒤 환불) */
export const mouNeedsDesk = (m: KwsaMou): boolean =>
  !!m.broj && (m.broj.status === "desk" || m.broj.status === "failed" || (m.broj.status === "done" && m.status === "canceled"));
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

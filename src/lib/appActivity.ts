/**
 * 📋 앱 결제·신청 현황판 — 관리자 대시보드 「앱 현황」 칸 (예전 「앱 결제」 칸 · 주소 /admin?tab=app_pays 그대로)
 *   2026-12-16 대표님 「앱통해서 홀딩이나 결제를 하고 브로제이까지 완료된 사람들 정보와 데이터를 내가 직관적으로 확인할수있도록
 *   대시보드 만들어줘 그리고 그 대시보드에서 승인도 할수있게 해줘 현재까지 앱통해 결제한사람 홀딩한 사람 환불 신청한사람 현재상태등등
 *   모두 볼수있게해줘」 → 고름: 「앱 결제」 칸을 「앱 현황」으로 · 대표님 · 관리자만 · 1단계는 앱 기록으로 (문서 75).
 *
 *   · 데이터: DB app_activity_board() 한 번(관리자만) — 앱 결제 · 수강권 신청(홀딩 · 연기 · 양도 · 환불 · 수험표) · 진흥회 명단 ·
 *     네이버 결제 확인 · 위에 나온 회원의 지금 상태. 처리된 신청의 회원 사유(진단 내용 등)는 오지 않는다.
 *   · 줄마다: 누가(실명 · 앱 이름 · 전화 뒤 4자리) · 무엇 · 언제 · 진행 단계(신청 → 승인 → 브로제이) · 지금 상태 · 브로제이 단추.
 *   · 브로제이 글 · 단추는 「브로제이」 칸과 같은 함수(lib/brojControl.ts brojRowView · brojHoldView)에서 — 말이 갈리지 않게.
 *   · 「지금 할 일」 숫자 = 승인 기다림(수강권 신청) + 네이버 결제 확인(naverTodo — 네이버 카드와 같은 셈) + 진흥회(화면이 rosterTodo 로 더함)
 *     + 브로제이 확인(데스크 확인 · 3번 실패) + 환불 확인(brojCounts 의 환불 확인과 같은 셈).
 *   숫자 · 글은 여기 한 곳 — 화면은 components/admin/AppActivityBoard.tsx.
 */
import {
  brojAt,
  brojHoldKind,
  brojHoldRange,
  brojHoldView,
  brojNoteText,
  brojRowView,
  type BrojAction,
  type BrojEntryFull,
  type BrojHoldAction,
  type BrojHoldEntry,
  type BrojRefundMode,
  type BrojTone,
} from "./brojControl";
import { appPayFrom, appPayTo, appPayWhen, itemLine, won, type AppPayPeriod } from "./appPayReport";
import { requestNameLine } from "./memberRequestLabel";
import { naverTodo, type NaverClaimAdmin } from "./naverPay";

// ── DB app_activity_board() 모양 ─────────────────────────────────────

export interface ActItemRaw {
  kind: string;
  product: string | null;
  months: number | null;
  amount: number | null;
  start: string | null;
  end: string | null;
  reverted: boolean;
}

export interface ActOrderRaw {
  id: string;
  user_id: string;
  branch: string | null;
  product: string | null;
  amount: number | null;
  list_price: number | null;
  mileage: number | null;
  /** paid · canceled · refunded · sent · created(결제 링크만) · failed(결제 안 됨) · destroyed(링크 폐기) */
  status: string;
  paid_at: string | null;
  created_at: string;
  card: string | null;
  appr: string | null;
  /** 보호자 등 다른 사람이 대신 결제 */
  other_payer: boolean;
  /** 자동 입력 전 결제지만 넣기 목록에 넣은 것 */
  backfill: boolean;
  /** 결제 항목이 앱에 다 반영됨 */
  applied: boolean;
  items: ActItemRaw[];
  entry: BrojEntryFull | null;
}

export interface ActRequestRaw {
  id: string;
  user_id: string;
  branch: string | null;
  /** hold · postpone · transfer · refund · exam */
  type: string;
  kind: string | null;
  days: number | null;
  /** 홀딩 기간(한국 날짜 · 둘 다 포함) — 회원이 고른 날(승인이 늦으면 승인한 날로 밀림 · 2026-12-16). 옛 신청은 없음 */
  start?: string | null;
  end?: string | null;
  /** pending · approved · rejected */
  status: string;
  created_at: string;
  processed_at: string | null;
  processed_by: string | null;
  request_name: string | null;
  est_refund: number | null;
  payment_total: number | null;
  transferee: string | null;
  /** 로봇이 브로제이에 넣는 홀딩 — broj_entry_pending.holds 와 같은 조건(홀딩 · 연기 · 일수 · 켜짐 · 선릉 · 홀딩 자동 시작 뒤 승인) */
  auto: boolean | null;
  entry: BrojHoldEntry | null;
}

export interface ActKwsaRaw {
  campaign: string;
  name: string | null;
  tail: string | null;
  user_id: string | null;
  start_date: string | null;
  created_at: string;
  link_status: string | null;
  link_sent_at: string | null;
  broj_status: string | null;
  broj_note: string | null;
  broj_entered_at: string | null;
  broj_attempts: number | null;
}

export interface ActNaverRaw {
  id: string;
  user_id: string | null;
  branch: string | null;
  booker: string | null;
  tail: string | null;
  product: string | null;
  days: number | null;
  amount: number | null;
  paid_on: string | null;
  /** waiting · matched · rejected · cancelled */
  status: string;
  created_at: string;
  resolved_at: string | null;
  membership_start: string | null;
  membership_end: string | null;
  broj_status: string | null;
  broj_note: string | null;
  broj_entered_at: string | null;
}

export interface ActPerson {
  name: string | null;
  nickname: string | null;
  tail: string | null;
  branch: string | null;
  membership_end: string | null;
  locker_end: string | null;
  sportswear_end: string | null;
}

export interface ActSettings {
  branch: string | null;
  enabled: boolean | null;
  go_live_at: string | null;
  hold_enabled: boolean | null;
  hold_since: string | null;
  refund_mode: BrojRefundMode | null;
}

export interface ActBoardRaw {
  now: string;
  settings: ActSettings;
  orders: ActOrderRaw[];
  requests: ActRequestRaw[];
  kwsa: ActKwsaRaw[];
  naver: ActNaverRaw[];
  people: Record<string, ActPerson>;
}

// ── 화면 한 줄 ─────────────────────────────────────────────────────

export type ActKind = "pay" | "hold" | "refund" | "transfer" | "exam" | "kwsa" | "naver";
export type ActTab = "all" | "pay" | "hold" | "refund" | "kwsa" | "etc";

export const ACT_TABS: readonly { key: ActTab; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "pay", label: "결제" },
  { key: "hold", label: "홀딩" },
  { key: "refund", label: "환불·양도" },
  { key: "kwsa", label: "진흥회" },
  { key: "etc", label: "수험표·네이버" },
];

const TAB_OF: Record<ActKind, ActTab> = {
  pay: "pay",
  hold: "hold",
  refund: "refund",
  transfer: "refund",
  exam: "etc",
  kwsa: "kwsa",
  naver: "etc",
};

/** done 끝 · now 진행 중 · bad 손이 필요 · skip 해당 없음(데스크 · 취소) · wait 아직 */
export type StepState = "done" | "now" | "bad" | "skip" | "wait";

export interface ActStep {
  label: string;
  state: StepState;
}

/** 줄 단추 — 처리는 원래 함수 그대로(broj_entry_resolve · broj_entry_action · broj_hold_action), approve 는 위 승인 카드로 */
export type ActButton =
  | { type: "order_resolve"; label: string; ok: string }
  | { type: "order"; action: Exclude<BrojAction, "skip">; label: string; ok: string }
  | { type: "hold"; action: Exclude<BrojHoldAction, "skip">; label: string; ok: string }
  | { type: "approve"; label: string };

/** 할 일 종류 — approve 승인 기다림 · broj 브로제이 데스크 확인 · refund 앱 결제 취소의 브로제이 환불 확인 · naver 네이버 결제 확인 */
export type ActTodo = "approve" | "broj" | "refund" | "naver";

export interface ActRow {
  key: string;
  kind: ActKind;
  /** 결제 · 신청 · 네이버 줄 id (진흥회는 번호 뒤 4자리 줄 열쇠) */
  id: string;
  userId: string | null;
  name: string;
  /** 실명과 다를 때만 — 앱 이름 */
  sub: string | null;
  tail: string | null;
  branch: string;
  /** 기간 · 정렬 기준 — 결제는 결제 시각(없으면 만든 시각), 나머지는 신청 · 명단에 넣은 시각 */
  at: string;
  title: string;
  amount: number | null;
  /** 금액에 줄 긋기(취소) */
  struck: boolean;
  /** 결제에 쓴 마일리지(결제 줄만) */
  mileage: number;
  /** 홀딩 일수(홀딩 줄만) */
  days: number | null;
  /** 신청 처리 — pending · approved · rejected (신청 줄만) */
  decided: "pending" | "approved" | "rejected" | null;
  /** 항목 · 결제 정보 · 기간 */
  lines: string[];
  when: string;
  steps: ActStep[];
  badge: { label: string; tone: BrojTone };
  broj: { label: string; tone: BrojTone; note?: string } | null;
  /** 이 회원의 지금 상태 한 줄 */
  now: string | null;
  todo: ActTodo | null;
  buttons: ActButton[];
  /** 결제 안 된 결제 줄(결제 대기 · 결제 안 됨 · 링크 폐기) — 「결제 안 된 줄도 보기」를 켜야 보인다 */
  hidden: boolean;
}

// ── 날짜 ───────────────────────────────────────────────────────────

const KST = 9 * 3600_000;
const DAY = 86_400_000;

/** ISO 시각 → 한국 날짜 YYYY-MM-DD */
export const kstDay = (iso: string): string => new Date(Date.parse(iso) + KST).toISOString().slice(0, 10);
/** 지금 → 한국 날짜 */
export const kstTodayOf = (nowMs: number): string => new Date(nowMs + KST).toISOString().slice(0, 10);

const ymdMs = (ymd: string) => Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`);
/** YYYY-MM-DD + n일 */
export const addDays = (ymd: string, n: number): string => new Date(ymdMs(ymd) + n * DAY).toISOString().slice(0, 10);
/** b − a (날짜만, 일) */
export const daysBetween = (a: string, b: string): number => Math.round((ymdMs(b) - ymdMs(a)) / DAY);

/** YYYY-MM-DD + n달 − 1일 (진흥회 3개월 = 시작 ~ 3달 뒤 전날) */
export function monthsEnd(ymd: string, months: number): string {
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, d));
  // 31일 시작처럼 다음 달에 그 날이 없으면 그 달 마지막 날
  if (t.getUTCDate() !== d) t.setUTCDate(0);
  return addDays(t.toISOString().slice(0, 10), -1);
}

/** "12/31" — 올해가 아니면 "27.3.15" */
export function shortDay(ymd: string | null | undefined, today: string): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}/.test(ymd)) return "";
  const y = ymd.slice(0, 4);
  const md = `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
  return y === today.slice(0, 4) ? md : `${y.slice(2)}.${Number(ymd.slice(5, 7))}.${Number(ymd.slice(8, 10))}`;
}

// ── 회원 지금 상태 ───────────────────────────────────────────────────

export interface HoldSpan {
  start: string;
  end: string;
  /** 브로제이에 들어가 있어야 하는 때 — 로봇이 넣은 시각(아직이면 승인 시각) */
  at: string;
  /** 로봇이 아직 넣는 중(기다림 · 다시 시도 중) — 브로제이에 없어도 이상한 게 아니다 */
  pending: boolean;
}

/** 로봇 홀딩이 아직 브로제이에 안 들어감 — 기다림 · 다시 시도 중(3번 전). 데스크 · 넣지 않음 · 끝은 아님 */
const holdPending = (r: ActRequestRaw): boolean =>
  !!(r.entry || r.auto) && (!r.entry || (r.entry.status === "failed" && (r.entry.attempts | 0) < 3));

/** 승인된 홀딩 기간(회원마다) — 회원이 고른 기간(2026-12-16), 옛 신청은 승인한 날부터(브로제이 로봇과 같은 셈) */
export function holdSpans(requests: readonly ActRequestRaw[]): Map<string, HoldSpan[]> {
  const out = new Map<string, HoldSpan[]>();
  for (const r of requests) {
    if (r.status !== "approved" || (r.type !== "hold" && r.type !== "postpone")) continue;
    if (!r.processed_at || !r.days || r.days < 1) continue;
    const start = r.start ?? kstDay(r.processed_at);
    const list = out.get(r.user_id) ?? [];
    const at = r.entry?.status === "done" && r.entry.entered_at ? r.entry.entered_at : r.processed_at;
    list.push({ start, end: r.end ?? addDays(start, r.days - 1), at, pending: holdPending(r) });
    out.set(r.user_id, list);
  }
  return out;
}

/** "수강권 ~12/31(15일 남음) · 홀딩 중 ~12/30 · 락카 ~3/22" — 알 수 있는 것만 */
export function nowLine(p: ActPerson | null | undefined, spans: readonly Pick<HoldSpan, "start" | "end">[], today: string): string | null {
  const parts: string[] = [];
  const end = p?.membership_end?.slice(0, 10) ?? null;
  if (end) {
    const left = daysBetween(today, end);
    parts.push(left < 0 ? `수강권 끝남(${shortDay(end, today)})` : left === 0 ? "수강권 오늘까지" : `수강권 ~${shortDay(end, today)}(${left}일 남음)`);
  }
  const holding = spans.find((s) => s.start <= today && today <= s.end);
  if (holding) parts.push(`홀딩 중 ~${shortDay(holding.end, today)}`);
  else {
    const next = spans.filter((s) => s.start > today).sort((a, b) => (a.start < b.start ? -1 : 1))[0];
    if (next) parts.push(`홀딩 예정 ${shortDay(next.start, today)}~`);
  }
  const lk = p?.locker_end?.slice(0, 10);
  if (lk && lk >= today) parts.push(`락카 ~${shortDay(lk, today)}`);
  const sw = p?.sportswear_end?.slice(0, 10);
  if (sw && sw >= today) parts.push(`운동복 ~${shortDay(sw, today)}`);
  return parts.length ? parts.join(" · ") : null;
}

// ── 줄 만들기 ───────────────────────────────────────────────────────

interface Ctx {
  settings: ActSettings;
  people: Record<string, ActPerson>;
  spans: Map<string, HoldSpan[]>;
  today: string;
}

const short = (s: string | null | undefined) => (s ?? "").replace("153복싱짐 ", "");
/** 로봇 기록 글 — 사람이 읽을 한 줄(Playwright 시간 초과 → 「브로제이 화면에서 … 못 찾아 멈췄어요」 · brojNoteText) */
const clean = brojNoteText;

function who(ctx: Ctx, userId: string | null, fallbackName?: string | null, fallbackTail?: string | null) {
  const p = userId ? ctx.people[userId] : undefined;
  const n = requestNameLine(p ? { name: p.name, nickname: p.nickname } : null, fallbackName);
  return { name: n.main, sub: n.sub, tail: p?.tail || fallbackTail || null, person: p ?? null };
}

const ORDER_OK: Record<Exclude<BrojAction, "skip">, string> = {
  retry: "다음 회차에 다시 넣어요",
  refund_ok: "다음 회차에 브로제이 환불을 기록해요",
  refund_desk: "환불 끝으로 바꿨어요",
};
const ORDER_LABEL: Record<Exclude<BrojAction, "skip">, string> = {
  retry: "다시 시도",
  refund_ok: "브로제이 환불 진행",
  refund_desk: "데스크가 환불했어요",
};
const HOLD_OK: Record<Exclude<BrojHoldAction, "skip">, string> = {
  retry: "다음 회차에 다시 넣어요",
  resolve: "브로제이 홀딩 끝으로 바꿨어요",
};
const HOLD_LABEL: Record<Exclude<BrojHoldAction, "skip">, string> = {
  retry: "다시 시도",
  resolve: "데스크가 넣었어요",
};

const isCanceled = (status: string) => status === "canceled" || status === "refunded";

/** 결제 안 된 결제 줄의 이름 — paid · 취소가 아닌 것 */
const UNPAID_LABEL: Record<string, string> = { sent: "결제 대기", created: "결제 대기", failed: "결제 안 됨", destroyed: "링크 폐기" };

/** 앱 결제 한 줄 */
export function payRow(o: ActOrderRaw, ctx: Ctx): ActRow {
  const s = ctx.settings;
  const w = who(ctx, o.user_id);
  const canceled = isCanceled(o.status);
  // 결제 완료 · 취소가 아닌 줄(결제 링크만 · 결제 안 됨 · 링크 폐기)은 숨긴다 — 합계에도 안 들어간다
  const hidden = o.status !== "paid" && !canceled;
  const unpaidLabel = UNPAID_LABEL[o.status] ?? o.status;
  const amount = Number(o.amount ?? 0);
  const mileage = Number(o.mileage ?? 0);
  const listPrice = Number(o.list_price ?? o.amount ?? 0);
  const items = o.items.map((i) =>
    itemLine({ kind: i.kind, productName: i.product ?? "", months: i.months, amount: Number(i.amount ?? 0), startDate: i.start, endDate: i.end, reverted: i.reverted }),
  );
  const meta = [
    mileage > 0 ? `마일리지 ${won(mileage)} 사용` : "",
    listPrice > amount + mileage ? `정가 ${won(listPrice)}` : "",
    [o.card ?? "", o.appr ? `승인 ${o.appr}` : ""].filter(Boolean).join(" "),
    o.other_payer ? "보호자 결제" : "",
  ].filter(Boolean).join(" · ");

  let broj: ActRow["broj"] = null;
  let brojStep: ActStep | null = null;
  let badge: ActRow["badge"];
  let todo: ActTodo | null = null;
  const buttons: ActButton[] = [];

  if (hidden) {
    badge = { label: unpaidLabel, tone: "muted" };
  } else if (!s.branch || o.branch !== s.branch) {
    broj = { label: "브로제이 자동 입력 지점이 아니에요 · 데스크가 넣어요", tone: "muted" };
    brojStep = { label: "데스크", state: "skip" };
    badge = canceled ? { label: "취소", tone: "muted" } : { label: "결제 완료", tone: "ok" };
  } else if (!o.entry && !o.backfill && (!o.paid_at || (!!s.go_live_at && o.paid_at < s.go_live_at))) {
    // 12/08 자동 입력 전 결제 — 대표님 · 데스크가 브로제이에 손으로 넣었다(앱에 기록 없음)
    broj = canceled ? null : { label: "자동 입력 전 결제 · 그때는 데스크가 브로제이에 넣었어요", tone: "muted" };
    brojStep = canceled ? null : { label: "데스크", state: "skip" };
    badge = canceled ? { label: "취소", tone: "muted" } : { label: "결제 완료", tone: "ok" };
  } else {
    const v = brojRowView(
      {
        order_id: o.id,
        paid_at: o.paid_at,
        order_status: o.status,
        product: o.product,
        amount: o.amount,
        name: "",
        tail: "",
        backfill: o.backfill,
        applied: o.applied,
        entry: o.entry,
      },
      s.refund_mode ?? "confirm",
    );
    const e = o.entry;
    broj = { label: canceled || v.label.includes("브로제이") ? v.label : `브로제이 입력 · ${v.label}`, tone: v.tone, note: v.note };
    if (canceled) {
      if (!e || e.status !== "done") {
        // 브로제이에 넣기 전 취소(데스크 확인 · 실패 중 취소 포함) — 환불 기록 할 일 없음.
        // 건너뜀(데스크가 넣어 둔 것)은 로봇이 환불을 기록하지 않는다 — 「브로제이」 칸 brojCounts 와 같은 셈.
        badge = { label: "취소", tone: "muted" };
        broj =
          e?.status === "skipped"
            ? { label: "앱 결제 취소 · 브로제이(데스크가 넣은 것) 환불 기록은 데스크가 해요", tone: "warn", note: v.note }
            : { label: "앱 결제 취소 · 브로제이에 넣기 전이라 할 일 없음", tone: "muted" };
      } else {
        const r = e.refund_status;
        const state: StepState = r === "done" ? "done" : r === "approved" || r === "failed" ? "now" : "bad";
        brojStep = { label: "브로제이 환불", state };
        if (state === "done") badge = { label: "취소 · 환불 기록 끝", tone: "muted" };
        else if (state === "now") badge = { label: "환불 기록 대기", tone: "wait" };
        else {
          badge = { label: "환불 확인 필요", tone: "bad" };
          todo = "refund";
        }
      }
    } else if (!e) {
      brojStep = { label: "브로제이", state: "now" };
      badge = o.applied ? { label: "브로제이 대기", tone: "wait" } : { label: "결제 반영 중", tone: "wait" };
    } else if (e.status === "done" || e.status === "skipped") {
      brojStep = { label: "브로제이", state: "done" };
      badge = { label: "끝", tone: "ok" };
    } else if (e.status === "desk" || (e.attempts | 0) >= 3) {
      brojStep = { label: "브로제이", state: "bad" };
      badge = { label: "확인 필요", tone: "bad" };
      todo = "broj";
      buttons.push({ type: "order_resolve", label: "데스크가 넣었어요", ok: "브로제이 입력 끝으로 바꿨어요" });
    } else {
      brojStep = { label: "브로제이", state: "now" };
      badge = { label: "다시 시도 중", tone: "warn" };
    }
    for (const a of v.actions) {
      if (a === "skip") continue; // 건너뛰기는 「브로제이」 칸에서만
      if (canceled && (!e || e.status !== "done")) continue; // 넣기 전 취소 — 누를 것 없음
      buttons.push({ type: "order", action: a, label: ORDER_LABEL[a], ok: ORDER_OK[a] });
    }
  }

  const steps: ActStep[] = hidden
    ? [{ label: unpaidLabel, state: "skip" }]
    : [{ label: "결제", state: "done" }];
  if (canceled) steps.push({ label: "취소", state: "skip" });
  if (brojStep) steps.push(brojStep);

  const at = o.paid_at ?? o.created_at;
  return {
    key: `pay:${o.id}`,
    kind: "pay",
    id: o.id,
    userId: o.user_id,
    name: w.name,
    sub: w.sub,
    tail: w.tail,
    branch: o.branch ?? "",
    at,
    title: o.product ?? "앱 결제",
    amount,
    struck: canceled,
    mileage: hidden || canceled ? 0 : mileage,
    days: null,
    decided: null,
    lines: [...items, meta].filter(Boolean),
    when: `${appPayWhen(at)} ${hidden ? "링크 만듦" : "결제"}`,
    steps,
    badge,
    broj,
    now: nowLine(w.person, ctx.spans.get(o.user_id) ?? [], ctx.today),
    todo,
    buttons,
    hidden,
  };
}

/** 수강권 신청 한 줄(홀딩 · 연기 · 양도 · 환불 · 수험표) */
export function requestRow(r: ActRequestRaw, ctx: Ctx): ActRow {
  const s = ctx.settings;
  const w = who(ctx, r.user_id, r.request_name);
  const pending = r.status === "pending";
  const approved = r.status === "approved";
  const rejected = r.status === "rejected";
  const isHold = r.type === "hold" || r.type === "postpone";
  const isExam = r.type === "exam";
  const kind: ActKind = isHold ? "hold" : r.type === "refund" ? "refund" : r.type === "transfer" ? "transfer" : isExam ? "exam" : "refund";
  const doneWord = isExam ? "확인" : "승인";
  const processed = r.processed_at
    ? ` · ${brojAt(r.processed_at)} ${approved ? doneWord : "반려"}${r.processed_by ? `(${r.processed_by})` : ""}`
    : "";
  const when = `${appPayWhen(r.created_at)} ${isExam ? "올림" : "신청"}${processed}`;
  const decision: ActStep = { label: rejected ? "반려" : doneWord, state: pending ? "now" : approved ? "done" : "bad" };
  const steps: ActStep[] = [{ label: isExam ? "올림" : "신청", state: "done" }, decision];
  const lines: string[] = [];
  const buttons: ActButton[] = [];
  let broj: ActRow["broj"] = null;
  let todo: ActTodo | null = pending ? "approve" : null;
  let badge: ActRow["badge"] = pending
    ? { label: isExam ? "확인 기다림" : "승인 기다림", tone: "warn" }
    : rejected
      ? { label: "반려", tone: "muted" }
      : { label: doneWord, tone: "ok" };
  if (pending) buttons.push({ type: "approve", label: isExam ? "위 카드에서 확인 · 반려" : "위 카드에서 승인 · 반려" });

  let title: string;
  let amount: number | null = null;
  if (isHold) {
    title = `${brojHoldKind({ type: r.type, kind: r.kind })} ${r.days ?? "-"}일`;
    // 회원이 고른 기간(2026-12-16 · 승인이 늦으면 승인할 때 승인한 날로 밀려 저장) — 옛 신청은 승인한 날부터
    const start = r.start ?? (approved && r.processed_at ? kstDay(r.processed_at) : null);
    const range = brojHoldRange(start, r.days);
    if (range) lines.push(pending ? `희망 기간 ${range}` : r.start ? `홀딩 ${range}` : `홀딩 ${range} (승인한 날부터)`);
    if (pending && r.start && r.start < ctx.today && r.days) lines.push(`시작일이 지나 승인하면 오늘부터 ${r.days}일로 들어가요`);
    if (pending) {
      steps.push({ label: "브로제이", state: "wait" });
      if (s.branch && r.branch === s.branch && s.hold_enabled) broj = { label: "승인하면 클로드가 브로제이에도 홀딩을 넣어요", tone: "muted" };
    } else if (rejected) {
      steps.push({ label: "브로제이", state: "skip" });
    } else if (r.entry || r.auto) {
      const v = brojHoldView({
        request_id: r.id,
        approved_at: r.processed_at,
        type: r.type,
        kind: r.kind,
        days: r.days,
        start,
        name: "",
        tail: "",
        entry: r.entry,
      });
      broj = { label: v.label.includes("브로제이") ? v.label : `브로제이 홀딩 · ${v.label}`, tone: v.tone, note: v.note };
      const e = r.entry;
      if (!e) {
        steps.push({ label: "브로제이", state: "now" });
        badge = { label: "브로제이 대기", tone: "wait" };
      } else if (e.status === "done") {
        steps.push({ label: "브로제이", state: "done" });
        badge = { label: "끝", tone: "ok" };
      } else if (e.status === "skipped") {
        steps.push({ label: "브로제이", state: "skip" });
        badge = { label: "승인 · 브로제이 안 넣음", tone: "muted" };
      } else if (e.status === "desk" || (e.attempts | 0) >= 3) {
        steps.push({ label: "브로제이", state: "bad" });
        badge = { label: "확인 필요", tone: "bad" };
        todo = "broj";
        for (const a of v.actions) {
          if (a === "skip") continue; // 넣지 않기는 「브로제이」 칸에서만
          buttons.push({ type: "hold", action: a, label: HOLD_LABEL[a], ok: HOLD_OK[a] });
        }
        // 데스크가 넣었어요 먼저
        buttons.sort((a, b) => (a.type === "hold" && a.action === "resolve" ? -1 : b.type === "hold" && b.action === "resolve" ? 1 : 0));
      } else {
        steps.push({ label: "브로제이", state: "now" });
        badge = { label: "다시 시도 중", tone: "warn" };
      }
    } else if (s.branch && r.branch === s.branch) {
      const afterStart = !!r.processed_at && !!s.hold_since && r.processed_at >= s.hold_since;
      broj = afterStart
        ? { label: "홀딩 자동 입력이 꺼져 있을 때 승인 · 브로제이는 데스크가 넣어요", tone: "warn" }
        : { label: "자동 입력 전 승인 · 그때는 데스크가 브로제이에 넣었어요", tone: "muted" };
      steps.push({ label: "데스크", state: "skip" });
    } else {
      broj = { label: "브로제이(다짐)는 데스크가 넣어요", tone: "muted" };
      steps.push({ label: "데스크", state: "skip" });
    }
  } else if (r.type === "refund") {
    title = "환불 신청";
    if (r.est_refund != null) {
      amount = Number(r.est_refund);
      lines.push(`예상 환불액 ${won(amount)}${r.payment_total ? ` · 결제 ${won(Number(r.payment_total))}` : ""}`);
    }
    steps.push({ label: "정산", state: approved ? "skip" : rejected ? "skip" : "wait" });
    if (approved) broj = { label: "실제 환불(카드 취소 · 계좌)은 데스크가 해요", tone: "muted" };
  } else if (r.type === "transfer") {
    title = `양도${r.transferee ? ` → ${r.transferee}` : ""}`;
    steps.push({ label: "명의 이전", state: approved ? "skip" : rejected ? "skip" : "wait" });
    if (approved) broj = { label: "명의 이전 · 수수료는 데스크가 해요", tone: "muted" };
  } else if (isExam) {
    title = "수험생 할인 수험표";
  } else {
    title = r.type;
  }

  return {
    key: `req:${r.id}`,
    kind,
    id: r.id,
    userId: r.user_id,
    name: w.name,
    sub: w.sub,
    tail: w.tail,
    branch: r.branch ?? "",
    at: r.created_at,
    title,
    amount,
    struck: false,
    mileage: 0,
    days: isHold ? r.days : null,
    decided: pending ? "pending" : approved ? "approved" : rejected ? "rejected" : null,
    lines,
    when,
    steps,
    badge,
    broj,
    now: nowLine(w.person, ctx.spans.get(r.user_id) ?? [], ctx.today),
    todo,
    buttons,
    hidden: false,
  };
}

/** 진흥회 명단 한 줄 — 처리는 진흥회 카드(KwsaRosterCard)에서 */
export function kwsaRow(k: ActKwsaRaw, ctx: Ctx): ActRow {
  const w = who(ctx, k.user_id, k.name, k.tail);
  const b = k.broj_status;
  const tries = Math.max(0, (k.broj_attempts ?? 0) | 0);
  // 실패 3번 전에는 로봇이 다시 넣는다(진흥회 카드 rosterTodo 도 그때는 세지 않는다)
  const retrying = b === "failed" && tries < 3;
  const brojState: StepState = b === "done" || b === "skipped" ? "done" : retrying ? "now" : b === "desk" || b === "failed" ? "bad" : "now";
  const l = k.link_status;
  const linkState: StepState = l === "sent" ? "done" : l === "failed" ? "bad" : l === "queued" ? "now" : l === "cancelled" ? "skip" : "wait";
  const broj: ActRow["broj"] =
    b === "done"
      ? { label: `브로제이 3개월 등록 끝${k.broj_entered_at ? ` · ${brojAt(k.broj_entered_at)}` : ""}`, tone: "ok", note: clean(k.broj_note) }
      : b === "skipped"
        ? { label: "브로제이에 이미 있어서 건너뜀", tone: "muted", note: clean(k.broj_note) }
        : retrying
          ? { label: `브로제이 등록 다시 시도 중 (${tries}/3)`, tone: "warn", note: clean(k.broj_note) }
          : b === "desk" || b === "failed"
            ? { label: "브로제이 등록 · 진흥회 카드에서 확인해 주세요", tone: "warn", note: clean(k.broj_note) }
            : { label: "브로제이 3개월 등록 대기", tone: "wait" };
  const badge: ActRow["badge"] =
    brojState === "done" && linkState === "done"
      ? { label: "끝", tone: "ok" }
      : brojState === "bad" || linkState === "bad"
        ? { label: "확인 필요", tone: "warn" }
        : { label: "진행 중", tone: "wait" };
  const start = k.start_date?.slice(0, 10) ?? null;
  return {
    key: `kwsa:${k.campaign}:${k.tail ?? ""}:${k.created_at}`,
    kind: "kwsa",
    id: `${k.campaign}:${k.created_at}`,
    userId: k.user_id,
    name: w.name,
    sub: w.sub,
    tail: w.tail,
    branch: "153복싱짐 선릉역점",
    at: k.created_at,
    title: "생활건강체육진흥회 3개월",
    amount: null,
    struck: false,
    mileage: 0,
    days: null,
    decided: null,
    lines: start ? [`프로그램 ${shortDay(start, ctx.today)}~${shortDay(monthsEnd(start, 3), ctx.today)}`] : [],
    when: `${appPayWhen(k.created_at)} 명단${k.link_sent_at ? ` · ${brojAt(k.link_sent_at)} 가입 문자` : ""}`,
    steps: [
      { label: "명단", state: "done" },
      { label: "브로제이", state: brojState },
      { label: "가입 문자", state: linkState },
    ],
    badge,
    broj,
    now: k.user_id ? nowLine(w.person, ctx.spans.get(k.user_id) ?? [], ctx.today) : null,
    todo: null,
    buttons: [],
    hidden: false,
  };
}

/** 네이버 예약 결제 손님 한 줄 — 「맞아요」는 네이버 결제 확인 카드(NaverPayClaimsCard)에서 */
export function naverRow(n: ActNaverRaw, ctx: Ctx): ActRow {
  const w = who(ctx, n.user_id, n.booker, n.tail);
  const st = n.status;
  const check: ActStep =
    st === "waiting"
      ? { label: "확인", state: "now" }
      : st === "matched"
        ? { label: "확인", state: "done" }
        : st === "rejected"
          ? { label: "못 찾음", state: "bad" }
          : { label: "취소", state: "skip" };
  const b = n.broj_status;
  const brojState: StepState | null =
    st !== "matched" ? null : b === "done" || b === "skipped" ? "done" : b === "desk" || b === "failed" ? "bad" : "now";
  const steps: ActStep[] = [{ label: "신청", state: "done" }, check];
  if (brojState) steps.push({ label: "브로제이", state: brojState });
  const t = naverTodo([{ status: st as NaverClaimAdmin["status"], broj_status: b as NaverClaimAdmin["broj_status"] }]);
  const badge: ActRow["badge"] =
    st === "waiting"
      ? { label: "확인 기다림", tone: "warn" }
      : st === "rejected"
        ? { label: "못 찾음", tone: "muted" }
        : st === "cancelled"
          ? { label: "취소", tone: "muted" }
          : brojState === "done"
            ? { label: "끝", tone: "ok" }
            : brojState === "bad"
              ? { label: "확인 필요", tone: "bad" }
              : { label: "브로제이 대기", tone: "wait" };
  const broj: ActRow["broj"] =
    brojState === "done"
      ? { label: `브로제이 입력 끝${n.broj_entered_at ? ` · ${brojAt(n.broj_entered_at)}` : ""}`, tone: "ok", note: clean(n.broj_note) }
      : brojState === "bad"
        ? { label: "브로제이 · 네이버 결제 확인 카드에서 처리해 주세요", tone: "bad", note: clean(n.broj_note) }
        : brojState === "now"
          ? { label: "브로제이 입력 대기", tone: "wait" }
          : null;
  const lines: string[] = [];
  if (n.paid_on) lines.push(`네이버 결제 ${shortDay(n.paid_on, ctx.today)}`);
  if (n.membership_start && n.membership_end) {
    lines.push(`수강권 ${shortDay(n.membership_start, ctx.today)}~${shortDay(n.membership_end, ctx.today)}`);
  }
  return {
    key: `naver:${n.id}`,
    kind: "naver",
    id: n.id,
    userId: n.user_id,
    name: w.name,
    sub: w.sub,
    tail: w.tail,
    branch: n.branch ?? "",
    at: n.created_at,
    title: `네이버 결제 · ${n.product ?? "수강권"}`,
    amount: n.amount != null ? Number(n.amount) : null,
    struck: st === "cancelled" || st === "rejected",
    mileage: 0,
    days: null,
    decided: null,
    lines,
    when: `${appPayWhen(n.created_at)} 신청${n.resolved_at ? ` · ${brojAt(n.resolved_at)} ${st === "matched" ? "확인" : st === "rejected" ? "못 찾음" : "처리"}` : ""}`,
    steps,
    badge,
    broj,
    now: n.user_id ? nowLine(w.person, ctx.spans.get(n.user_id) ?? [], ctx.today) : null,
    todo: t.total > 0 ? "naver" : null,
    buttons: [],
    hidden: false,
  };
}

/** 전부 한 목록으로 — 최근 것 먼저 */
export function buildActivity(raw: ActBoardRaw, nowMs: number = Date.now()): ActRow[] {
  const ctx: Ctx = {
    settings: raw.settings ?? { branch: null, enabled: null, go_live_at: null, hold_enabled: null, hold_since: null, refund_mode: null },
    people: raw.people ?? {},
    spans: holdSpans(raw.requests ?? []),
    today: kstTodayOf(nowMs),
  };
  const rows: ActRow[] = [
    ...(raw.orders ?? []).map((o) => payRow(o, ctx)),
    ...(raw.requests ?? []).map((r) => requestRow(r, ctx)),
    ...(raw.kwsa ?? []).map((k) => kwsaRow(k, ctx)),
    ...(raw.naver ?? []).map((n) => naverRow(n, ctx)),
  ];
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

// ── 고르기 · 숫자 ────────────────────────────────────────────────────

export interface ActFilter {
  tab: ActTab;
  period: AppPayPeriod;
  /** "all" 또는 지점 이름 */
  branch: string;
  q: string;
  /** 결제 대기(링크만) · 링크 폐기도 */
  showHidden: boolean;
}

/** 기간 · 지점 · 찾기 — 탭과 결제 대기는 빼고 */
export function scopeRows(rows: readonly ActRow[], f: Omit<ActFilter, "tab" | "showHidden">, nowMs: number = Date.now()): ActRow[] {
  const from = appPayFrom(f.period, nowMs);
  const to = appPayTo(f.period, nowMs);
  const fromMs = from ? Date.parse(from) : null;
  const toMs = to ? Date.parse(to) : null;
  const q = f.q.trim().toLowerCase().replace(/\s+/g, "");
  return rows.filter((r) => {
    const t = Date.parse(r.at);
    if (fromMs != null && t < fromMs) return false;
    if (toMs != null && t >= toMs) return false;
    if (f.branch !== "all" && r.branch !== f.branch) return false;
    if (q) {
      const hay = `${r.name}${r.sub ?? ""}${r.tail ?? ""}${r.title}`.toLowerCase().replace(/\s+/g, "");
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** 탭 · 결제 대기 */
export function tabRows(rows: readonly ActRow[], tab: ActTab, showHidden: boolean): ActRow[] {
  return rows.filter((r) => (showHidden || !r.hidden) && (tab === "all" || TAB_OF[r.kind] === tab));
}

/** 탭마다 줄 수(결제 대기 빼고) */
export function tabCounts(rows: readonly ActRow[]): Record<ActTab, number> {
  const c: Record<ActTab, number> = { all: 0, pay: 0, hold: 0, refund: 0, kwsa: 0, etc: 0 };
  for (const r of rows) {
    if (r.hidden) continue;
    c.all++;
    c[TAB_OF[r.kind]]++;
  }
  return c;
}

export interface ActSums {
  pay: { paidCount: number; paidAmount: number; members: number; mileage: number; canceledCount: number; canceledAmount: number; hiddenCount: number };
  hold: { count: number; approved: number; pending: number; rejected: number; days: number };
  refund: { count: number; pending: number; approved: number; transfer: number };
  kwsa: { count: number; brojDone: number; linkSent: number };
  etc: { exam: number; naver: number };
  /** 브로제이로 가는 줄(자동 입력 대상) — 끝 · 대기 · 손이 필요 */
  broj: { done: number; waiting: number; check: number };
}

export function sumActivity(rows: readonly ActRow[]): ActSums {
  const s: ActSums = {
    pay: { paidCount: 0, paidAmount: 0, members: 0, mileage: 0, canceledCount: 0, canceledAmount: 0, hiddenCount: 0 },
    hold: { count: 0, approved: 0, pending: 0, rejected: 0, days: 0 },
    refund: { count: 0, pending: 0, approved: 0, transfer: 0 },
    kwsa: { count: 0, brojDone: 0, linkSent: 0 },
    etc: { exam: 0, naver: 0 },
    broj: { done: 0, waiting: 0, check: 0 },
  };
  const payers = new Set<string>();
  for (const r of rows) {
    if (r.kind === "pay") {
      if (r.hidden) {
        s.pay.hiddenCount++;
        continue;
      }
      if (r.struck) {
        s.pay.canceledCount++;
        s.pay.canceledAmount += r.amount ?? 0;
      } else {
        s.pay.paidCount++;
        s.pay.paidAmount += r.amount ?? 0;
        s.pay.mileage += r.mileage;
        if (r.userId) payers.add(r.userId);
      }
    } else if (r.kind === "hold") {
      s.hold.count++;
      if (r.decided === "pending") s.hold.pending++;
      else if (r.decided === "rejected") s.hold.rejected++;
      else if (r.decided === "approved") {
        s.hold.approved++;
        s.hold.days += r.days ?? 0;
      }
    } else if (r.kind === "refund" || r.kind === "transfer") {
      s.refund.count++;
      if (r.kind === "transfer") s.refund.transfer++;
      if (r.decided === "pending") s.refund.pending++;
      else if (r.decided === "approved") s.refund.approved++;
    } else if (r.kind === "kwsa") {
      s.kwsa.count++;
      if (r.steps[1]?.state === "done") s.kwsa.brojDone++;
      if (r.steps[2]?.state === "done") s.kwsa.linkSent++;
    } else if (r.kind === "exam") s.etc.exam++;
    else if (r.kind === "naver") s.etc.naver++;

    const b = brojStepOf(r);
    if (b === "done") s.broj.done++;
    else if (b === "now") s.broj.waiting++;
    else if (b === "bad") s.broj.check++;
  }
  s.pay.members = payers.size;
  return s;
}

/** 줄의 브로제이 단계 상태(없으면 null) — 「데스크」 · 취소 줄은 skip */
export function brojStepOf(r: ActRow): StepState | null {
  const st = r.steps.find((x) => x.label === "브로제이" || x.label === "브로제이 환불");
  return st ? st.state : null;
}

export interface ActTodoCount {
  approve: number;
  naver: number;
  broj: number;
  refund: number;
  /** 진흥회 카드가 센 수(화면이 rosterTodo 로 넣는다) */
  kwsa: number;
  total: number;
}

/**
 * 지금 할 일 — 기간 · 지점 · 찾기와 상관없이 전부에서 센다.
 * extra: 진흥회 카드(rosterTodo) · 네이버 카드(naverTodo) 가 자기 목록으로 센 수 — 주면 그 수를 쓴다(카드와 같은 숫자).
 */
export function todoCount(rows: readonly ActRow[], extra: { kwsa?: number; naver?: number } = {}): ActTodoCount {
  const c = { approve: 0, naver: 0, broj: 0, refund: 0, kwsa: extra.kwsa ?? 0, total: 0 };
  for (const r of rows) {
    if (r.todo === "approve") c.approve++;
    else if (r.todo === "naver") c.naver++;
    else if (r.todo === "broj") c.broj++;
    else if (r.todo === "refund") c.refund++;
  }
  if (extra.naver != null) c.naver = extra.naver;
  c.total = c.approve + c.naver + c.broj + c.refund + c.kwsa;
  return c;
}

/** "승인 1 · 브로제이 확인 2" — 0 은 뺀다 */
export function todoLine(c: ActTodoCount): string {
  return [
    c.approve ? `승인 기다림 ${c.approve}` : "",
    c.naver ? `네이버 결제 확인 ${c.naver}` : "",
    c.kwsa ? `진흥회 ${c.kwsa}` : "",
    c.broj ? `브로제이 확인 ${c.broj}` : "",
    c.refund ? `환불 확인 ${c.refund}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

// ── 2단계: 브로제이 실제 상태 (153OS 스냅숏 · Edge os-crm broj_state · 2026-12-16 대표님 「진행하자」) ──

/** os-crm broj_state 가 돌려주는 회원 한 명 — 번호 없음 */
export interface ActBrojState {
  branch: string;
  /** 브로제이(153OS 스냅숏)에 그 번호 고객이 없음 */
  missing?: boolean;
  end?: string | null;
  status?: string | null;
  /** ACTIVE · HOLDING · SOON_ACTIVE · SOON_INACTIVE · INACTIVE · UNREGISTERED */
  hold?: string | null;
  hold_start?: string | null;
  hold_end?: string | null;
  last_visit?: string | null;
  /** 홀딩 상태를 브로제이에서 확인한 시각(153OS 수강권 확인) */
  checked_at?: string | null;
  updated_at?: string | null;
}

/** 브로제이 수강권 상태 이름 */
export const BROJ_HOLD_STATUS: Record<string, string> = {
  ACTIVE: "이용 중",
  HOLDING: "홀딩 중",
  SOON_ACTIVE: "시작 전",
  SOON_INACTIVE: "곧 끝남",
  INACTIVE: "끝남",
  UNREGISTERED: "수강권 없음",
};

export interface BrojNowView {
  line: string;
  /** 앱과 다른 곳 — 있으면 주황 */
  warn: string | null;
}

/** 회원마다 — 브로제이에 넣는 중인 일이 있나 · 브로제이에 마지막으로 들어갔어야 하는 때 */
export interface BrojMark {
  /** 로봇이 아직 넣는 중(줄의 브로제이 단계가 「진행 중」) — 날짜가 달라도 이상한 게 아니다 */
  pending: boolean;
  /** 로봇이 넣은 시각(데스크 몫이면 앱에서 바뀐 시각) 중 가장 늦은 것 — 브로제이를 이 뒤에 읽어야 날짜를 맞춰 볼 수 있다 */
  lastAt: string | null;
}

const later = (a: string | null, b: string | null | undefined): string | null =>
  !b ? a : !a || Date.parse(b) > Date.parse(a) ? b : a;

/** 앱 현황 줄 · 자료로 회원마다 BrojMark — 수강권 끝 날짜를 바꾸는 것만(결제 · 홀딩 · 연기 · 진흥회 · 네이버) */
export function brojMarks(
  raw: Pick<ActBoardRaw, "orders" | "requests" | "kwsa" | "naver">,
  rows: readonly ActRow[],
): Map<string, BrojMark> {
  const out = new Map<string, BrojMark>();
  const get = (uid: string): BrojMark => {
    const m = out.get(uid) ?? { pending: false, lastAt: null };
    out.set(uid, m);
    return m;
  };
  const bump = (uid: string | null | undefined, at: string | null | undefined) => {
    if (uid && at) get(uid).lastAt = later(get(uid).lastAt, at);
  };
  for (const r of rows) if (!r.hidden && r.userId && brojStepOf(r) === "now") get(r.userId).pending = true;
  for (const o of raw.orders) {
    if (o.status !== "paid" && o.status !== "canceled" && o.status !== "refunded") continue;
    const e = o.entry;
    bump(o.user_id, e?.status === "done" && e.entered_at ? e.entered_at : o.paid_at ?? o.created_at);
    bump(o.user_id, e?.cancel_noticed_at);
    bump(o.user_id, e?.refund_done_at);
  }
  for (const r of raw.requests) {
    if (r.status !== "approved" || !r.processed_at || (r.type !== "hold" && r.type !== "postpone")) continue;
    bump(r.user_id, r.entry?.status === "done" && r.entry.entered_at ? r.entry.entered_at : r.processed_at);
  }
  for (const k of raw.kwsa) bump(k.user_id, k.broj_entered_at);
  for (const n of raw.naver) bump(n.user_id, n.broj_entered_at ?? (n.status === "matched" ? n.resolved_at : null));
  return out;
}

/**
 * 「브로제이 지금」 한 줄 — "홀딩 중 12/16~12/30 · 끝 27.3.15 (12/16 오후 9:20 확인)".
 * 브로제이 스냅숏은 두 때에 읽는다: 끝 날짜 = updated_at(고객 목록 · 자주) · 홀딩 상태 = checked_at(수강권 확인 · 하루 한 번쯤).
 * 앱과 다르면 warn — 그 때 브로제이를 다시 읽은 뒤에도 다를 때만(넣는 중 · 다시 읽기 전이면 한 줄 안내만):
 *   ① 앱 수강권 끝 ≠ 브로제이 끝 ② 오늘 걸친 승인 홀딩이 있는데 브로제이가 홀딩 중이 아님 ③ 브로제이에 고객이 없음.
 */
export function brojNowView(
  st: ActBrojState,
  p: ActPerson | null | undefined,
  spans: readonly HoldSpan[],
  today: string,
  mark?: BrojMark,
): BrojNowView {
  if (st.missing) return { line: "브로제이에서 이 번호 고객을 못 찾았어요", warn: "브로제이 고객 없음(번호가 다를 수 있어요)" };
  const read = st.updated_at ?? st.checked_at ?? null;
  const checked = st.checked_at ?? null;
  const parts: string[] = [];
  if (st.hold === "HOLDING" && st.hold_start && st.hold_end) {
    parts.push(`홀딩 중 ${shortDay(st.hold_start, today)}~${shortDay(st.hold_end, today)}`);
  } else {
    parts.push(BROJ_HOLD_STATUS[st.hold ?? ""] ?? (st.status?.trim() || "상태 모름"));
  }
  if (st.end) parts.push(`끝 ${shortDay(st.end, today)}`);
  const warns: string[] = [];
  const appEnd = p?.membership_end?.slice(0, 10) ?? null;
  const bEnd = st.end?.slice(0, 10) ?? null;
  if (appEnd && bEnd && appEnd !== bEnd) {
    const a = `앱 끝 ${shortDay(appEnd, today)}`;
    if (mark?.pending) parts.push(`${a} — 브로제이에 넣으면 맞춰져요`);
    else if (mark?.lastAt && (!read || Date.parse(read) <= Date.parse(mark.lastAt))) parts.push(`${a} — 다음 확인 때 맞춰져요`);
    else warns.push(`${a} · 브로제이 끝 ${shortDay(bEnd, today)}`);
  }
  const cur = spans.find((s) => s.start <= today && today <= s.end);
  const holdIssue = !!cur && st.hold !== "HOLDING";
  if (cur && holdIssue) {
    if (cur.pending) parts.push("홀딩은 브로제이에 넣는 중");
    else if (!checked || Date.parse(checked) <= Date.parse(cur.at)) parts.push("홀딩은 다음 확인 때 보여요");
    // 데스크가 홀딩 대신 끝 날짜만 늘린 경우 — 회원이 받을 것(끝 날짜)은 같다
    else if (appEnd && appEnd === bEnd) parts.push("홀딩 표시는 없지만 끝 날짜는 앱과 같아요");
    else warns.push("앱에서 승인한 홀딩이 브로제이에 안 보여요");
  }
  // 홀딩이 걸리면 홀딩을 읽은 때, 아니면 끝 날짜를 읽은 때
  const when = holdIssue ? checked ?? read : read;
  return { line: `${parts.join(" · ")}${when ? ` (${brojAt(when)} 확인)` : ""}`, warn: warns.length ? warns.join(" · ") : null };
}

/** 브로제이 실제 상태를 물어볼 회원 — 자동 입력 지점의 보이는 줄 · 최근 것부터 · 300명까지 */
export function brojStateIds(rows: readonly ActRow[], branch: string | null | undefined, max = 300): string[] {
  if (!branch) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.hidden || !r.userId || r.branch !== branch || seen.has(r.userId)) continue;
    seen.add(r.userId);
    out.push(r.userId);
    if (out.length >= max) break;
  }
  return out;
}

export { won };
/** 지점 이름 줄이기 — "선릉역점" */
export const branchShort = short;

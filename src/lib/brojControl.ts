/**
 * 브로제이 연동 컨트롤 — 관리자 「브로제이」 칸 (2026-12-08 대표님 「자동으로 매시간 올라가는걸 마이복서 153에서 통제하고 컨트롤」 ·
 *   「추천대로 하고 둘다 만들어줘」 → 13:21 「이작업은 하루에 두번만진행하자 오전 7시에 한번 저녁 11시에한번」 · 「하루 두 번만」 · 문서 82)
 *   · DB broj_control_get(읽기) · broj_control_set(켜기 · 환불 방식 — 관리자)
 *     · broj_entry_action(다시 시도 · 건너뛰기 · 지난 결제 넣기/빼기 · 환불 진행 · 데스크가 환불함)
 *   · 브로제이 입력은 클로드 예약 작업(대표님 PC 크롬)이 매일 07:12 · 23:12 두 번 깨어나 broj_run_begin 으로 묻고 밀린 것을 모두 넣는다.
 *     주기(15/30/60분) · 「지금 올리기」는 화면에서 뺐다(DB 칸 interval_min · run_requested_at · broj_run_request 는 남아 있지만 안 씀).
 *   · 2026-12-15 홀딩(대표님 「내가 승인하면 브로제이에서도 니가 직접 홀딩 해줘 메모에 이유도 적어주고」): 앱 홀딩 승인 → 로봇이 브로제이
 *     「홀딩하기」(회원이 고른 기간 · 승인이 늦으면 승인한 날부터 · 수강권 + 락커 · 운동복 · 사유 칸) · DB broj_hold_entries · broj_hold_set · broj_hold_action.
 *   · 2026-12-17 양도(대표님 「양도도 가능하게 해주고」 → 「만들기 · 수수료는 데스크」): 앱 양도 승인 → 로봇이 브로제이 「양도하기」
 *     (받는 분은 전화번호로 · 수강권 남은 일수 전부 · 양도 비용 0원 · 수수료는 데스크) · DB broj_transfer_entries · broj_transfer_set · broj_transfer_action.
 */
import { BROJ_RUN_SLOTS, BROJ_RUN_TIMES } from "./brojEntry";

export type BrojRefundMode = "off" | "confirm" | "auto";

/** "매일 07:12 · 23:12" */
export const BROJ_RUN_LABEL = `매일 ${BROJ_RUN_TIMES}`;

export const BROJ_REFUND_MODES: readonly { v: BrojRefundMode; label: string; desc: string }[] = [
  { v: "confirm", label: "관리자 확인 뒤", desc: "취소되면 알려 드려요 · 브로제이 환불은 데스크가 하고 「데스크가 환불했어요」를 눌러요" },
  { v: "auto", label: "자동", desc: "취소되면 누르지 않아도 데스크에 환불을 부탁해요 · 로봇은 아직 환불을 넣지 않아요" },
  { v: "off", label: "끔", desc: "알림만 · 브로제이 환불은 데스크가" },
];

export interface BrojSettings {
  enabled: boolean;
  photo_enabled: boolean;
  /** 화면에서 안 씀(하루 두 번) — DB 에 남은 칸 */
  interval_min: number;
  refund_mode: BrojRefundMode;
  /** 앱 홀딩 승인 → 브로제이 홀딩 (2026-12-15 · 없는 DB 면 undefined) */
  hold_enabled?: boolean;
  hold_since?: string | null;
  /** 앱 양도 승인 → 브로제이 양도 (2026-12-17 · 없는 DB 면 undefined) */
  transfer_enabled?: boolean;
  transfer_since?: string | null;
  branch: string;
  go_live_at: string;
  run_requested_at: string | null;
  run_requested_by: string | null;
  last_run_at: string | null;
  updated_at: string | null;
  updated_by: string | null;
}

export interface BrojEntryFull {
  status: "done" | "skipped" | "desk" | "failed";
  note: string | null;
  attempts: number;
  entered_at: string | null;
  entered_by: string | null;
  customer: string | null;
  cancel_noticed_at: string | null;
  refund_status: "wait" | "approved" | "done" | "desk" | "failed" | null;
  refund_note: string | null;
  refund_attempts: number;
  refund_approved_by: string | null;
  refund_done_at: string | null;
}

export interface BrojOrder {
  order_id: string;
  paid_at: string | null;
  order_status: string;
  product: string | null;
  amount: number | null;
  name: string;
  tail: string;
  backfill: boolean;
  applied: boolean;
  entry: BrojEntryFull | null;
}

export interface BrojPast {
  order_id: string;
  paid_at: string | null;
  product: string | null;
  amount: number | null;
  name: string;
  tail: string;
}

export interface BrojRun {
  kind: "auto" | "manual";
  requested_by: string | null;
  started_at: string;
  finished_at: string | null;
  result: Record<string, unknown>;
  note: string | null;
}

export interface BrojHoldEntry {
  status: "done" | "skipped" | "desk" | "failed";
  note: string | null;
  attempts: number;
  entered_at: string | null;
  entered_by: string | null;
  customer: string | null;
  /** 브로제이와 같게 늘린 앱 락커 · 운동복 끝나는 날 */
  app_rental: { locker_end?: string | null; sportswear_end?: string | null; days?: number } | null;
}

/** 앱에서 승인한 홀딩 한 건 (사유는 안 옴) */
export interface BrojHold {
  request_id: string;
  approved_at: string | null;
  type: string;
  kind: string | null;
  days: number | null;
  /** 브로제이 홀딩 시작일(YYYY-MM-DD) — 회원이 고른 날 · 기간 없는 옛 신청은 승인한 날 */
  start: string | null;
  name: string;
  tail: string;
  entry: BrojHoldEntry | null;
}

export interface BrojControl {
  admin: boolean;
  settings: BrojSettings;
  running: boolean;
  photos: { wait: number; withdraw: number; uploaded: number };
  orders: BrojOrder[];
  past: BrojPast[];
  /** 2026-12-15 — 없는 DB 면 undefined */
  holds?: BrojHold[];
  /** 2026-12-17 — 없는 DB 면 undefined */
  transfers?: BrojTransfer[];
  runs: BrojRun[];
}

export interface BrojTransferEntry {
  status: "done" | "skipped" | "desk" | "failed";
  note: string | null;
  attempts: number;
  entered_at: string | null;
  entered_by: string | null;
  customer: string | null;
}

/** 앱에서 승인한 양도 한 건 (사유는 안 옴 · 받는 분은 이름 · 뒤 4자리만) */
export interface BrojTransfer {
  request_id: string;
  approved_at: string | null;
  name: string;
  tail: string;
  to_name: string | null;
  to_tail: string;
  entry: BrojTransferEntry | null;
}

export type BrojTone = "ok" | "wait" | "warn" | "bad" | "muted";
export type BrojAction = "retry" | "skip" | "refund_ok" | "refund_desk";

export interface BrojRowView {
  label: string;
  tone: BrojTone;
  note?: string;
  actions: BrojAction[];
}

const KST = 9 * 3600_000;

/** 12/8 오후 2:05 */
export function brojAt(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + KST);
  const h = d.getUTCHours();
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${mm}`;
}

/**
 * 로봇 기록 글 → 사람이 읽을 한 줄 (2026-12-16 대표님 「클릭했을때 뭔지 모르겠어」 — 노트북 로봇의 Playwright 오류가 그대로 보였다).
 * 색 글자(ANSI) · 「Call log:」 뒤를 지우고, 「locator.click: Timeout 15000ms exceeded … getByLabel(/결제일/)」 같은 시간 초과는
 * 「브로제이 화면에서 「결제일」 칸을 못 찾아 멈췄어요(시간 초과)」로. 다른 글은 첫 줄만(200자).
 */
export function brojNoteText(s: string | null | undefined): string | undefined {
  // eslint-disable-next-line no-control-regex
  const t = (s ?? "").replace(/\u001b\[[0-9;]*m/g, "").trim();
  if (!t) return undefined;
  const to = /locator\.\w+: Timeout \d+ms exceeded/.exec(t);
  if (to) {
    const label = /getBy(?:Label|Text|Placeholder|Role)\(\s*\/?['"]?([^/'")]+)/.exec(t)?.[1]?.trim();
    const has = /hasText:\s*['"]([^'"]+)['"]/.exec(t)?.[1]?.trim();
    const what = label ? `「${label}」 칸` : has ? (/^\d{4}$/.test(has) ? `번호 뒤 ${has} 고객 줄` : `「${has}」 줄`) : "칸";
    const head = t.slice(0, to.index).replace(/[\s:·]*(?:오류|실패)?[\s:·]*$/, "").trim();
    return `${head ? `${head} · ` : ""}브로제이 화면에서 ${what}을 못 찾아 멈췄어요(시간 초과)`;
  }
  return t.split(/\n\s*Call log:/)[0].split("\n")[0].trim().slice(0, 200) || undefined;
}

const clean = brojNoteText;

/** 한 결제 줄의 브로제이 상태 · 누를 수 있는 단추 */
export function brojRowView(o: BrojOrder, refundMode: BrojRefundMode): BrojRowView {
  const e = o.entry;
  const canceled = o.order_status === "canceled" || o.order_status === "refunded";
  if (!e) {
    if (canceled) return { label: "앱 결제 취소 · 브로제이에 넣기 전이라 할 일 없음", tone: "muted", actions: [] };
    if (!o.applied) return { label: "결제 반영 기다리는 중", tone: "wait", actions: [] };
    return { label: o.backfill ? "지난 결제 · 브로제이 입력 대기" : "브로제이 입력 대기", tone: "wait", actions: ["skip"] };
  }
  if (e.status === "done" && canceled) {
    const r = e.refund_status;
    const note = clean(e.refund_note);
    if (r === "done") return { label: `브로제이 환불 기록 끝${e.refund_done_at ? ` · ${brojAt(e.refund_done_at)}` : ""}`, tone: "ok", note, actions: [] };
    if (r === "approved") return { label: `브로제이 환불 기록 대기${e.refund_approved_by ? ` · ${e.refund_approved_by}` : ""}`, tone: "wait", note, actions: ["refund_desk"] };
    if (r === "desk") return { label: "브로제이 환불 · 데스크 확인 필요", tone: "bad", note, actions: ["refund_ok", "refund_desk"] };
    if (r === "failed") {
      return { label: `브로제이 환불 다시 시도 중 (${Math.max(0, e.refund_attempts | 0)}/3)`, tone: "warn", note, actions: ["refund_desk"] };
    }
    if (r === "wait") return { label: "앱 결제 취소 · 브로제이 환불 확인 필요", tone: "bad", note, actions: ["refund_ok", "refund_desk"] };
    // 아직 예약 작업이 취소를 못 봄
    return {
      label: refundMode === "off" ? "앱 결제 취소 · 브로제이 환불은 데스크가" : "앱 결제 취소 · 다음 회차에 확인",
      tone: "bad",
      actions: ["refund_desk"],
    };
  }
  if (e.status === "done") {
    return { label: `브로제이 입력 끝${e.entered_at ? ` · ${brojAt(e.entered_at)}` : ""}`, tone: "ok", note: clean(e.note), actions: [] };
  }
  if (e.status === "skipped" && canceled) {
    // 데스크가 먼저 넣어 둔 결제의 취소 — 로봇은 모른다. 데스크가 브로제이에서 환불하고 눌러 끝낸다(12/31 — 안 끝내면 그 회원이 다시 살 때마다 데스크로 간다)
    return e.refund_status === "done"
      ? { label: `브로제이 환불 기록 끝${e.refund_done_at ? ` · ${brojAt(e.refund_done_at)}` : ""}`, tone: "ok", note: clean(e.refund_note), actions: [] }
      : { label: "앱 결제 취소 · 데스크가 넣어 둔 것이라 브로제이 환불도 데스크가", tone: "bad", note: clean(e.note), actions: ["refund_desk"] };
  }
  if (e.status === "skipped") return { label: "건너뜀", tone: "muted", note: clean(e.note), actions: [] };
  if (e.status === "desk") return { label: "데스크 확인 필요", tone: "warn", note: clean(e.note), actions: ["retry", "skip"] };
  const tries = Math.max(0, e.attempts | 0);
  return tries >= 3
    ? { label: "3번 실패 · 데스크 확인 필요", tone: "bad", note: clean(e.note), actions: ["retry", "skip"] }
    : { label: `다시 시도 중 (${tries}/3)`, tone: "warn", note: clean(e.note), actions: ["skip"] };
}

export const BROJ_ACTION_LABEL: Record<BrojAction, string> = {
  retry: "다시 시도",
  skip: "건너뛰기",
  refund_ok: "브로제이 환불 진행",
  refund_desk: "데스크가 환불했어요",
};

// ── 홀딩 (2026-12-15) ─────────────────────────────────────────────

export type BrojHoldAction = "retry" | "resolve" | "skip";

export const BROJ_HOLD_ACTION_LABEL: Record<BrojHoldAction, string> = {
  retry: "다시 시도",
  resolve: "데스크가 넣었어요",
  skip: "넣지 않기",
};

/** "일반 홀딩" · "부상·질병 홀딩" · "출장 홀딩" · "연기 홀딩" — DB _broj_hold_plan 과 같은 말 */
export function brojHoldKind(h: Pick<BrojHold, "type" | "kind">): string {
  if (h.type === "postpone") return "연기 홀딩";
  if (h.kind === "medical") return "부상·질병 홀딩";
  if (h.kind === "business_trip") return "출장 홀딩";
  return "일반 홀딩";
}

/** "12/15~12/29" — 시작 + 일수 − 1 (브로제이 홀딩 기간) */
export function brojHoldRange(start: string | null | undefined, days: number | null | undefined): string {
  if (!start || !days || days < 1) return "";
  const s = new Date(`${start}T00:00:00Z`);
  if (Number.isNaN(s.getTime())) return "";
  const e = new Date(s.getTime() + (days - 1) * 86_400_000);
  const md = (d: Date) => `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  return `${md(s)}~${md(e)}`;
}

/** 홀딩 한 건의 브로제이 상태 · 누를 수 있는 단추 */
export function brojHoldView(h: BrojHold): { label: string; tone: BrojTone; note?: string; actions: BrojHoldAction[] } {
  const e = h.entry;
  if (!e) return { label: `브로제이 홀딩 대기 · 곧(PC 문지기) · 늦어도 ${BROJ_RUN_TIMES}`, tone: "wait", actions: ["resolve", "skip"] };
  const note = clean(e.note);
  if (e.status === "done") {
    const r = e.app_rental;
    const extra = r && (r.locker_end || r.sportswear_end)
      ? `앱 ${[r.locker_end ? `락커 ~${r.locker_end}` : "", r.sportswear_end ? `운동복 ~${r.sportswear_end}` : ""].filter(Boolean).join(" · ")}`
      : undefined;
    return {
      label: `브로제이 홀딩 끝${e.entered_at ? ` · ${brojAt(e.entered_at)}` : ""}`,
      tone: "ok",
      note: [note, extra].filter(Boolean).join(" · ") || undefined,
      actions: [],
    };
  }
  if (e.status === "skipped") return { label: "브로제이에 넣지 않음", tone: "muted", note, actions: [] };
  if (e.status === "desk") return { label: "데스크 확인 필요", tone: "warn", note, actions: ["retry", "resolve", "skip"] };
  const tries = Math.max(0, e.attempts | 0);
  return tries >= 3
    ? { label: "3번 실패 · 데스크 확인 필요", tone: "bad", note, actions: ["retry", "resolve", "skip"] }
    : { label: `다시 시도 중 (${tries}/3)`, tone: "warn", note, actions: ["resolve", "skip"] };
}

/** 양도 한 건의 브로제이 상태 · 누를 수 있는 단추 — 단추 이름은 홀딩과 같다(다시 시도 · 데스크가 넣었어요 · 넣지 않기) */
export function brojTransferView(t: BrojTransfer): { label: string; tone: BrojTone; note?: string; actions: BrojHoldAction[] } {
  const e = t.entry;
  if (!e) return { label: `브로제이 양도 대기 · 곧(PC 문지기) · 늦어도 ${BROJ_RUN_TIMES}`, tone: "wait", actions: ["resolve", "skip"] };
  const note = clean(e.note);
  if (e.status === "done") {
    return { label: `브로제이 양도 끝${e.entered_at ? ` · ${brojAt(e.entered_at)}` : ""} · 수수료는 데스크에서`, tone: "ok", note, actions: [] };
  }
  if (e.status === "skipped") return { label: "브로제이에 넣지 않음", tone: "muted", note, actions: [] };
  if (e.status === "desk") return { label: "데스크 확인 필요", tone: "warn", note, actions: ["retry", "resolve", "skip"] };
  const tries = Math.max(0, e.attempts | 0);
  return tries >= 3
    ? { label: "3번 실패 · 데스크 확인 필요", tone: "bad", note, actions: ["retry", "resolve", "skip"] }
    : { label: `다시 시도 중 (${tries}/3)`, tone: "warn", note, actions: ["resolve", "skip"] };
}

/** 지금 할 일 숫자 — 홀딩 · 양도 대기 · 데스크 확인도 같은 칸에 센다(2026-12-15 · 양도 12/17) */
export function brojCounts(c: Pick<BrojControl, "orders" | "photos" | "holds"> & { transfers?: BrojTransfer[] }) {
  let wait = 0, desk = 0, refundWait = 0, refundTodo = 0;
  for (const h of [...(c.holds ?? []), ...(c.transfers ?? [])]) {
    const e = h.entry;
    if (!e || (e.status === "failed" && e.attempts < 3)) wait++;
    else if (e.status === "desk" || (e.status === "failed" && e.attempts >= 3)) desk++;
  }
  for (const o of c.orders) {
    const e = o.entry;
    const canceled = o.order_status === "canceled" || o.order_status === "refunded";
    if (!e && !canceled && o.applied) wait++;
    else if (e && (e.status === "failed" && e.attempts < 3)) wait++;
    else if (e && (e.status === "desk" || (e.status === "failed" && e.attempts >= 3))) desk++;
    if (e?.status === "done" && canceled) {
      if (e.refund_status === "wait" || e.refund_status === "desk" || e.refund_status == null) refundWait++;
      else if (e.refund_status === "approved" || e.refund_status === "failed") refundTodo++;
    } else if (e?.status === "skipped" && canceled && e.refund_status !== "done") refundWait++; // 데스크가 넣어 둔 결제의 취소(12/31)
  }
  return { wait, desk, refundWait, refundTodo, photos: c.photos.wait + c.photos.withdraw };
}

/** now 다음에 오는 회차 시각(ISO) — 매일 07:12 · 23:12(한국) */
export function brojNextRun(now = Date.now()): string {
  const k = new Date(now + KST);
  for (let add = 0; add <= 1; add++) {
    for (const s of BROJ_RUN_SLOTS) {
      const t = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() + add, s.h, s.m) - KST;
      if (t > now) return new Date(t).toISOString();
    }
  }
  return new Date(now).toISOString();
}

/** 위 상태 한 줄 — 진행 중 · 꺼짐 · 마지막 · 다음 회차 */
export function brojStatusLine(s: BrojSettings, running: boolean, now = Date.now()): { text: string; tone: BrojTone } {
  if (!s.enabled && !s.photo_enabled && s.refund_mode === "off" && !s.hold_enabled && !s.transfer_enabled) return { text: "자동 연동이 꺼져 있어요", tone: "muted" };
  if (running) return { text: "지금 브로제이에 올리는 중이에요", tone: "ok" };
  const next = `다음 ${brojAt(brojNextRun(now))}`;
  if (!s.last_run_at) return { text: `${BROJ_RUN_LABEL} · 첫 회차를 기다리는 중 · ${next}`, tone: "wait" };
  return { text: `${BROJ_RUN_LABEL} · 마지막 ${brojAt(s.last_run_at)} · ${next}`, tone: "muted" };
}

/** 실행 기록 한 줄 */
export function brojRunLine(r: BrojRun): string {
  const res = r.result ?? {};
  const n = (k: string) => (typeof res[k] === "number" ? (res[k] as number) : 0);
  const parts: string[] = [];
  if (n("done")) parts.push(`넣음 ${n("done")}`);
  if (n("kwsa")) parts.push(`진흥회 ${n("kwsa")}`);
  if (n("holds")) parts.push(`홀딩 ${n("holds")}`);
  if (n("transfers")) parts.push(`양도 ${n("transfers")}`);
  if (n("skipped")) parts.push(`건너뜀 ${n("skipped")}`);
  if (n("desk")) parts.push(`데스크 ${n("desk")}`);
  if (n("failed")) parts.push(`실패 ${n("failed")}`);
  if (n("photos")) parts.push(`사진 ${n("photos")}`);
  if (n("refunds")) parts.push(`환불 기록 ${n("refunds")}`);
  const what = parts.length ? parts.join(" · ") : r.finished_at ? "할 일 없음" : "진행 중";
  return `${brojAt(r.started_at)} ${r.kind === "manual" ? `지금 올리기${r.requested_by ? `(${r.requested_by})` : ""}` : "자동"} · ${what}${r.note ? ` · ${r.note}` : ""}`;
}

export const won = (n: number | null | undefined) => `${Number(n ?? 0).toLocaleString("ko-KR")}원`;

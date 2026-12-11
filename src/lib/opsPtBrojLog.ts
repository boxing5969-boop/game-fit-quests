/**
 * 153운영본부 · PT — 브로제이 로그기록 (2026-12-11 대표님 「그래그렇게하자」 · 「응 추천대로」 — 1주는 보기만 · 코치는 자기 PT 회원만)
 *   로봇(「브로제이 자동 입력 (선릉)」 07:12 · 23:12 · 대표님 PC 크롬)이 PT 회원마다
 *   브로제이 CRM › 고객관리 › 회원 › 로그기록을 읽기만 해서 넣은 줄(DB broj_pt_logs · ops_pt_broj_logs).
 *   여기는 하루씩 묶고(입장 · 차감 · 되돌림 · 그 밖) 어긋나 보이는 날을 표시만 한다 —
 *   차감 기록(ops_pt_events)의 날짜는 고치지 않는다(1주 본 뒤 대표님이 자동 정정 여부를 정함).
 *   작업자는 공용 로그인이라 차감 줄은 모두 「이용희」 — 누가 차감했는지는 못 가린다.
 *   화면 src/components/ops/OpsPtBrojLog.tsx · 문서 docs/features/05-153운영본부.md 「브로제이 로그기록」
 */

export interface PtBrojLogRow {
  /** 브로제이 화면 그대로(KST) — "2026-12-09 16:03:23" */
  at: string;
  /** 서비스 유형 — 출석부 · CRM … */
  service: string;
  /** 작업 종류 — 출석 기록 생성 · 예약권 수정 … */
  action: string;
  /** 내용 — 입장출석 · "퍼스널 트레이닝 20회권 / 남은횟수 5 > 4" … */
  content: string;
  reason: string | null;
  actor: string | null;
  /** 내용이 「<수업권> / 남은횟수 n > m」일 때 서버가 뽑아 둔 값 */
  ticket: string | null;
  before: number | null;
  after: number | null;
}

export interface PtBrojLogData {
  member_name: string;
  /** 이 회원 로그를 마지막으로 받은 때(ISO) */
  fetched_at: string | null;
  /** 이 지점 로그를 로봇이 마지막으로 받은 때(ISO) — 회원 로그가 없을 때 「아직 못 읽음」과 「차감 없음」을 가른다 */
  branch_fetched_at: string | null;
  /** 최근 먼저 */
  rows: PtBrojLogRow[];
  /** 서버에 함수가 없다 — DB 적용 전 · 옛 DB 를 보는 미리보기(preview-*) */
  off?: boolean;
}

export type PtLogKind = "entry" | "deduct" | "restore" | "other";

/** 한 줄의 종류 — 남은 횟수가 줄면 차감 · 늘면 되돌림 · 출석 기록 생성은 입장 */
export const ptLogKind = (r: PtBrojLogRow): PtLogKind => {
  if (r.before != null && r.after != null) {
    if (r.after < r.before) return "deduct";
    if (r.after > r.before) return "restore";
    return "other";
  }
  if (/출석/.test(r.action) && /생성/.test(r.action)) return "entry";
  return "other";
};

/** 차감(또는 되돌림) 횟수 — "14 > 12" 는 2회 */
export const ptLogCount = (r: PtBrojLogRow): number =>
  r.before != null && r.after != null ? Math.abs(r.before - r.after) : 0;

/** "2026-12-09 16:03:23" → "16:03" */
export const ptLogTime = (at: string): string => at.slice(11, 16);

/** 한 줄 글 — "입장" · "차감 10 > 9" · "차감 14 > 12 (2회)" · "되돌림 12 > 13" · 그 밖은 작업 종류 · 내용 */
export const ptLogLine = (r: PtBrojLogRow): string => {
  const k = ptLogKind(r);
  if (k === "entry") return "입장";
  if (k === "deduct" || k === "restore") {
    const n = ptLogCount(r);
    return `${k === "deduct" ? "차감" : "되돌림"} ${r.before} > ${r.after}${n > 1 ? ` (${n}회)` : ""}`;
  }
  const parts = [r.action, r.content].map((s) => (s ?? "").trim()).filter((s) => s && s !== "-");
  return parts.join(" · ") || "기록";
};

export type PtLogFlag = "no_entry" | "before_entry" | "multi" | "restore";

export const PT_LOG_FLAG_TEXT: Record<PtLogFlag, string> = {
  no_entry: "입장 없는 날 차감",
  before_entry: "입장보다 먼저 차감",
  multi: "하루 2회 이상 차감",
  restore: "되돌림",
};

export interface PtLogDay {
  /** "2026-12-09" */
  date: string;
  /** 그날 줄 — 이른 것 먼저 */
  rows: PtBrojLogRow[];
  entries: number;
  /** 그날 차감 횟수 합 */
  deducted: number;
  /** 그날 되돌린 횟수 합 */
  restored: number;
  flags: PtLogFlag[];
}

/**
 * 「입장보다 먼저 차감」 여유 — 첫 차감이 첫 입장보다 이 분 넘게 이를 때만 표시.
 *   (2026-12-11 첫 채우기: 문을 들어서는 그 순간 차감해 20초 먼저 찍힌 날이 있었다 — 그런 날은 표시하지 않는다)
 */
export const PT_LOG_BEFORE_ENTRY_GRACE_MIN = 10;

/** "2026-12-09 14:28:51" → 그날 0시부터 분 */
const dayMinutes = (at: string): number => Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16));

/**
 * 하루씩 묶기 — 날짜는 최근 먼저 · 하루 안은 이른 것 먼저.
 *   표시만 하는 신호(노쇼처럼 입장 없이 차감하는 날도 있다 — 틀렸다는 뜻이 아니라 「한번 보세요」):
 *   입장 없는 날 차감 · 첫 차감이 첫 입장보다 10분 넘게 먼저 · 하루 차감 2회 이상 · 되돌림
 */
export const groupPtLogs = (rows: readonly PtBrojLogRow[]): PtLogDay[] => {
  const byDay = new Map<string, PtBrojLogRow[]>();
  for (const r of rows) {
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(r.at ?? "")) continue;
    const d = r.at.slice(0, 10);
    const list = byDay.get(d);
    if (list) list.push(r);
    else byDay.set(d, [r]);
  }
  const days: PtLogDay[] = [];
  for (const [date, list] of byDay) {
    const sorted = [...list].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    let entries = 0;
    let deducted = 0;
    let restored = 0;
    let firstEntry: string | null = null;
    let firstDeduct: string | null = null;
    for (const r of sorted) {
      const k = ptLogKind(r);
      if (k === "entry") {
        entries += 1;
        firstEntry ??= r.at;
      } else if (k === "deduct") {
        deducted += ptLogCount(r);
        firstDeduct ??= r.at;
      } else if (k === "restore") {
        restored += ptLogCount(r);
      }
    }
    const flags: PtLogFlag[] = [];
    if (deducted > 0 && entries === 0) flags.push("no_entry");
    if (
      deducted > 0 &&
      firstEntry &&
      firstDeduct &&
      dayMinutes(firstEntry) - dayMinutes(firstDeduct) > PT_LOG_BEFORE_ENTRY_GRACE_MIN
    ) {
      flags.push("before_entry");
    }
    if (deducted >= 2) flags.push("multi");
    if (restored > 0) flags.push("restore");
    days.push({ date, rows: sorted, entries, deducted, restored, flags });
  }
  return days.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
};

/** 그날을 중심으로 앞 before일 ~ 뒤 after일 — 「확인할 것」 카드의 빼기 칸에 그 무렵 로그만 */
export const ptLogsAround = (rows: readonly PtBrojLogRow[], day: string, before = 3, after = 1): PtBrojLogRow[] => {
  const base = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(base)) return [];
  const from = new Date(base - before * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(base + after * 86_400_000).toISOString().slice(0, 10);
  return rows
    .filter((r) => {
      const d = (r.at ?? "").slice(0, 10);
      return d >= from && d <= to;
    })
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
};

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const strOrNull = (v: unknown): string | null => {
  const s = str(v).trim();
  return s && s !== "-" ? s : null;
};
const intOrNull = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

/** 서버 자료 다듬기 — 모양이 어긋난 줄은 버린다 */
export const normalizePtBrojLog = (d: unknown): PtBrojLogData => {
  const o = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
  const rows = Array.isArray(o.rows) ? o.rows : [];
  return {
    member_name: str(o.member_name) || "회원",
    fetched_at: strOrNull(o.fetched_at),
    branch_fetched_at: strOrNull(o.branch_fetched_at),
    rows: rows
      .map((x) => {
        const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
        return {
          at: str(r.at),
          service: str(r.service),
          action: str(r.action),
          content: str(r.content),
          reason: strOrNull(r.reason),
          actor: strOrNull(r.actor),
          ticket: strOrNull(r.ticket),
          before: intOrNull(r.before),
          after: intOrNull(r.after),
        };
      })
      .filter((r) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(r.at)),
  };
};

/** 「마지막으로 읽은 때」 글 — ISO → "12/11 07:14" (KST) */
export const ptLogFetchedText = (iso: string | null): string => {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const k = new Date(t + 9 * 3_600_000).toISOString();
  return `${Number(k.slice(5, 7))}/${Number(k.slice(8, 10))} ${k.slice(11, 16)}`;
};

/**
 * 예시 자료 — 지어낸 회원 · 날짜(오늘 기준 앞으로 거꾸로). /office?tab=work&demo=1 과 시험에서 쓴다.
 *   신호 넷(입장 없는 날 · 입장보다 먼저 · 2회 · 되돌림)이 한 번씩 나온다.
 */
export const buildPtBrojLogSample = (today: string): PtBrojLogData => {
  const base = Date.parse(`${today}T00:00:00Z`);
  const day = (n: number) => new Date(base - n * 86_400_000).toISOString().slice(0, 10);
  const T = "퍼스널 트레이닝 20회권";
  const entry = (d: string, t: string): PtBrojLogRow => ({
    at: `${d} ${t}`, service: "출석부", action: "출석 기록 생성", content: "입장출석", reason: null, actor: "예시 회원", ticket: null, before: null, after: null,
  });
  const ded = (d: string, t: string, before: number, after: number): PtBrojLogRow => ({
    at: `${d} ${t}`, service: "CRM", action: "예약권 수정", content: `${T} / 남은횟수 ${before} > ${after}`, reason: null, actor: "이용희", ticket: T, before, after,
  });
  const rows: PtBrojLogRow[] = [
    entry(day(10), "16:03:06"),
    ded(day(10), "17:04:58", 14, 13),
    entry(day(8), "13:08:02"),
    ded(day(8), "19:47:40", 13, 11), // 2회 한꺼번에
    ded(day(7), "17:48:05", 11, 12), // 되돌림
    ded(day(6), "22:09:12", 12, 11), // 입장 없는 날(노쇼)
    entry(day(3), "15:56:36"),
    ded(day(3), "16:34:06", 11, 10),
    ded(day(1), "14:28:51", 10, 9), // 입장보다 먼저 차감
    entry(day(1), "16:03:23"),
  ];
  return {
    member_name: "예시 회원",
    fetched_at: new Date(base - 2 * 3_600_000).toISOString(),
    branch_fetched_at: new Date(base - 2 * 3_600_000).toISOString(),
    rows: rows.sort((a, b) => (a.at < b.at ? 1 : -1)),
  };
};

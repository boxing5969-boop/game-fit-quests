/**
 * 153운영본부 · PT 수당 계산 (2026-10-29 대표님 · 보고서 「근로계약서 개정판」 양식 C)
 *
 *   PT 횟수 원본 = 브로제이 PT 수업권 → 153OS → 앱 profiles.pt_remaining. 줄어든 만큼을 서버가 ops_pt_events 로 남긴다.
 *   수당 = 수업 1회당(1:1) · 팀은 '차감된 팀원 1명당 = 팀 1회 수당 ÷ 정원'(팀원이 모두 오면 팀 1회 수당과 같다).
 *   PT 위탁(사업소득) — 3.3% 원천징수: 소득세 3%(10원 미만 버림) + 지방소득세 = 소득세의 10%(10원 미만 버림).
 *   서버(ops_pt_month)는 자료만 — 계산은 이 파일 한 곳.
 */

export type OpsPtStatus = "auto" | "check" | "confirmed" | "excluded";

export interface OpsPtEvent {
  id: string;
  member_user_id: string | null;
  member_name: string;
  ticket_name: string | null;
  before: number | null;
  after: number | null;
  used: number;
  kind: "used" | "ended" | "manual";
  status: OpsPtStatus;
  coach_staff_id: string | null;
  work_date: string;
  detected_at: string;
  note: string | null;
}

export interface OpsPtMember {
  user_id: string;
  name: string;
  ticket: string | null;
  remaining: number | null;
  end_date: string | null;
  checked_at: string | null;
}

export interface OpsPtRate {
  team_size: number;
  sessions: number;
  session_rate: number;
  valid_from: string;
  /**
   * 코치별 단가(2026-12-10 대표님 「현동이는 1회에 2만5천원」) — 비면 지점 기본, 있으면 그 코치만의 단가(같은 칸이면 코치 줄이 먼저).
   *   코치끼리 단가를 모르게(대표님 「코치님들은 단가를 서로 몰라야해」) — 코치 본인 화면에는 서버(_ops_pt_rates_json)가 그 코치 몫만 보낸다.
   */
  coach_staff_id?: string | null;
}

export interface OpsPtTicketKind {
  /** 1 = 1:1, 4 = 4인 팀 … */
  teamSize: number;
  /** 수업권 총 횟수 (10 · 20), 모르면 null */
  sessions: number | null;
  /**
   * 「(수업당)」 — 팀 수업 한 번을 차감 한 줄로 직접 넣은 것(2026-12-03 대표님 「단체피티 회당 8만원이 맞아」).
   *   팀 수업권이 브로제이에 없어 팀원 차감이 안 잡히는 단체 PT — 1회 = 팀 1회 수당 그대로(÷ 정원 없음)
   */
  perClass?: boolean;
}

/** "퍼스널 트레이닝 20회권" → 1:1 20회 · "팀PT 4인 10회" · "4:1 PT 20회" → 4인 팀 */
export const classifyTicket = (name: string | null | undefined): OpsPtTicketKind => {
  const s = (name ?? "").replace(/\s+/g, " ");
  const sessions = Number(s.match(/(\d+)\s*회/)?.[1] ?? NaN);
  const team =
    Number(s.match(/(\d+)\s*인/)?.[1] ?? NaN) ||
    Number(s.match(/(\d+)\s*:\s*1/)?.[1] ?? NaN) ||
    (/팀|세미|그룹/.test(s) ? 4 : 1);
  return {
    teamSize: team >= 1 && team <= 10 ? team : 1,
    sessions: Number.isFinite(sessions) && sessions > 0 ? sessions : null,
    ...(/수업당/.test(s) ? { perClass: true } : {}),
  };
};

/**
 * 그 날짜에 맞는 1회 수당(팀은 팀 1회) — 같은 팀 크기 · 횟수 중 valid_from 이 가장 늦은 것. 없으면 null
 *   2:1(둘이 함께 받는 1:1 수업권)은 수당표에 2인 줄이 없으면 1:1 수당 그대로 — 수업 한 번에 한 번(2026-12-03 대표님 「2:1 2인 피티 수업당 한번 주는거야」)
 *   coachId — 그 코치만의 줄(coach_staff_id)이 그 칸에 있으면 그 줄, 없으면 지점 기본 줄(2026-12-10 코치별 단가)
 */
export const sessionRateFor = (rates: OpsPtRate[], kind: OpsPtTicketKind, date: string, coachId?: string | null): number | null => {
  const pick = (size: number, own: boolean) =>
    rates
      .filter(
        (r) =>
          r.team_size === size &&
          (kind.sessions == null || r.sessions === kind.sessions) &&
          r.valid_from <= date &&
          (own ? !!coachId && r.coach_staff_id === coachId : !r.coach_staff_id),
      )
      .sort((a, b) => b.valid_from.localeCompare(a.valid_from));
  const first = (size: number) => pick(size, true)[0] ?? pick(size, false)[0] ?? null;
  const hit = first(kind.teamSize);
  if (!hit && kind.teamSize === 2) return first(1)?.session_rate ?? null;
  return hit?.session_rate ?? null;
};

/** 화면 글 — 2:1 · 4인 팀 */
export const ptGroupWord = (size: number): string => (size === 2 ? "2:1" : `${size}인 팀`);

/**
 * 2:1 PT 회원(2026-12-03 대표님 「2:1 2인 피티 수업당 한번 주는거야」 · 표 ops_pt_member_modes) — 둘이 함께 받는 수업인데
 *   수업권은 각자 1:1(「퍼스널 트레이닝 20회권」)이라 그대로 두면 수업 한 번에 수당이 두 번 나간다.
 *   회원마다 「언제부터 몇 명이 함께」를 적어 두면 그날부터 그 회원의 수업권을 「2:1 …」로 읽는다 → 셈은 단체 PT 와 같은 길:
 *     · 기록 기준 달(12월~) — 같은 코치 · 같은 날 2:1 줄을 수업 하나로 묶어 1:1 수당 한 번(opsPtPay teamClasses · 위 sessionRateFor)
 *     · 차감 기준 달(11월까지) — 회원 차감 1회 = 1:1 수당 ÷ 2(둘이 함께 차감되면 수업 한 번 = 1:1 수당 한 번)
 *   team_size 1 = 그날부터 다시 1:1. 줄은 지우지 않고 쌓는다(지난달 셈이 바뀌지 않게).
 */
export interface OpsPtMemberMode {
  user_id: string;
  team_size: number;
  from_date: string;
  note?: string | null;
}

/** 그날 이 회원이 몇 명이 함께 받는 PT 인가 — 적은 것이 없으면 1 */
export const ptModeSizeAt = (modes: readonly OpsPtMemberMode[] | null | undefined, userId: string | null | undefined, date: string): number => {
  if (!modes?.length || !userId) return 1;
  let best: OpsPtMemberMode | null = null;
  for (const m of modes) {
    if (m.user_id !== userId || m.from_date > date) continue;
    if (!best || m.from_date > best.from_date) best = m;
  }
  return best ? Math.max(1, Math.min(5, best.team_size)) : 1;
};

/** "퍼스널 트레이닝 20회권" + 2명 → "2:1 퍼스널 트레이닝 20회권" — 1:1 수업권만 바꾼다(팀 수업권 · 1명은 그대로) */
export const ptTicketWithMode = (ticket: string | null, size: number): string | null => {
  if (size < 2 || classifyTicket(ticket).teamSize !== 1) return ticket;
  return `${size}:1 ${ticket ?? "PT"}`;
};

type ModeData = {
  members?: Array<{ user_id: string; ticket: string | null }>;
  events?: OpsPtEvent[];
  sessions?: Array<{ member_user_id: string | null; ticket_name: string | null; session_date: string }>;
};

/** 받은 PT 자료의 수업권 이름에 2:1 을 입힌다 — 차감은 잡힌 날, 기록은 수업한 날, 회원 목록은 오늘 기준 */
export const applyPtModes = <T extends ModeData>(d: T, modes: readonly OpsPtMemberMode[] | null | undefined, today: string): T => {
  if (!modes?.some((m) => m.team_size >= 2)) return d;
  return {
    ...d,
    ...(d.members
      ? { members: d.members.map((m) => ({ ...m, ticket: ptTicketWithMode(m.ticket, ptModeSizeAt(modes, m.user_id, today)) })) }
      : {}),
    ...(d.events
      ? { events: d.events.map((e) => ({ ...e, ticket_name: ptTicketWithMode(e.ticket_name, ptModeSizeAt(modes, e.member_user_id, e.work_date)) })) }
      : {}),
    ...(d.sessions
      ? {
          sessions: d.sessions.map((s) => ({ ...s, ticket_name: ptTicketWithMode(s.ticket_name, ptModeSizeAt(modes, s.member_user_id, s.session_date)) })),
        }
      : {}),
  };
};

/** 차감 1회(팀은 팀원 1명)당 수당 — 「(수업당)」으로 넣은 팀 수업 한 줄은 팀 1회 수당 그대로 */
export const perUseRate = (rates: OpsPtRate[], ticket: string | null, date: string, coachId?: string | null): number | null => {
  const kind = classifyTicket(ticket);
  const rate = sessionRateFor(rates, kind, date, coachId);
  if (rate == null) return null;
  return kind.perClass ? rate : Math.round(rate / kind.teamSize);
};

/** 단체 PT 를 수업 한 번 = 한 줄로 직접 넣을 때 쓰는 수업권 이름 — "단체 PT 4인 10회 (수업당)" */
export const ptPerClassTicket = (teamSize: number, sessions: number) => `단체 PT ${teamSize}인 ${sessions}회 (수업당)`;

/**
 * 단체 PT 기록(2026-12-03 대표님 「또다시 이런일 발생하지않도록 하자」 → 「다음가자」) — 팀 수업권이 브로제이에 없어
 *   팀원 차감이 안 잡히는 단체 PT 를 PT 기록에서 「단체 PT」로 적으면 서버(_ops_pt_team_class_sync)가 같은 날 차감 줄을 함께 남긴다.
 *   이름 기본값 · 고를 수 있는 정원과 횟수(수당표 ops_pt_rates 의 팀 줄과 같게).
 */
export const PT_TEAM_CLASS_NAME = "단체피티";
export const PT_TEAM_CLASS_SIZES = [4, 5] as const;
export const PT_TEAM_CLASS_SESSIONS = [10, 20] as const;
export const isPerClassTicket = (ticket: string | null | undefined) => classifyTicket(ticket).perClass === true;

/**
 * 차감 「빼기」 — 까닭 없이 빼지 않는다(2026-12-03: 11/11 에 브로제이 로그를 보지 않고 「10월 보정분」으로 뺀 차감이 11/10 수업이었다).
 *   서버(ops_pt_event_set)도 p.reason 이 2자 미만이면 막고 메모에 「뺀 까닭(날짜): …」를 붙인다.
 */
export const PT_EXCLUDE_REASONS = ["브로제이에서 되돌린 차감", "지난달 수업 · 이미 지급", "잘못 찍은 차감", "환불 · 정지 · 기한 끝"] as const;
export const PT_LOG_HINT =
  "먼저 브로제이 CRM › 고객관리 › 회원 › 로그기록에서 차감한 날짜와 시각을 확인해 주세요. 앱의 날짜는 브로제이를 확인한 때라 실제 차감과 다를 수 있어요.";
export const ptExcludeReasonError = (reason: string): string | null =>
  reason.trim().length < 2 ? "뺄 때는 까닭을 적어 주세요" : null;

/** 수당에 셀 기록 — 빼기(excluded)와 확인 전(check)은 세지 않는다 */
export const countsForPay = (e: OpsPtEvent) => e.status === "auto" || e.status === "confirmed";

/**
 * 3.3% — 소득세 3% · 지방소득세 0.3%(소득세의 10%), 각각 10원 미만 버림.
 *   정수로만 셈한다(0.03 을 곱하면 소수 오차로 10원이 어긋날 수 있다) — 서버 ops_pt_close_approve 와 같은 셈(2026-11-16 월 마감).
 */
export const withholding33 = (gross: number) => {
  const income = Math.floor((gross * 3) / 1000) * 10;
  const local = Math.floor(income / 100) * 10;
  return { income, local, total: income + local, net: gross - income - local };
};

export interface OpsPtMemberRow {
  key: string;
  name: string;
  ticket: string | null;
  usedThisMonth: number;
  remaining: number | null;
  endDate: string | null;
  pay: number | null;
}

export interface OpsPtSummary {
  /** 수당에 들어간 차감 수(팀은 팀원 1명이 1) */
  uses: number;
  /** 수당 합계(3.3% 전) — 수당표가 없거나 코치 화면이면 null */
  gross: number | null;
  /** 수당표에 없는 수업권 차감 */
  unpriced: number;
  /** 확인이 필요한 기록(수업권이 끝남) */
  toCheck: OpsPtEvent[];
  members: OpsPtMemberRow[];
}

/** 한 코치(또는 coachId=null 이면 지점 전체)의 한 달 PT */
export const computePtMonth = (
  events: OpsPtEvent[],
  members: OpsPtMember[],
  rates: OpsPtRate[] | null,
  coachId: string | null,
): OpsPtSummary => {
  const mine = coachId ? events.filter((e) => e.coach_staff_id === coachId) : events;
  const byKey = new Map<string, OpsPtMemberRow>();
  const keyOf = (userId: string | null, name: string) => userId ?? `name:${name}`;
  for (const m of members) {
    byKey.set(keyOf(m.user_id, m.name), {
      key: keyOf(m.user_id, m.name),
      name: m.name,
      ticket: m.ticket,
      usedThisMonth: 0,
      remaining: m.remaining,
      endDate: m.end_date,
      pay: rates ? 0 : null,
    });
  }
  let uses = 0;
  let gross = 0;
  let unpriced = 0;
  // 2:1 · 팀 수업권(차감이 팀원마다 잡히는 것) — 같은 코치 · 같은 날 · 같은 수업권 종류는 수업으로 묶어 「수업 1번 = 팀 1회 수당」
  //   (2026-12-04 대표님 「2:1 이면 1명만 와도 동일하게 3만원이고 2명 다 와도 동일하게 3만원이야」 — 기록 기준 달 teamClasses 와 같은 뜻)
  //   수업 수 = max(한 회원의 그날 차감 수, ⌈그날 차감 합 ÷ 정원⌉) — 혼자 와도 1번 · 둘 다 와도 1번 · 두 팀이 같은 날이면 2번
  //   PT 는 하루 두 번 하지 않는다(대표님) — 한 날 차감 2회는 밀린 차감이 한꺼번에 잡힌 것이라 2번(1:1 차감 기준과 같게)
  const teams = new Map<string, { rate: number; size: number; items: { row: OpsPtMemberRow; used: number; key: string }[] }>();
  for (const e of mine) {
    if (!countsForPay(e)) continue;
    const key = keyOf(e.member_user_id, e.member_name);
    const row =
      byKey.get(key) ??
      (() => {
        const r: OpsPtMemberRow = { key, name: e.member_name, ticket: e.ticket_name, usedThisMonth: 0, remaining: e.after, endDate: null, pay: rates ? 0 : null };
        byKey.set(key, r);
        return r;
      })();
    row.usedThisMonth += e.used;
    uses += e.used;
    const tk = classifyTicket(e.ticket_name ?? row.ticket);
    if (rates && tk.teamSize >= 2 && !tk.perClass) {
      const rate = sessionRateFor(rates, tk, e.work_date, e.coach_staff_id);
      if (rate == null) unpriced += e.used;
      else {
        const gk = `${e.coach_staff_id ?? ""}|${e.work_date}|${tk.teamSize}|${tk.sessions ?? ""}`;
        const g = teams.get(gk) ?? { rate, size: tk.teamSize, items: [] };
        g.items.push({ row, used: e.used, key });
        teams.set(gk, g);
      }
      continue;
    }
    if (rates) {
      const per = perUseRate(rates, e.ticket_name ?? row.ticket, e.work_date, e.coach_staff_id);
      if (per == null) unpriced += e.used;
      else {
        gross += per * e.used;
        row.pay = (row.pay ?? 0) + per * e.used;
      }
    }
  }
  for (const g of teams.values()) {
    const total = g.items.reduce((n, x) => n + x.used, 0);
    const perMember = new Map<string, number>();
    for (const x of g.items) perMember.set(x.key, (perMember.get(x.key) ?? 0) + x.used);
    const classes = Math.max(Math.max(...perMember.values()), Math.ceil(total / g.size));
    const pay = classes * g.rate;
    gross += pay;
    // 회원 줄에는 차감 수만큼 나눠 보인다(합계는 수업 수 × 팀 1회 수당 그대로)
    let left = pay;
    g.items.forEach((x, i) => {
      const part = i === g.items.length - 1 ? left : Math.round((pay * x.used) / total);
      left -= part;
      x.row.pay = (x.row.pay ?? 0) + part;
    });
  }
  // 이번 달 수업한 회원이 위로, 그다음 남은 횟수가 적은 순
  const list = [...byKey.values()]
    .filter((r) => r.usedThisMonth > 0 || r.remaining != null)
    .sort((a, b) => b.usedThisMonth - a.usedThisMonth || (a.remaining ?? 999) - (b.remaining ?? 999) || a.name.localeCompare(b.name));
  return {
    uses,
    gross: rates ? gross : null,
    unpriced,
    toCheck: mine.filter((e) => e.status === "check"),
    members: list,
  };
};

/**
 * PT 이름표를 화면 이름에 입힌다 (2026-11-26 대표님 「이름이 이상하게 나와」 — 근무자 카드 'PT' 탭 회원별 · 차감 기록).
 *   앱 이름(profiles.name)이 기호 · 자음 · 영어 별명인 회원은 PT 기록에서 붙인 이름표(ops_pt_member_labels)로 보인다.
 *   이름표는 PT 기록 자료(ops_pt_record members)에만 오므로 그 목록을 받아 회원 · 차감 줄의 이름 글자만 바꾼다
 *   — 계산 키(user_id) · 수당은 그대로. 이름표가 없거나 회원 id 가 없는 줄은 앱 이름 그대로.
 */
export const withPtLabels = <T extends { members: OpsPtMember[]; events: OpsPtEvent[] }>(
  d: T | undefined,
  labelled: ReadonlyArray<{ user_id: string; label: string | null }> | null | undefined,
): T | undefined => {
  if (!d || !labelled?.length) return d;
  const byId = new Map<string, string>();
  for (const m of labelled) {
    const l = m.label?.trim();
    if (m.user_id && l) byId.set(m.user_id, l);
  }
  if (byId.size === 0) return d;
  return {
    ...d,
    members: d.members.map((m) => {
      const l = m.user_id ? byId.get(m.user_id) : undefined;
      return l ? { ...m, name: l } : m;
    }),
    events: d.events.map((e) => {
      const l = e.member_user_id ? byId.get(e.member_user_id) : undefined;
      return l ? { ...e, member_name: l } : e;
    }),
  };
};

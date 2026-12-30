/**
 * 📦 요청 한 번에 받기 (2026-12-30 대표님 「미리 1000명이여도 1초안에 빠르게 움직일수있게 만들자. 최적화하자」 · 문서 85 · 서버 app_batch)
 *
 * 회원이 앱을 한 번 열면 서버에 37번 물었다. 브라우저의 미리 묻기(OPTIONS)까지 치면 오가는 것은 두 배였다.
 * 같은 때 나가는 「회원 본인 읽기」를 요청 하나에 담아 보내고, 돌아온 답을 원래 요청마다 나눠 준다.
 * (읽다가 자기 줄을 조금 고치는 함수도 있다 — team153_me · get_my_cornerman_status · sparvid_self_status. 두 번 불러도 되는 것들이다)
 *
 * - 화면 코드는 그대로다: Supabase 클라이언트의 fetch 자리에서 가로채 PostgREST 와 같은 모양의 응답을 만들어 준다.
 * - 담는 것: 로그인한 회원의 ① CALLS 의 서버 함수(앱이 넘기는 값 이름이 정확히 같을 때만) ② TABLES 의 표 읽기(주소가 정확히 그 모양일 때만).
 *   글쓰기 · 목록에 없는 것 · 모양이 조금이라도 다른 것 · 비로그인 TV 는 그대로 지나간다 — 어긋나도 예전처럼 하나씩 갈 뿐이다.
 * - 모으는 법: GATHER_MS 동안 새 요청이 없으면 보낸다(길어도 GATHER_MAX_MS). 이미 MAX_FLYING 개가 가 있으면 돌아올 때까지 모은다 —
 *   서버가 바쁠수록 저절로 더 크게 묶인다.
 * - 급한 것(NOW · ME)은 따로 묶고, 자리가 다 찼어도 한 자리를 더 준다 — 함께 묶인 느린 함수 하나를 기다리지 않게.
 * - 묶음이 통째로 실패하면(서버 바쁨 · 끊김) 그 실패를 요청마다 그대로 돌려준다 — 하나씩 다시 보내 바쁜 서버를 더 밀지 않는다.
 *   급한 것만은 그 자리에서 하나씩 한 번 더 — 받는 쪽이 다시 묻지 않는다(내 정보가 비거나 「운동 중」이 사라진다).
 * - 500 은 안의 함수 하나가 너무 느리거나(시간 제한) 틀린 것이다 → 화면이 스스로 한 번 더 물을 때(SMALL_FOR_MS 동안) SMALL(3)개씩 묶고,
 *   그 작은 묶음도 500 이면 하나씩 — 나머지는 받는다. 503 · 끊김은 서버가 넘친 것이니 나누지 않는다(요청만 늘어난다).
 * - 서버가 바쁘면 — 번호표: 급하지 않은 칸은 서버가 하지 않고 「몇 ms 뒤에 다시」를 준다. 그때까지 이 기기의 급하지 않은 칸은
 *   모두 기다렸다가 함께 간다(두 번까지, 그다음은 그냥 한다). 홈에는 지난번 내용이 떠 있으므로(lib/homeCache) 회원은 기다리는 줄 모르고,
 *   급한 것과 방금 누른 화면이 새로 묻는 것은 줄 없이 나간다. (누를 때 기다리던 칸까지 함께 내보내면 1,000명이 몰릴 때 서버가 넘친다 — scripts/surge)
 * - 끄기: 서버 app_settings.app_batch.mode = off → {"off":true} → 이 기기는 한 시간 동안 하나씩.
 *
 * (12/11 의 첫 판은 11시간 만에 껐다: 메모리 0.5GB 서버에서 새 연결의 첫 호출이 느려 5개 묶음이 0.8~3.1초.
 *  지금은 서버가 1GB 이고, 함수를 글로 만들지 않고 바로 불러 하나에 0.19 → 0.02ms 다.)
 *
 * 목록을 바꾸면 supabase/migrations/20261230204546_app_batch.sql 도 같이(시험이 맞춰 본다).
 */
import { readAuthSnapshot } from "@/lib/authSnapshot";
import { laneOf } from "@/lib/restQueue";

/** 함수 → 앱이 넘기는 값 이름. 이름이 정확히 이것일 때만 담는다(없던 값이 생기면 원래대로 하나씩) */
export const CALLS: Record<string, readonly string[]> = {
  affirm_state: [], dm_summary: [], get_attendance_history: ["p_user_id"], get_community_home_strip: ["p_since"],
  get_division_ranking: ["_branch_name", "_limit"], get_hall_of_fame: ["_limit"], get_level_cycle_progress: [], get_levelup_rules: [],
  get_member_license: ["p_user"], get_member_medals: [], get_my_attendance_stats: [], get_my_avatar_reward: [], get_my_body_info: [],
  get_my_card_deco: [], get_my_cornerman_status: [], get_my_fitness_extra: [], get_my_growth: ["p_from", "p_to"], get_my_handwrap_practice: [],
  get_my_marketing_consent: [], get_my_menu_layout: [], get_my_motivation: [], get_my_push_reward: [], get_my_review_missions: [],
  get_my_survey_rewards: [], get_my_workout_fix: [], get_my_workout_today: [], get_today_birthdays: [], goods_campaign_info: ["p_slug"],
  market_on: [], member_guide_status: ["p_guide"], my_guardian_state: [], season_pass_state: [], sparvid_rec_on: [], sparvid_ring_ready: [],
  team153_me: ["p_event"],
  get_153_records: [], get_boss_conquerors: ["_branch_name", "_limit"], get_lesson_today: [], get_monthly_risers_v2: ["_branch_name", "_limit"], get_my_ranking_positions: [],
  get_my_received_153: ["p_days"], get_partner_calls_v2: [], get_streak_ranking: ["_branch_name", "_limit"], get_title_match_state: [],
  get_weekly_activity_ranking: ["_branch_name", "_limit"], get_working_out_now: ["p_branch"], my_classes: [], sparvid_my_videos_v2: ["_limit"],
  sparvid_self_status: [], sparvid_shared_videos_v2: ["_limit"], team153_journey_me: ["p_event"], team153_meet_list: ["p_event"],
  team153_roster: ["p_event"], training_card_popular: [], training_shelf_layout: [],
};

type Kind = "rows" | "one" | "count";
/** 표 읽기 — q 는 주소의 물음표 뒤(차례까지 같아야 한다). $uid = 로그인한 나, $그밖 = 서버로 넘기는 값 */
export const TABLES: ReadonlyArray<{ fn: string; table: string; kind: Kind; q: ReadonlyArray<readonly [string, string]> }> = [
  { fn: "@profile", table: "profiles", kind: "one", q: [["select", "*"], ["user_id", "eq.$uid"]] },
  { fn: "@role", table: "user_roles", kind: "one", q: [["select", "role"], ["user_id", "eq.$uid"]] },
  { fn: "@progress", table: "member_progress", kind: "one", q: [["select", "*"], ["user_id", "eq.$uid"]] },
  { fn: "@unread", table: "notifications", kind: "count", q: [["select", "id"], ["user_id", "eq.$uid"], ["read_at", "is.null"]] },
  {
    fn: "@active_session", table: "activity_sessions", kind: "rows",
    q: [["select", "*"], ["user_id", "eq.$uid"], ["branch_name", "eq.$branch"], ["status", "eq.active"], ["ended_at", "is.null"], ["order", "started_at.desc"], ["limit", "1"]],
  },
  { fn: "@level_status", table: "level_status", kind: "rows", q: [["select", "status"], ["user_id", "eq.$uid"], ["rank_name", "eq.$rank"], ["level_number", "eq.$level"]] },
  { fn: "@card_mode", table: "member_card_display", kind: "rows", q: [["select", "mode"], ["user_id", "eq.$uid"]] },
  { fn: "@character", table: "member_character_assignments", kind: "rows", q: [["select", "*,character_presets(*)"], ["user_id", "eq.$uid"], ["is_active", "eq.true"]] },
  {
    fn: "@level_videos", table: "missions", kind: "rows",
    q: [
      ["select", "id,title,description,key_point_1,key_point_2,key_point_3,sort_order,mission_videos(video_url,poster_url,label,sort_order,created_at),levels!inner(rank_name,level_number)"],
      ["is_active", "eq.true"], ["category", "neq.warmup"], ["levels.rank_name", "eq.$rank"], ["levels.level_number", "eq.$level"], ["order", "sort_order.asc"],
    ],
  },
  { fn: "@levels", table: "levels", kind: "rows", q: [["select", "*"], ["order", "display_order.asc"]] },
  { fn: "@branches", table: "branches", kind: "rows", q: [["select", "*"], ["order", "name.asc"]] },
  { fn: "@survey_links", table: "branch_survey_links", kind: "rows", q: [["select", "branch_name,feedback_slug,survey_slug"], ["branch_name", "eq.$branch"]] },
  { fn: "@mileage_rules", table: "app_settings", kind: "rows", q: [["select", "value"], ["key", "eq.mileage_rules"]] },
  { fn: "@world_why", table: "world_me", kind: "rows", q: [["select", "why"]] },
];

/** 서버가 바빠도 늘 바로 — 오늘 운동 시작/끝 · 첫 화면을 막는 이용 동의 · 촬영 상태 */
const NOW = new Set(["@active_session", "get_my_workout_today", "get_my_marketing_consent", "sparvid_self_status"]);
/** 내 정보 — 다시 켠 휴대폰이 처음 물을 때만 기다릴 수 있다(남겨 둔 것으로 이미 그렸다 · lib/authSnapshot). 처음 켠 휴대폰 · 저장하고 다시 읽을 때는 바로 */
const ME = new Set(["@profile", "@role", "@progress"]);
/** 기다리게 하는 것은 두 번까지 */
export const MAX_WAITS = 2;

/** 새 요청이 이만큼 없으면 보낸다 */
export const GATHER_MS = 8;
/** 계속 들어와도 이만큼이면 보낸다 */
export const GATHER_MAX_MS = 30;
/** 묶음 하나에 담는 수 — 서버는 32개까지 받는다 */
export const BATCH_SIZE = 24;
/** 묶음이 500 으로 실패한 뒤에 담는 수 */
export const SMALL = 3;
/** 묶음이 500 이면 이만큼은 작게 — 화면이 1초 뒤 다시 물을 때 모두 작은 묶음이게 */
export const SMALL_FOR_MS = 10_000;
/** 한 기기가 함께 보내 두는 묶음 수(급한 것은 한 자리 더) */
export const MAX_FLYING = 2;
/** 이만큼 답이 없으면 그 자리는 비워 준다 */
export const FLYING_HOLD_MS = 10_000;
/** 번호표는 길어도 이만큼(서버와 같게) */
const MAX_LATER_MS = 60_000;

export const OFF_STORAGE_KEY = "mb153:batch-off-until";
export const OFF_FOR_MS = 60 * 60_000;

/** 모르는 함수 · 값 모양 — 서버 목록과 앱이 어긋난 것이니 그 요청만 원래대로 */
const RETRY_ALONE_CODES = new Set(["42883", "22023", "22P02", "42804", "22007", "22008"]);

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type Fail = { code?: string | null; message?: string | null; details?: string | null; hint?: string | null };
type Call = { fn: string; args: Record<string, unknown>; kind: Kind | "call" };
type Entry = Call & {
  input: RequestInfo | URL;
  init: RequestInit | undefined;
  headers: Headers;
  rank: number;
  /** 급한 것(NOW · ME) */
  now: boolean;
  /** 서버가 바쁘면 조금 뒤에 와도 되는가 */
  mayWait: boolean;
  /** 번호표를 받은 횟수 · 그 시각 */
  waits: number;
  after: number;
  settle: (r: Response) => void;
  fail: (e: unknown) => void;
  done: boolean;
};

const STATUS: Record<string, number> = {
  "42501": 403, "42883": 404, "42P01": 404, "42P17": 500, "23503": 409, "23505": 409, "25006": 405, "53400": 500, P0001: 400,
};
/** PostgREST 가 SQLSTATE 를 HTTP 상태로 바꾸는 규칙(로그인한 회원) */
export function statusForSqlState(code: string | null | undefined): number {
  if (!code) return 400;
  if (/^PT\d{3}$/.test(code)) return Number(code.slice(2));
  if (STATUS[code]) return STATUS[code];
  if (/^(08|53)/.test(code)) return 503;
  if (/^(0L|0P|28)/.test(code)) return 403;
  return /^(09|25|2D|38|39|3B|40|54|55|57|58|F0|HV|P0|XX)/.test(code) ? 500 : 400;
}

const JSON_TYPE = { "Content-Type": "application/json; charset=utf-8" };

/** 묶음 한 칸 → PostgREST 와 같은 모양의 응답. null = 이 모양으로는 못 만드니 원래대로 하나씩 */
export function responseOf(kind: Call["kind"], data: unknown, err?: Fail): Response | null {
  if (err) {
    const body = { code: err.code ?? null, message: err.message ?? "", details: err.details ?? null, hint: err.hint ?? null };
    return new Response(JSON.stringify(body), { status: statusForSqlState(err.code), headers: JSON_TYPE });
  }
  if (kind === "count") {
    if (typeof data !== "number") return null;
    return new Response(null, { status: 200, headers: { "Content-Range": data > 0 ? `0-${data - 1}/${data}` : "*/0" } });
  }
  // 한 줄이어야 하는데 없으면 오류 모양이 따로 있다(406 PGRST116) → 원래대로 물어 그 오류를 받는다
  if (kind === "one" && (data === null || typeof data !== "object")) return null;
  if (kind === "rows" && !Array.isArray(data)) return null;
  return new Response(JSON.stringify(data ?? null), { status: 200, headers: JSON_TYPE });
}

/** 로그인한 회원의 JWT 면 그 사람 id — 비로그인 TV · 공개 키는 null */
export function userOfJwt(authorization: string | null): string | null {
  if (!authorization?.startsWith("Bearer ")) return null;
  const parts = authorization.slice(7).split(".");
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4))) as { role?: string; sub?: string };
    return json.role === "authenticated" && typeof json.sub === "string" ? json.sub : null;
  } catch {
    return null;
  }
}

const plainAccept = (h: Headers) => {
  const a = (h.get("Accept") ?? "*/*").toLowerCase();
  return a === "*/*" || a === "application/json";
};

/** 표 읽기 주소가 목록의 모양과 똑같으면 그 이름과 값 */
export function matchTable(path: string, query: string, method: string, headers: Headers, uid: string): Call | null {
  const kind: Kind | null =
    method === "HEAD"
      ? headers.get("Prefer") === "count=exact" ? "count" : null
      : method !== "GET" || headers.has("Prefer") || headers.has("Range")
        ? null
        : plainAccept(headers) ? "rows" : headers.get("Accept") === "application/vnd.pgrst.object+json" ? "one" : null;
  if (!kind || !TABLES.some((t) => t.table === path)) return null;
  const got = [...new URLSearchParams(query)];
  next: for (const t of TABLES) {
    if (t.table !== path || t.kind !== kind || t.q.length !== got.length) continue;
    const args: Record<string, unknown> = {};
    for (let i = 0; i < got.length; i++) {
      const [k, want] = t.q[i];
      if (got[i][0] !== k) continue next;
      const at = want.indexOf("$");
      if (at < 0) {
        if (got[i][1] !== want) continue next;
        continue;
      }
      if (!got[i][1].startsWith(want.slice(0, at))) continue next;
      const value = got[i][1].slice(at);
      const name = want.slice(at + 1);
      if (name !== "uid") args[name] = value;
      else if (value !== uid) continue next;
    }
    return { fn: t.fn, args, kind };
  }
  return null;
}

/** 서버 함수 요청 — 목록에 있고 넘기는 값 이름이 정확히 같을 때만 */
export function matchCall(fn: string, method: string, headers: Headers, body: unknown): Call | null {
  if (method !== "POST" || !Object.prototype.hasOwnProperty.call(CALLS, fn) || headers.has("Prefer") || !plainAccept(headers)) return null;
  try {
    const args: unknown = typeof body === "string" ? JSON.parse(body) : body == null ? {} : null;
    if (!args || typeof args !== "object" || Array.isArray(args)) return null;
    const names = Object.keys(args);
    const want = CALLS[fn];
    return names.length === want.length && names.every((n) => want.includes(n)) ? { fn, args: args as Record<string, unknown>, kind: "call" } : null;
  } catch {
    return null;
  }
}

/** 뒤로 가지 않는 시계 — 휴대폰 시계(Date.now)는 기다리는 사이 고쳐질 수 있다 */
const tick = () => performance.now();
let tappedAt = -Infinity;
if (typeof window !== "undefined") window.addEventListener("pointerdown", () => (tappedAt = tick()), { capture: true, passive: true });
/** 방금(약 5초 안) 화면을 눌렀나 — 누른 사람은 기다리게 하지 않는다. userActivation 은 아이폰 iOS 16.4 부터 있다 */
const justTapped = () => (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? tick() - tappedAt < 5_000;

/** 한 번에 받는 목록에 있는 읽기인가 — 맞으면 무엇인지와 누구 것인지. @param rest …/rest/v1/ */
function matchRead(rest: string, url: string, init?: RequestInit): { call: Call; uid: string; auth: string; headers: Headers; method: string } | null {
  if (!url.startsWith(rest) || init?.keepalive) return null;
  const method = (init?.method ?? "GET").toUpperCase();
  const [path, query = ""] = url.slice(rest.length).split("?");
  const isCall = path.startsWith("rpc/");
  // 목록에 없는 것은 머리(JWT)도 풀어 보지 않는다
  if (isCall ? method !== "POST" || query || !(path.slice(4) in CALLS) : method !== "GET" && method !== "HEAD") return null;
  const headers = new Headers(init?.headers);
  const auth = headers.get("Authorization");
  const uid = userOfJwt(auth);
  if (!auth || !uid) return null;
  const call = isCall ? matchCall(path.slice(4), method, headers, init?.body) : matchTable(path, query, method, headers, uid);
  return call && { call, uid, auth, headers, method };
}

const RANK = { first: 0, normal: 1, later: 2, heavy: 3 } as const;
const aborted = (s: AbortSignal | null | undefined) => s?.reason ?? new DOMException("The operation was aborted.", "AbortError");

/** Supabase 클라이언트 global.fetch 로 넣는 fetch. @param supabaseUrl 예: https://xxxx.supabase.co */
export function createBatchingFetch(
  supabaseUrl: string,
  base: FetchFn,
  storage: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage !== "undefined" ? localStorage : null,
): FetchFn {
  const rest = `${(supabaseUrl ?? "").replace(/\/+$/, "")}/rest/v1/`;
  let offUntil = 0;
  try {
    offUntil = Number(storage?.getItem(OFF_STORAGE_KEY) ?? 0) || 0;
  } catch {
    /* 저장이 막힌 창 — 이 창에서만 기억한다 */
  }
  const turnOff = () => {
    offUntil = Date.now() + OFF_FOR_MS;
    try {
      storage?.setItem(OFF_STORAGE_KEY, String(offUntil));
    } catch {
      /* 이 창만 */
    }
  };

  /** 로그인한 사람마다 따로 모은다 — 계정을 바꾸는 순간에도 섞이지 않게. hold = 번호표를 받아 급하지 않은 칸이 기다리는 때 */
  type Box = { list: Entry[]; flying: number; timer: ReturnType<typeof setTimeout> | null; since: number; hold: number };
  const boxes = new Map<string, Box>();
  const boxOf = (auth: string): Box => {
    let box = boxes.get(auth);
    if (!box) boxes.set(auth, (box = { list: [], flying: 0, timer: null, since: 0, hold: 0 }));
    return box;
  };
  let smallUntil = 0;
  /** 이 기기에 내 정보가 남아 있어 첫 화면이 이미 떴나 — 처음 물을 때 한 번만 본다 */
  const shown = new Map<string, boolean>();
  const isShown = (uid: string) => {
    if (!shown.has(uid)) shown.set(uid, readAuthSnapshot()?.uid === uid);
    return shown.get(uid)!;
  };
  const asked = new Set<string>();
  /** 이 창에서 내 정보를 처음 묻는 것이고 첫 화면이 이미 떴나 */
  const meCanWait = (uid: string, fn: string) => {
    const key = `${uid} ${fn}`;
    const first = !asked.has(key);
    asked.add(key);
    return first && isShown(uid);
  };
  const canWait = (e: Entry) => e.mayWait && e.waits < MAX_WAITS;

  const alone = (e: Entry) => {
    if (e.done) return;
    base(e.input, e.init).then(e.settle, e.fail);
  };

  /** @param wait 서버가 바쁘면 미뤄도 되는 칸들인가 */
  const send = async (auth: string, group: Entry[], wait: boolean) => {
    // 같은 것을 두 칸이 물으면 한 번만 부른다
    const keys = new Map<string, number>();
    const calls: Array<{ fn: string; args: Record<string, unknown>; w?: 1 }> = [];
    const at = group.map((e) => {
      const key = `${e.fn} ${JSON.stringify(e.args)}`;
      if (!keys.has(key)) keys.set(key, calls.push({ fn: e.fn, args: e.args, ...(wait && { w: 1 as const }) }) - 1);
      return keys.get(key)!;
    });
    const headers = new Headers({ "Content-Type": "application/json", "Content-Profile": "public", Authorization: auth });
    for (const name of ["apikey", "X-Client-Info"]) {
      const v = group[0].headers.get(name);
      if (v) headers.set(name, v);
    }
    let res: Response;
    let text: string;
    try {
      res = await base(`${rest}rpc/app_batch`, { method: "POST", headers, body: JSON.stringify({ p_calls: calls }) });
      text = await res.text();
    } catch (err) {
      group.forEach((e) => e.fail(err));
      return;
    }
    if (!res.ok) {
      const oneBad = res.status === 500;
      const busy = res.status >= 500 || res.status === 429 || res.status === 408;
      if (oneBad) smallUntil = tick() + SMALL_FOR_MS;
      if (res.status === 401 || (busy && !(oneBad && group.length <= SMALL))) {
        const type = res.headers.get("Content-Type") ?? "application/json";
        for (const e of group) {
          if (busy && (NOW.has(e.fn) || ME.has(e.fn))) alone(e);
          else e.settle(new Response(e.kind === "count" ? null : text, { status: res.status, headers: { "Content-Type": type } }));
        }
        return;
      }
      if (!busy) turnOff(); // 서버에 이 함수가 없거나(미리보기 옛 DB) 약속이 어긋났다
      group.forEach(alone);
      return;
    }
    let out: { r?: unknown[]; e?: Record<string, Fail>; off?: boolean; skip?: number[]; later?: number } | null = null;
    try {
      out = JSON.parse(text);
    } catch {
      /* 아래에서 하나씩 */
    }
    if (!out || !Array.isArray(out.r) || out.r.length !== calls.length) {
      if (out?.off) turnOff();
      group.forEach(alone);
      return;
    }
    const { r, e: errs } = out;
    const skip = Array.isArray(out.skip) ? out.skip : [];
    const later = Math.min(Number(out.later) || 0, MAX_LATER_MS);
    const back: Entry[] = [];
    group.forEach((e, i) => {
      const skipped = skip.includes(at[i]);
      if (skipped && wait) {
        e.waits++;
        e.after = tick() + later;
        back.push(e);
        return;
      }
      let made: Response | null = null;
      try {
        const err = errs?.[at[i]];
        if (!skipped && !(err?.code && RETRY_ALONE_CODES.has(err.code))) made = responseOf(e.kind, r[at[i]], err);
      } catch {
        /* 응답으로 못 만드는 모양 — 그 칸만 원래대로 */
      }
      if (made) e.settle(made);
      else alone(e);
    });
    if (back.length) {
      const box = boxOf(auth);
      box.list.push(...back);
      box.hold = Math.max(box.hold, back[0].after);
      setTimeout(() => flush(auth), box.hold - tick() + 5); // 시계가 조금 일러도 문이 열린 뒤에
    }
  };

  const put = (auth: string, entry: Entry) => {
    const box = boxOf(auth);
    if (!box.timer) box.since = tick();
    else clearTimeout(box.timer);
    if (tick() < box.hold) entry.waits = 1; // 남이 받은 번호표를 함께 기다리는 것도 한 번
    box.list.push(entry);
    box.timer = setTimeout(() => flush(auth), Math.max(0, Math.min(GATHER_MS, box.since + GATHER_MAX_MS - tick())));
  };

  const flush = (auth: string) => {
    const box = boxes.get(auth);
    if (!box) return;
    if (box.timer) clearTimeout(box.timer);
    box.timer = null;
    box.list = box.list.filter((e) => !e.done);
    for (;;) {
      const now = tick();
      const due = box.list.filter((e) => now >= e.after && (now >= box.hold || !canWait(e)));
      // 급한 것 → 더 미루지 않는 것(누른 화면 · 이미 두 번 기다림) → 나머지. 섞어 묶지 않는다
      const level = (e: Entry) => (e.now ? 0 : canWait(e) ? 2 : 1);
      const top = Math.min(...due.map(level));
      if (!due.length || box.flying >= MAX_FLYING + (top < 2 ? 1 : 0)) break;
      const group = due
        .filter((e) => level(e) === top)
        .sort((a, b) => a.rank - b.rank) // 먼저 보여야 하는 것부터(같으면 온 차례대로)
        .slice(0, now < smallUntil ? SMALL : BATCH_SIZE);
      box.list = box.list.filter((e) => !group.includes(e));
      if (Date.now() < offUntil) {
        group.forEach(alone);
        continue;
      }
      box.flying++;
      let held = true;
      const release = () => {
        if (!held) return;
        held = false;
        clearTimeout(hold);
        box.flying--;
        if (box.list.length) flush(auth);
        else if (!box.flying && !box.timer) boxes.delete(auth);
      };
      const hold = setTimeout(release, FLYING_HOLD_MS);
      void send(auth, group, top === 2).finally(release);
    }
  };

  return (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : "";
    const hit = Date.now() < offUntil ? null : matchRead(rest, url, init);
    if (!hit) return base(input, init);
    const { call, uid, auth, headers, method } = hit;
    const signal = init?.signal;
    if (signal?.aborted) return Promise.reject(aborted(signal));

    const now = NOW.has(call.fn) || (ME.has(call.fn) && !meCanWait(uid, call.fn));
    return new Promise<Response>((resolve, reject) => {
      const onAbort = () => entry.fail(aborted(signal));
      const end = () => {
        entry.done = true;
        signal?.removeEventListener("abort", onAbort);
      };
      const entry: Entry = {
        ...call, input, init, headers, rank: RANK[laneOf(url, method)], waits: 0, after: 0, done: false,
        now, mayWait: !now && !justTapped(),
        settle: (r) => { if (!entry.done) { end(); resolve(r); } },
        fail: (e) => { if (!entry.done) { end(); reject(e); } },
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      put(auth, entry);
    });
  };
}

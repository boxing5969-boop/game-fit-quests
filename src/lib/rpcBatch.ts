/**
 * 앱 첫 화면 요청 묶기 (2026-12-11 DB 5단계 ③ · 문서 85 · 서버 rpc_batch)
 *
 * 회원이 앱을 열면 요청 32개(최대 66개)가 같은 1초에 나가 앱 서버 연결 묶음(10개)이 차고 줄을 섰다.
 * 홈 함수들은 데운 연결에선 0.4~8ms 로 가볍지만 새로 열린 연결에선 함수마다 15~110ms 가 더 든다.
 * 그래서 20ms 안에 함께 나간 '회원 본인 읽기' RPC 를 5개씩 서버 함수 rpc_batch 하나로 보낸다.
 *
 * - 화면 코드는 그대로다: Supabase 클라이언트의 fetch 자리에서 원래 요청을 가로채, 묶음 결과로
 *   PostgREST 와 같은 모양의 응답(성공 200 + 본문 · 오류 상태 + {code, message, details, hint})을 만든다.
 * - 묶는 것: 아래 허용 목록의 POST /rest/v1/rpc/<함수> · 로그인한 회원 · Prefer 머리 없음 · 보통 JSON 응답.
 *   나머지(표 읽기 · 글쓰기 · .single() · count · 비로그인 TV)는 그대로 지나간다.
 * - 서버 스위치(app_settings.rpc_batch.mode)가 꺼져 있거나 대상이 아니면(PT503) · 함수가 없으면(404) ·
 *   로그인 문제(401/403)면 이 기기에서 6시간 묶기를 끄고(localStorage rpcBatchOffUntil), 그때 줄에 있던
 *   요청은 원래대로 하나씩 보낸다 — 대표님 계정만 켠 동안 회원은 6시간에 한 번만 묻는다.
 *   네트워크 오류 · 5xx 도 하나씩 다시 보낸다(끄지는 않는다).
 * - 묶음 안 한 함수가 '모르는 함수 · 모르는 인자 · 형 변환' 오류(42883 · 22023 · 22P02 · 42804)면
 *   그 요청만 원래대로 다시 보낸다 — 서버 허용 목록과 앱이 어긋나도 화면은 예전처럼.
 *
 * 허용 목록을 바꾸면 supabase/migrations/20261211003638_rpc_batch.sql 의 v_allow 도 같이(시험이 맞춰 본다).
 */

export const BATCHABLE_RPCS: readonly string[] = [
  "affirm_state", "dm_summary", "get_attendance_history", "get_community_home_strip",
  "get_division_ranking", "get_hall_of_fame", "get_level_cycle_progress", "get_levelup_rules",
  "get_member_license", "get_member_medals", "get_my_attendance_stats", "get_my_avatar_reward",
  "get_my_body_info", "get_my_card_deco", "get_my_cornerman_status", "get_my_fitness_extra",
  "get_my_growth", "get_my_handwrap_practice", "get_my_push_reward", "get_my_review_missions",
  "get_my_survey_rewards", "get_my_workout_fix", "get_my_workout_today", "get_today_birthdays",
  "goods_campaign_info", "goods_my_page", "member_guide_status", "my_guardian_state",
  "season_pass_state", "sparvid_rec_on",
];

/** 함께 나간 요청을 모으는 시간 */
export const BATCH_WINDOW_MS = 20;
/** 묶음 하나에 넣는 수 — 새 연결에선 묶음 안 함수가 차례로 돌므로 크게 묶지 않고 나란히 보낸다 */
export const BATCH_SIZE = 5;

/** 서버가 '이 계정은 묶기 꺼짐'(PT503 · 404 · 401/403)이라고 하면 이 기기에서 6시간은 묶지 않는다 */
export const OFF_STORAGE_KEY = "rpcBatchOffUntil";
export const OFF_FOR_MS = 6 * 60 * 60_000;

const RETRY_ALONE_CODES = new Set(["42883", "22023", "22P02", "42804"]);
const BATCHABLE = new Set(BATCHABLE_RPCS);

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type BatchResult = {
  ok: boolean;
  data?: unknown;
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
};

type Entry = {
  fn: string;
  args: Record<string, unknown>;
  input: RequestInfo | URL;
  init: RequestInit;
  headers: Headers;
  resolve: (r: Response) => void;
  reject: (e: unknown) => void;
  settled: boolean;
};

/** PostgREST 가 SQLSTATE 를 HTTP 상태로 바꾸는 규칙 중 앱이 만나는 것 */
export function statusForSqlState(code: string | undefined): number {
  if (!code) return 400;
  if (/^PT\d{3}$/.test(code)) return Number(code.slice(2));
  if (code === "42501") return 403;
  if (code === "42883" || code === "42P01") return 404;
  if (code === "23505" || code === "23503") return 409;
  if (code === "57014" || code.startsWith("53") || code.startsWith("XX")) return 500;
  return 400;
}

/** 묶음 결과 한 칸 → PostgREST 와 같은 모양의 응답 */
export function responseFromResult(r: BatchResult): Response {
  const headers = { "Content-Type": "application/json; charset=utf-8" };
  if (r.ok) return new Response(JSON.stringify(r.data ?? null), { status: 200, headers });
  return new Response(
    JSON.stringify({ code: r.code ?? null, message: r.message ?? "", details: r.details ?? null, hint: r.hint ?? null }),
    { status: statusForSqlState(r.code), headers },
  );
}

/** Authorization 의 JWT 가 로그인한 사용자(role authenticated)인지 — 비로그인 TV · 공개 키는 묶지 않는다 */
export function isUserJwt(authorization: string | null): boolean {
  if (!authorization?.startsWith("Bearer ")) return false;
  const parts = authorization.slice(7).split(".");
  if (parts.length !== 3) return false;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(b64 + "===".slice((b64.length + 3) % 4))) as { role?: string; sub?: string };
    return json.role === "authenticated" && typeof json.sub === "string";
  } catch {
    return false;
  }
}

function abortError(): DOMException {
  return new DOMException("The operation was aborted.", "AbortError");
}

/**
 * Supabase 클라이언트 global.fetch 로 넣는 묶는 fetch.
 * @param supabaseUrl 예: https://xxxx.supabase.co
 */
export function createBatchingFetch(
  supabaseUrl: string,
  baseFetch: FetchFn = (...a) => fetch(...a),
  storage: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage !== "undefined" ? localStorage : null,
): FetchFn & { isDisabled: () => boolean } {
  const rpcPrefix = `${supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/`;
  const batchUrl = `${rpcPrefix}rpc_batch`;
  let disabled = false;
  try {
    if (Number(storage?.getItem(OFF_STORAGE_KEY) ?? 0) > Date.now()) disabled = true;
  } catch { /* 저장소를 못 쓰는 기기 — 매번 서버가 정한다 */ }
  const turnOff = () => {
    disabled = true;
    try { storage?.setItem(OFF_STORAGE_KEY, String(Date.now() + OFF_FOR_MS)); } catch { /* 이 세션만 끈다 */ }
  };
  const queues = new Map<string, Entry[]>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const sendAlone = (e: Entry) => {
    if (e.settled) return;
    baseFetch(e.input, e.init).then(
      (r) => { if (!e.settled) { e.settled = true; e.resolve(r); } },
      (err) => { if (!e.settled) { e.settled = true; e.reject(err); } },
    );
  };

  const sendBatch = async (group: Entry[]) => {
    const live = group.filter((e) => !e.settled);
    if (live.length === 0) return;
    if (live.length === 1 || disabled) { live.forEach(sendAlone); return; }
    const headers = new Headers(live[0].headers);
    headers.set("Content-Type", "application/json");
    let res: Response;
    try {
      res = await baseFetch(batchUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_calls: live.map((e) => ({ fn: e.fn, args: e.args })) }),
      });
    } catch {
      live.forEach(sendAlone);
      return;
    }
    if (!res.ok) {
      let code: string | undefined;
      try { code = ((await res.json()) as { code?: string })?.code; } catch { /* 본문 없음 */ }
      // PT503 = 서버 스위치가 꺼졌거나 이 계정은 아직 대상이 아님(HTTP 503) · 404 = 함수 없음 · 401/403 = 로그인 문제
      if (res.status === 404 || res.status === 401 || res.status === 403 || res.status === 503 || code === "PT503") turnOff();
      live.forEach(sendAlone);
      return;
    }
    let results: BatchResult[] | null = null;
    try { results = (await res.json()) as BatchResult[]; } catch { results = null; }
    if (!Array.isArray(results) || results.length !== live.length) {
      live.forEach(sendAlone);
      return;
    }
    live.forEach((e, i) => {
      const r = results![i];
      if (!r || (!r.ok && r.code && RETRY_ALONE_CODES.has(r.code))) { sendAlone(e); return; }
      if (e.settled) return;
      e.settled = true;
      e.resolve(responseFromResult(r));
    });
  };

  const flush = (key: string) => {
    timers.delete(key);
    const q = queues.get(key) ?? [];
    queues.delete(key);
    for (let i = 0; i < q.length; i += BATCH_SIZE) void sendBatch(q.slice(i, i + BATCH_SIZE));
  };

  const batchingFetch = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (disabled || !init || (init.method ?? "GET").toUpperCase() !== "POST") return baseFetch(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(rpcPrefix)) return baseFetch(input, init);
    const fn = url.slice(rpcPrefix.length);
    if (!BATCHABLE.has(fn)) return baseFetch(input, init); // 물음표(쿼리) · 다른 함수 · rpc_batch 자신
    const headers = new Headers(init.headers);
    const accept = (headers.get("Accept") ?? "application/json").toLowerCase();
    if (headers.has("Prefer") || (accept !== "application/json" && accept !== "*/*")) return baseFetch(input, init);
    const authorization = headers.get("Authorization");
    if (!isUserJwt(authorization)) return baseFetch(input, init);
    let args: Record<string, unknown>;
    try {
      const parsed = typeof init.body === "string" ? JSON.parse(init.body) : init.body == null ? {} : null;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return baseFetch(input, init);
      args = parsed as Record<string, unknown>;
    } catch {
      return baseFetch(input, init);
    }
    const signal = init.signal;
    if (signal?.aborted) return Promise.reject(abortError());

    return new Promise<Response>((resolve, reject) => {
      const entry: Entry = { fn, args, input, init, headers, resolve, reject, settled: false };
      if (signal) {
        signal.addEventListener("abort", () => {
          if (entry.settled) return;
          entry.settled = true;
          reject(abortError());
        }, { once: true });
      }
      const key = authorization as string;
      const q = queues.get(key) ?? [];
      q.push(entry);
      queues.set(key, q);
      if (!timers.has(key)) timers.set(key, setTimeout(() => flush(key), BATCH_WINDOW_MS));
    });
  }) as FetchFn & { isDisabled: () => boolean };
  batchingFetch.isDisabled = () => disabled;
  return batchingFetch;
}

/**
 * 🚦 DB 요청 줄 세우기 (2026-12-22 대표님 「로그인후에 화면로딩이 30초넘게 … 발생하지않게」 · 문서 96)
 *
 * 12/22 12:50: 관리자 화면 하나가 요청 60여 개를 한꺼번에 보내 앱 서버의 DB 연결(약 10개)을 다 썼다.
 * 같은 때 로그인한 회원은 자기 차례가 올 때까지 최대 41초를 기다렸다.
 * → 한 기기는 한 번에 MAX_ACTIVE(6)개까지만 보내고 나머지는 이 기기 안에서 줄을 선다. 다른 사람 자리를 남겨 둔다.
 *   먼저: 로그인한 사람 정보 · 이용 동의 · 글쓰기(누른 단추가 기다리지 않게) / 나중에: 무거운 관리자 목록(한 번에 하나).
 * 요청 하나가 HOLD_MS 넘게 안 끝나면 그 자리는 비워 준다 — 하나가 막혀도 나머지가 멈추지 않게(요청은 계속 기다린다).
 *
 * 2026-12-29 「적은 사람이 쓰는데도 멈칫하면 안 돼」 (문서 85): 쉬던 서버에 요청 6개가 한꺼번에 가면 새 DB 연결 6개가 같은 순간
 * 열려 평소 0.03초짜리가 모두 1.3~5초 걸렸다. → ① 한동안 쉬었으면 START_ACTIVE(3)개로 시작해 하나 끝날 때마다 한 자리씩 늘린다
 * ② TV(/tv · /live-board)는 늘 TV_ACTIVE(2)개까지만 — 두 대가 같은 신호에 함께 움직인다.
 * /rest/v1/ 만 다룬다. 로그인(auth) · 파일 · 실시간 · 서버 함수는 그대로 지나간다.
 */

export const MAX_ACTIVE = 4;
export const HOLD_MS = 15_000;
export const START_ACTIVE = 3;
export const TV_ACTIVE = 2;
/** 이만큼 요청이 없었으면 다시 조금씩 시작 — 서버는 30초쯤 쉰 연결을 닫는다 */
export const IDLE_RESET_MS = 20_000;

/** 이 화면이 한 번에 보낼 수 있는 요청 수 */
export const activeLimitFor = (pathname: string): number => (/^\/(tv|live-board)(\/|$)/.test(pathname) ? TV_ACTIVE : MAX_ACTIVE);

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type Lane = "first" | "normal" | "later" | "heavy";

const HEAVY = /\/rpc\/(admin_member_list_v2|admin_branch_compare|get_body_info_entered|winback_candidates|winback_admin)\b/;
// 나중에: 화면에 바로 안 보이는 확인(팝업 · 보상 · 배지 · 운영 칸) — 보이는 칸의 요청이 먼저 나가게 (2026-12-23 · 문서 96)
const LATER =
  /\/rest\/v1\/(rpc\/(claim_invite_reward_v2|goods_campaign_info|goods_my_page|get_my_push_reward|get_my_survey_rewards|get_today_birthdays|sparvid_rec_on|sparvid_ring_ready|get_my_workout_fix|ops_clean_day|crm_scope|log_app_speed)\b|branch_survey_links\?)/;
const FIRST = /\/rest\/v1\/(profiles\?.*user_id=eq\.|user_roles\?.*user_id=eq\.|member_progress\?.*user_id=eq\.|rpc\/(get_my_marketing_consent|app_batch|add_survey_comment|reply_survey_response)\b)/;

export function laneOf(url: string, method: string): Lane {
  if (HEAVY.test(url)) return "heavy";
  if (FIRST.test(url)) return "first";
  if (LATER.test(url)) return "later";
  const m = method.toUpperCase();
  // 표에 바로 쓰는 요청(PATCH · DELETE · 표 POST)
  if (m === "PATCH" || m === "DELETE" || m === "PUT" || (m === "POST" && !url.includes("/rpc/"))) return "first";
  // 이름이 읽기가 아닌 서버 함수(승인 · 저장 등)
  if (m === "POST" && /\/rpc\/(approve|reject|claim|save|set|submit|send|mark|record)_/.test(url)) return "first";
  return "normal";
}

export function createQueuedFetch(base: FetchFn, maxActive = MAX_ACTIVE, holdMs = HOLD_MS, startActive = maxActive): FetchFn {
  const waiting: Record<Lane, Array<() => void>> = { first: [], normal: [], later: [], heavy: [] };
  let active = 0;
  let heavy = 0;
  let limit = Math.min(startActive, maxActive);
  let lastEnd = Date.now();

  const pump = () => {
    while (active < limit) {
      const lane: Lane | null = waiting.first.length
        ? "first"
        : waiting.normal.length
          ? "normal"
          : waiting.later.length
            ? "later"
            : waiting.heavy.length && heavy === 0
            ? "heavy"
            : null;
      if (!lane) return;
      active++;
      if (lane === "heavy") heavy++;
      waiting[lane].shift()!();
    }
  };

  return (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    // keepalive = 화면을 닫으며 보내는 요청 — 줄을 서면 못 나간다
    if (!url.includes("/rest/v1/") || init?.keepalive) return base(input, init);
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const lane = laneOf(url, method);
    const signal = init?.signal ?? null;

    return new Promise<Response>((resolve, reject) => {
      let started = false;
      const start = () => {
        started = true;
        signal?.removeEventListener("abort", onAbort);
        let held = true;
        const release = () => {
          if (!held) return;
          held = false;
          clearTimeout(timer);
          active--;
          if (limit < maxActive) limit++;
          lastEnd = Date.now();
          if (lane === "heavy") heavy--;
          pump();
        };
        const timer = setTimeout(release, holdMs);
        base(input, init).then(resolve, reject).finally(release);
      };
      const onAbort = () => {
        if (started) return;
        const i = waiting[lane].indexOf(start);
        if (i >= 0) waiting[lane].splice(i, 1);
        reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
      };
      if (signal?.aborted) return onAbort();
      signal?.addEventListener("abort", onAbort, { once: true });
      if (active === 0 && Date.now() - lastEnd > IDLE_RESET_MS) limit = Math.min(startActive, maxActive);
      waiting[lane].push(start);
      pump();
    });
  };
}

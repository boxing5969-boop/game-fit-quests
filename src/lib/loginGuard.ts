/**
 * 🔒 로그인 실패 5번 → 5분 쉬기 (2026-12-15 대표님 「마이복서 153 앱에 이거 적용하자」 보안 5가지 ② 무차별 대입 · 문서 90).
 *
 * 이 기기 · 이 아이디 기준으로 센다(아이디 원문은 남기지 않고 짧은 해시만). 30분 안에 아이디 · 비밀번호를 5번 틀리면
 * 5분 동안 로그인 단추가 서버를 부르지 않는다. 성공하면 바로 지운다.
 * 서버 쪽 문은 따로 있다: Supabase 로그인 한도(IP 마다 5분 150번) · 기록 찾기(claim-member-account · 30분 10번 잠금) ·
 * 휴대폰 인증번호(5번). 아이디마다 서버에서 잠그는 Supabase 훅은 Team 요금제부터라 이 파일이 앱 화면의 첫 문이다.
 */
export const LOGIN_MAX_FAILS = 5;
export const LOGIN_LOCK_MS = 5 * 60_000;
/** 이보다 오래된 실패는 잊는다 */
export const LOGIN_FAIL_WINDOW_MS = 30 * 60_000;

const KEY = "153login:guard";
type Rec = { n: number; at: number; until?: number };

/** 아이디 → 짧은 해시(djb2) — 기기에 아이디 원문을 남기지 않는다 */
export const loginIdKey = (id: string): string => {
  let h = 5381;
  for (const ch of id.toLowerCase().trim()) h = (((h << 5) + h) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36);
};

function readAll(): Record<string, Rec> {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, Rec>) : {};
  } catch {
    return {};
  }
}
function writeAll(m: Record<string, Rec>): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* 저장이 막힌 기기(사생활 보호 모드) — 이번 화면만 */
  }
}

/** 지금 쉬는 중이면 남은 ms, 아니면 0 */
export function loginLockLeftMs(id: string, now: number = Date.now()): number {
  const r = readAll()[loginIdKey(id)];
  return r?.until && r.until > now ? r.until - now : 0;
}

/** 아이디 · 비밀번호가 틀렸을 때 — 이번에 잠겼는지 · 잠기기 전까지 남은 횟수 */
export function recordLoginFail(id: string, now: number = Date.now()): { locked: boolean; left: number } {
  const m = readAll();
  const k = loginIdKey(id);
  const r = m[k];
  const fresh = r && !r.until && now - r.at < LOGIN_FAIL_WINDOW_MS ? r.n : 0;
  const n = fresh + 1;
  if (n >= LOGIN_MAX_FAILS) {
    m[k] = { n: 0, at: now, until: now + LOGIN_LOCK_MS };
  } else {
    m[k] = { n, at: now };
  }
  // 하루 지난 줄은 버린다
  for (const [kk, rr] of Object.entries(m)) if (now - (rr?.at ?? 0) > 24 * 3_600_000) delete m[kk];
  writeAll(m);
  return n >= LOGIN_MAX_FAILS ? { locked: true, left: 0 } : { locked: false, left: LOGIN_MAX_FAILS - n };
}

/** 로그인에 성공하면 그 아이디 기록을 지운다 */
export function clearLoginFails(id: string): void {
  const m = readAll();
  const k = loginIdKey(id);
  if (!(k in m)) return;
  delete m[k];
  writeAll(m);
}

/** 쉬는 동안 보여 줄 글 */
export const loginLockText = (leftMs: number): string =>
  `비밀번호를 ${LOGIN_MAX_FAILS}번 틀려서 ${Math.max(1, Math.ceil(leftMs / 60_000))}분 동안 로그인을 쉬어요. 비밀번호가 생각나지 않으면 아래 「비밀번호 찾기」를 눌러 주세요.`;

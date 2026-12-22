/**
 * 📌 마지막으로 본 내 정보 — 다시 켰을 때 서버를 기다리지 않고 홈부터 그린다 (2026-12-22 · 문서 96)
 *
 *   로그인해 둔 회원이 앱을 켜면: 이 기기에 남은 로그인 + 마지막 회원 · 역할 · 레벨로 바로 그리고, 뒤에서 새로 받아 바꾼다.
 *   서버가 느린 날에도 화면은 뜬다. 권한은 서버가 요청마다 다시 보므로 여기 값으로 열리는 자료는 없다.
 *   · 승인된 회원만 남긴다(승인 대기 화면은 늘 서버 답으로).  · 건강 메모 · 가입 동의 원문은 남기지 않는다.
 *   · 로그아웃하면 지운다.  · 14일이 지나면 쓰지 않는다.  · 로그인하고 돌아오는 주소(카카오 등)에서는 쓰지 않는다.
 */
import { readStoredUser } from "@/lib/firstLoad";
import { clearHomeCache } from "@/lib/homeCache";

const KEY = "153auth:last";
export const SNAPSHOT_MAX_MS = 14 * 24 * 60 * 60_000;
const DROP = ["health_notes", "signup_agreements"];

export interface AuthSnapshot<P = Record<string, unknown>, R = string, G = Record<string, unknown>> {
  uid: string;
  at: number;
  profile: P;
  role: R | null;
  progress: G | null;
}

const ls = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export function saveAuthSnapshot(s: Omit<AuthSnapshot, "at">, now = Date.now(), store = ls()): void {
  try {
    if (s.profile.user_id !== s.uid || s.profile.is_approved !== true) {
      store?.removeItem(KEY);
      return;
    }
    const profile = { ...s.profile };
    DROP.forEach((k) => delete profile[k]);
    store?.setItem(KEY, JSON.stringify({ ...s, profile, at: now }));
  } catch {
    /* 저장 공간이 없으면 다음에도 서버를 기다린다 */
  }
}

export function clearAuthSnapshot(store = ls()): void {
  clearHomeCache();
  try {
    store?.removeItem(KEY);
  } catch {
    /* noop */
  }
}

/** 로그인하고 돌아오는 주소인가 — 계정이 바뀔 수 있어 남은 정보를 쓰지 않는다 */
export const isAuthReturn = (search: string, hash: string): boolean =>
  /[?&](code|error|error_code)=/.test(search) || /(access_token|refresh_token|error)=/.test(hash);

/** 지금 로그인 기록과 같은 사람의 것이고 오래되지 않았을 때만 */
export function readAuthSnapshot(now = Date.now(), store = ls()): (AuthSnapshot & { user: { id: string } }) | null {
  try {
    if (isAuthReturn(window.location.search, window.location.hash)) return null;
    const user = readStoredUser(store ?? undefined);
    const s = JSON.parse(store?.getItem(KEY) ?? "null") as AuthSnapshot | null;
    if (!user || !s || s.uid !== user.id || !(now - s.at < SNAPSHOT_MAX_MS) || s.profile?.user_id !== user.id) return null;
    return { ...s, user };
  } catch {
    return null;
  }
}

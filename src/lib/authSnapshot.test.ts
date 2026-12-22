import { beforeEach, describe, expect, it } from "vitest";
import { SNAPSHOT_MAX_MS, clearAuthSnapshot, isAuthReturn, readAuthSnapshot, saveAuthSnapshot } from "./authSnapshot";

const ref = /^https?:\/\/([^.]+)\./.exec(import.meta.env.VITE_SUPABASE_URL ?? "")?.[1];
const login = (id: string) => localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify({ refresh_token: "r", user: { id } }));
const snap = (id: string, more = {}) => ({ uid: id, profile: { user_id: id, is_approved: true, name: "봄", health_notes: "무릎", ...more }, role: "member", progress: null });

describe.runIf(!!ref)("마지막으로 본 내 정보", () => {
  beforeEach(() => localStorage.clear());
  it("같은 사람이 다시 켜면 바로 쓴다 · 건강 메모는 남기지 않는다", () => {
    login("a");
    saveAuthSnapshot(snap("a"));
    expect(readAuthSnapshot()?.profile).toEqual({ user_id: "a", is_approved: true, name: "봄" });
  });
  it("다른 사람 · 로그인 없음 · 오래됨 · 로그아웃이면 쓰지 않는다", () => {
    saveAuthSnapshot(snap("a"), 1000);
    expect(readAuthSnapshot(1000)).toBeNull();
    login("b");
    expect(readAuthSnapshot(1000)).toBeNull();
    login("a");
    expect(readAuthSnapshot(1000)).not.toBeNull();
    expect(readAuthSnapshot(1000 + SNAPSHOT_MAX_MS)).toBeNull();
    clearAuthSnapshot();
    expect(readAuthSnapshot(1000)).toBeNull();
  });
  it("승인 대기 회원은 남기지 않는다", () => {
    login("a");
    saveAuthSnapshot(snap("a"));
    saveAuthSnapshot(snap("a", { is_approved: false }));
    expect(readAuthSnapshot()).toBeNull();
  });
  it("카카오에서 돌아오는 주소를 알아본다", () => {
    expect(isAuthReturn("?code=abc", "")).toBe(true);
    expect(isAuthReturn("", "#access_token=x")).toBe(true);
    expect(isAuthReturn("?sheet=review", "")).toBe(false);
  });
});

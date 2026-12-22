import { describe, expect, it } from "vitest";
import { parseMemberPage } from "./adminMemberPage";

describe("회원관리 목록 한 쪽", () => {
  it("서버 답을 화면 모양으로", () => {
    const page = parseMemberPage({ total: 734, unapproved: 2, body: { a: "2026-12-01T00:00:00Z" }, rows: [{ p: { user_id: "a", name: "봄" }, g: { current_level: 3 }, n: 1, r: "member", v: "google" }] });
    expect(page?.total).toBe(734);
    expect(page?.rows[0]).toMatchObject({ user_id: "a", pendingCount: 1, signupProvider: "google", prog: { current_level: 3 } });
    expect(page?.body.a).toBeTruthy();
  });
  it("모양이 다르면 null", () => {
    expect(parseMemberPage(null)).toBeNull();
    expect(parseMemberPage({ rows: [] })).toBeNull();
    expect(parseMemberPage({ total: 1, rows: [{ x: 1 }] })).toBeNull();
  });
});

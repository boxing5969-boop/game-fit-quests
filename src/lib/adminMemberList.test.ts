import { describe, expect, it } from "vitest";
import { parseAdminMemberList } from "./adminMemberList";

describe("parseAdminMemberList — 회원관리 회원 목록 서버 답 (문서 85)", () => {
  it("한 칸을 화면 모양으로 바꾼다", () => {
    const rows = parseAdminMemberList([
      {
        p: { user_id: "u1", name: "가나", branch_name: "153복싱짐 선릉역점" },
        g: { user_id: "u1", current_rank: "blue", current_level: 3 },
        n: 2,
        r: "member",
        v: "google",
      },
      { p: { user_id: "u2", name: "다라" }, g: null, n: 0, r: "super_admin", v: "email" },
    ]);
    expect(rows).not.toBeNull();
    expect(rows).toHaveLength(2);
    expect(rows![0].profile.user_id).toBe("u1");
    expect(rows![0].prog?.current_rank).toBe("blue");
    expect(rows![0].pendingCount).toBe(2);
    expect(rows![0].signupProvider).toBe("google");
    expect(rows![1].prog).toBeNull();
    expect(rows![1].memberRole).toBe("super_admin");
  });

  it("빈 칸은 기본값(대기 0 · member · email)", () => {
    const rows = parseAdminMemberList([{ p: { user_id: "u3" } }]);
    expect(rows).toEqual([
      { profile: { user_id: "u3" }, prog: null, pendingCount: 0, memberRole: "member", signupProvider: "email" },
    ]);
  });

  it("회원이 없으면 빈 배열", () => {
    expect(parseAdminMemberList([])).toEqual([]);
  });

  it("모양이 다르면 null — 화면은 예전 길로 받는다", () => {
    expect(parseAdminMemberList(null)).toBeNull();
    expect(parseAdminMemberList({ rows: [] })).toBeNull();
    // 옛 판(jsonb · 회원 칸 + _prog) 모양
    expect(parseAdminMemberList([{ user_id: "u1", _prog: null, _pending: 0 }])).toBeNull();
    expect(parseAdminMemberList([{ p: { name: "user_id 없음" } }])).toBeNull();
  });
});

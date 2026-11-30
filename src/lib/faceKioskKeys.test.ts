import { describe, expect, it } from "vitest";
import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";
import {
  branchShort, groupKey, keyMadeLabel, kioskKeyErrorText, kioskKeyInvokeError, kioskUrl, kioskUrlLabel,
  normalizeKioskKey, parseKeyBranches,
} from "./faceKioskKeys";

// 시험 키는 지어낸 값만 쓴다(실제 키 금지)
const FAKE_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef";

describe("faceKioskKeys", () => {
  it("키오스크 주소 · 지점 짧은 이름", () => {
    expect(kioskUrl("sunreung")).toBe("https://myboxer153.com/face-kiosk/sunreung");
    expect(kioskUrlLabel("jamsil")).toBe("myboxer153.com/face-kiosk/jamsil");
    expect(branchShort("153복싱짐 선릉역점")).toBe("선릉역점");
    expect(branchShort("153복싱짐")).toBe("153복싱짐");
  });

  it("4자씩 띄워 보이고 · 키오스크는 빈칸을 모두 뺀다", () => {
    const shown = groupKey(FAKE_KEY);
    expect(shown.split(" ")).toHaveLength(12);
    expect(normalizeKioskKey(shown)).toBe(FAKE_KEY);
    expect(normalizeKioskKey(`  ${FAKE_KEY.slice(0, 8)}\n${FAKE_KEY.slice(8)} `)).toBe(FAKE_KEY);
    expect(groupKey("")).toBe("");
  });

  it("만든 시각은 한국 시각", () => {
    expect(keyMadeLabel("2026-11-30T09:31:00Z")).toBe("11월 30일 18:31에 만든 키");
    expect(keyMadeLabel("2026-08-03T16:05:00Z")).toBe("8월 4일 01:05에 만든 키");
    expect(keyMadeLabel(null)).toBe("");
    expect(keyMadeLabel("아님")).toBe("");
  });

  it("list 답 — 모양이 틀린 줄은 버린다", () => {
    const rows = parseKeyBranches({
      ok: true,
      branches: [
        { branch_id: "b1", name: "153복싱짐 선릉역점", code: "sunreung", has_key: true, key_updated_at: "2026-08-04T00:00:00Z" },
        { branch_id: "b2", name: "153복싱짐 강남점", code: null, has_key: "yes" },
        { name: "id 없음" },
      ],
    });
    expect(rows).toEqual([
      { branch_id: "b1", name: "153복싱짐 선릉역점", code: "sunreung", has_key: true, key_updated_at: "2026-08-04T00:00:00Z" },
      { branch_id: "b2", name: "153복싱짐 강남점", code: null, has_key: false, key_updated_at: null },
    ]);
    expect(parseKeyBranches(null)).toEqual([]);
  });

  it("오류 → 화면 말", async () => {
    const http = (status: number, body?: unknown) =>
      new FunctionsHttpError(new Response(body === undefined ? "" : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
    expect(await kioskKeyInvokeError(http(403, { error: "forbidden" }))).toBe("대표님(전체관리자) 계정에서만 볼 수 있어요");
    expect(await kioskKeyInvokeError(http(401))).toBe("다시 로그인해 주세요");
    expect(await kioskKeyInvokeError(http(502, { error: "os_write_failed" }))).toBe("새 키를 저장하지 못했어요. 지금 키는 그대로예요");
    expect(await kioskKeyInvokeError(new FunctionsFetchError(new Error("x")))).toBe("인터넷 연결을 확인하고 다시 눌러 주세요");
    expect(kioskKeyErrorText("모름")).toBe("처리하지 못했어요. 잠시 뒤 다시 눌러 주세요");
  });
});

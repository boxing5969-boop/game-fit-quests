import { beforeEach, describe, expect, it } from "vitest";
import {
  LOGIN_LOCK_MS,
  LOGIN_MAX_FAILS,
  clearLoginFails,
  loginIdKey,
  loginLockLeftMs,
  loginLockText,
  recordLoginFail,
} from "./loginGuard";
import { pgrstValue, safeDecodeURIComponent } from "./pgrstFilter";

describe("로그인 실패 5번 → 5분 쉬기 (보안 5가지 ②)", () => {
  beforeEach(() => window.localStorage.clear());

  it("5번째 실패에서 잠기고 5분 뒤 풀린다 · 남은 횟수를 알려 준다", () => {
    const t0 = 1_000_000;
    for (let i = 1; i < LOGIN_MAX_FAILS; i++) {
      const r = recordLoginFail("Hajun_01", t0 + i);
      expect(r).toEqual({ locked: false, left: LOGIN_MAX_FAILS - i });
    }
    expect(loginLockLeftMs("hajun_01", t0 + 10)).toBe(0);
    expect(recordLoginFail("hajun_01 ", t0 + 20)).toEqual({ locked: true, left: 0 }); // 대소문자 · 공백 같은 아이디
    expect(loginLockLeftMs("HAJUN_01", t0 + 20)).toBe(LOGIN_LOCK_MS);
    expect(loginLockLeftMs("hajun_01", t0 + 20 + LOGIN_LOCK_MS)).toBe(0);
    // 풀린 뒤에는 처음부터 다시 센다
    expect(recordLoginFail("hajun_01", t0 + 30 + LOGIN_LOCK_MS)).toEqual({ locked: false, left: LOGIN_MAX_FAILS - 1 });
  });

  it("다른 아이디는 따로 · 성공하면 지움 · 30분 지난 실패는 잊음 · 아이디 원문은 저장하지 않음", () => {
    recordLoginFail("a_user", 0);
    recordLoginFail("b_user", 0);
    expect(recordLoginFail("a_user", 1).left).toBe(LOGIN_MAX_FAILS - 2);
    clearLoginFails("a_user");
    expect(recordLoginFail("a_user", 2).left).toBe(LOGIN_MAX_FAILS - 1);
    expect(recordLoginFail("b_user", 31 * 60_000).left).toBe(LOGIN_MAX_FAILS - 1);
    const raw = window.localStorage.getItem("153login:guard") ?? "";
    expect(raw).not.toContain("a_user");
    expect(raw).toContain(loginIdKey("a_user"));
  });

  it("저장소가 깨져도 던지지 않는다 · 쉬는 글", () => {
    window.localStorage.setItem("153login:guard", "{깨짐");
    expect(loginLockLeftMs("x_user")).toBe(0);
    expect(recordLoginFail("x_user").locked).toBe(false);
    expect(loginLockText(4 * 60_000 + 1)).toContain("5분 동안");
    expect(loginLockText(10_000)).toContain("1분 동안");
  });
});

describe("PostgREST 필터 값 (보안 5가지 ①)", () => {
  it("쉼표 · 괄호 · 따옴표 · 역슬래시가 필터 문법을 바꾸지 못하게 감싼다", () => {
    expect(pgrstValue("seolleung")).toBe('"seolleung"');
    expect(pgrstValue("a,b),or(id.neq.0")).toBe('"a,b),or(id.neq.0"');
    expect(pgrstValue('say "hi"')).toBe('"say \\"hi\\""');
    expect(pgrstValue("back\\slash")).toBe('"back\\\\slash"');
  });
  it("깨진 % 글자는 원래 글 그대로", () => {
    expect(safeDecodeURIComponent("%E1%84%")).toBe("%E1%84%");
    expect(safeDecodeURIComponent("%EC%84%A0%EB%A6%89")).toBe("선릉");
  });
});

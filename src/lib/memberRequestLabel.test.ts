import { describe, expect, it } from "vitest";
import { phoneTail, requestMemberPath, requestNameLine } from "./memberRequestLabel";

describe("수강권 신청함 이름 줄", () => {
  it("실명을 앞에, 앱 이름이 다르면 작게", () => {
    expect(requestNameLine({ name: "김민준", nickname: "별빛" }, "별빛")).toEqual({ main: "김민준", sub: "별빛" });
  });
  it("실명과 앱 이름이 같으면 하나만", () => {
    expect(requestNameLine({ name: "김민준", nickname: "김민준" }, "김민준")).toEqual({ main: "김민준", sub: null });
  });
  it("실명이 없으면 신청에 적힌 이름 → 닉네임 → 회원", () => {
    expect(requestNameLine({ name: "", nickname: "TESTER" }, "TESTER")).toEqual({ main: "TESTER", sub: null });
    expect(requestNameLine(null, "별빛")).toEqual({ main: "별빛", sub: null });
    expect(requestNameLine(undefined, null)).toEqual({ main: "회원", sub: null });
    expect(requestNameLine({ name: "  ", nickname: " 별명 " }, "")).toEqual({ main: "별명", sub: null });
  });
  it("프로필을 못 읽어도 신청 이름은 앱 이름으로", () => {
    expect(requestNameLine({ name: "김민준" }, "별빛")).toEqual({ main: "김민준", sub: "별빛" });
  });
  it("전화 뒤 4자리", () => {
    expect(phoneTail("010-1234-5678")).toBe("5678");
    expect(phoneTail("01012345678")).toBe("5678");
    expect(phoneTail("12")).toBeNull();
    expect(phoneTail(null)).toBeNull();
  });
  it("누르면 회원 상세 수강권 칸", () => {
    expect(requestMemberPath("u1")).toBe("/manager/member/u1?tab=pass");
  });
});

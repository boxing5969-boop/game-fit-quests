import { describe, expect, it } from "vitest";
import { popupLook } from "@/lib/boardPopupLook";

const base = { boardPhotos: true, avatarUrl: "https://x/p.jpg", hasCharacter: true, pref: "auto" as const, kid: false };

describe("TV 입장 환영 화면 — 사진 · 캐릭터", () => {
  it("성인은 캐릭터가 있어도 사진 (2026-12-22)", () => {
    expect(popupLook(base)).toEqual({ avatar: "https://x/p.jpg", smallPhoto: null });
  });
  it("카드 표시 '사진' — 지금처럼 사진 먼저 · '캐릭터' — 사진을 내보이지 않는다", () => {
    expect(popupLook({ ...base, pref: "photo" })).toEqual({ avatar: "https://x/p.jpg", smallPhoto: null });
    expect(popupLook({ ...base, pref: "character" })).toEqual({ avatar: null, smallPhoto: null });
  });
  it("캐릭터가 없으면 사진(시범 지점) · 사진도 없으면 둘 다 없음", () => {
    expect(popupLook({ ...base, hasCharacter: false })).toEqual({ avatar: "https://x/p.jpg", smallPhoto: null });
    expect(popupLook({ ...base, hasCharacter: false, avatarUrl: null })).toEqual({ avatar: null, smallPhoto: null });
  });
  it("아이 회원 — 사진을 쓰지 않는다", () => {
    expect(popupLook({ ...base, kid: true })).toEqual({ avatar: null, smallPhoto: null });
    expect(popupLook({ ...base, kid: true, pref: "photo" })).toEqual({ avatar: null, smallPhoto: null });
    expect(popupLook({ ...base, kid: true, hasCharacter: false })).toEqual({ avatar: null, smallPhoto: null });
  });
  it("사진을 안 쓰는 지점 TV — 사진 없음", () => {
    expect(popupLook({ ...base, boardPhotos: false })).toEqual({ avatar: null, smallPhoto: null });
    expect(popupLook({ ...base, boardPhotos: false, hasCharacter: false })).toEqual({ avatar: null, smallPhoto: null });
  });
  it("모르는 표시 값은 auto", () => {
    expect(popupLook({ ...base, pref: undefined })).toEqual({ avatar: "https://x/p.jpg", smallPhoto: null });
  });
});

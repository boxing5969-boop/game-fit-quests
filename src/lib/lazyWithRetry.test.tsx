import { Suspense } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { firstPageOf, BranchManagerHome, HomePage, MissionsPage } from "./firstPage";
import { lazyWithRetry } from "./lazyWithRetry";

const Page = () => <p>훈련 화면</p>;
const seen = vi.fn();
const Logo = () => {
  seen();
  return <p>로고</p>;
};
const show = (C: ReturnType<typeof lazyWithRetry<typeof Page>>) =>
  render(
    <Suspense fallback={<Logo />}>
      <C />
    </Suspense>,
  );

describe("lazyWithRetry — 미리 받아 둔 화면은 로고 없이 바로", () => {
  it("미리 받아 두면 기다리는 화면을 한 번도 그리지 않는다", async () => {
    seen.mockClear();
    const factory = vi.fn(async () => ({ default: Page }));
    const C = lazyWithRetry(factory);
    await C.preload();
    show(C);
    expect(screen.getByText("훈련 화면")).toBeTruthy();
    expect(seen).not.toHaveBeenCalled();
    expect(factory).toHaveBeenCalledTimes(1);
  });
  it("안 받아 두었으면 예전처럼 기다렸다가 그린다", async () => {
    seen.mockClear();
    show(lazyWithRetry(async () => ({ default: Page })));
    expect(seen).toHaveBeenCalled();
    expect(await screen.findByText("훈련 화면")).toBeTruthy();
  });
  it("미리 받기에 실패해도 오류를 내지 않고, 열 때 다시 받는다", async () => {
    let n = 0;
    const C = lazyWithRetry(async () => {
      if (n++ === 0) throw new Error("Failed to fetch dynamically imported module: /assets/x.js");
      return { default: Page };
    });
    await expect(C.preload()).resolves.toBeUndefined();
    show(C);
    expect(await screen.findByText("훈련 화면")).toBeTruthy();
  });
});

describe("켜자마자 그릴 화면", () => {
  it("앱 아이콘(「/」)은 회원이면 홈 · 코치진이면 관리 화면", () => {
    expect(firstPageOf("/", "member")).toBe(HomePage);
    expect(firstPageOf("/", null)).toBe(HomePage);
    expect(firstPageOf("/", "coach")).toBe(BranchManagerHome);
    expect(firstPageOf("/home", "coach")).toBe(HomePage);
  });
  it("끝에 / 가 붙어도 같고, 모르는 주소는 기다리지 않는다", () => {
    expect(firstPageOf("/missions/", "member")).toBe(MissionsPage);
    expect(firstPageOf("/tv/sunreung/1", null)).toBeNull();
    expect(firstPageOf("/signup", null)).toBeNull();
  });
});

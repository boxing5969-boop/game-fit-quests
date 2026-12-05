import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useKeyboardViewport } from "./useKeyboardViewport";

// 키보드가 화면을 덮는 브라우저(안드로이드 크롬 · 삼성 인터넷 · 아이폰) 흉내 — 페이지 높이는 그대로, 보이는 영역만 줄어든다
class FakeViewport extends EventTarget {
  height = 800;
  offsetTop = 0;
  scale = 1;
}

describe("키보드가 덮을 때 보이는 영역 (2026-12-05 톡방 입력 칸 오류)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("키보드가 올라오면 { 높이, 위치 } · 화면이 밀리면 위치를 따라가고 · 내려가면 null", () => {
    const vv = new FakeViewport();
    vi.stubGlobal("visualViewport", vv);
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => undefined);

    const { result } = renderHook(() => useKeyboardViewport());
    expect(result.current).toBeNull();

    act(() => {
      vv.height = 450;
      vv.offsetTop = 0;
      vv.dispatchEvent(new Event("resize"));
    });
    expect(result.current).toEqual({ h: 450, top: 0 });

    // 입력 칸을 다시 눌러 브라우저가 화면을 밀어 올리면 → 화면도 그 자리에 붙는다
    act(() => {
      vv.offsetTop = 120;
      vv.dispatchEvent(new Event("scroll"));
    });
    expect(result.current).toEqual({ h: 450, top: 120 });

    act(() => {
      vv.height = 800;
      vv.offsetTop = 0;
      vv.dispatchEvent(new Event("resize"));
    });
    expect(result.current).toBeNull();
  });

  it("손가락으로 확대한 상태는 키보드로 보지 않는다", () => {
    const vv = new FakeViewport();
    vi.stubGlobal("visualViewport", vv);
    vi.stubGlobal("innerHeight", 800);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    const { result } = renderHook(() => useKeyboardViewport());
    act(() => {
      vv.scale = 2;
      vv.height = 400;
      vv.dispatchEvent(new Event("resize"));
    });
    expect(result.current).toBeNull();
  });
});

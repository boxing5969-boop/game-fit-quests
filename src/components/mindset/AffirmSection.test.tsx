import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mutate = vi.fn();
const enable = vi.fn();
let pushKind: "on" | "off" = "off";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/hooks/usePushNotifications", () => ({
  usePushNotifications: () => ({ state: { kind: pushKind }, busy: null, enable }),
  deniedHelp: () => "설정에서 허용",
}));
vi.mock("@/lib/affirm153", async (orig) => {
  const real = await orig<typeof import("@/lib/affirm153")>();
  return {
    ...real,
    useAffirmState: () => ({
      isLoading: false,
      isError: false,
      data: real.parseAffirmState({
        day: "2026-12-06",
        items: [
          { id: "c01", cat: "confidence", text: "나는 오늘도 한 걸음 더" },
          { id: "c02", cat: "confidence", text: "내 주먹에는 시간이 실려 있다" },
        ],
        settings: { push_on: false, times: [450, 750, 1260], cats: ["confidence", "steady", "diet", "mental", "thanks", "proverb"] },
        favs: [],
        hidden: [],
        mine: [],
        today: { id: "c01", cat: "confidence", text: "나는 오늘도 한 걸음 더" },
      }),
    }),
    useAffirmAction: () => ({ mutate, isPending: false }),
  };
});

import AffirmSection from "./AffirmSection";

describe("153마인드셋 「확언」 칸 (2026-12-05)", () => {
  beforeEach(() => {
    mutate.mockClear();
    enable.mockClear();
    pushKind = "off";
  });

  it("오늘의 확언 · 다른 확언 · 1분 명상", () => {
    const onMeditate = vi.fn();
    render(<AffirmSection onMeditate={onMeditate} />);
    expect(screen.getByText("나는 오늘도 한 걸음 더")).toBeInTheDocument();
    expect(screen.getByText(/오늘의 확언 · 자신감/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /다른 확언/ }));
    expect(screen.getByText("내 주먹에는 시간이 실려 있다")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /1분 명상/ }));
    expect(onMeditate).toHaveBeenCalledWith(expect.objectContaining({ id: "affirm-1m", closing: "내 주먹에는 시간이 실려 있다" }));
  });

  it("즐겨찾기 · 그만 보기는 서버로", () => {
    render(<AffirmSection onMeditate={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { pressed: false, name: /즐겨찾기/ }));
    expect(mutate).toHaveBeenLastCalledWith({ kind: "mark", item: "c01", mark: "fav" }, expect.anything());
    fireEvent.click(screen.getByRole("button", { name: /그만 보기/ }));
    expect(mutate).toHaveBeenLastCalledWith({ kind: "mark", item: "c01", mark: "hide" }, expect.anything());
  });

  it("확언 알림을 켜면 — 휴대폰 알림이 꺼져 있으면 같은 누름에서 켜고 · 시간 3개로 저장", () => {
    render(<AffirmSection onMeditate={vi.fn()} />);
    fireEvent.click(screen.getByRole("switch", { name: /확언 알림/ }));
    expect(enable).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenLastCalledWith(
      { kind: "settings", push_on: true, times: [450, 750, 1260], cats: ["confidence", "steady", "diet", "mental", "thanks", "proverb"] },
      expect.anything(),
    );
  });

  it("카테고리 카드를 누르면 잠금화면처럼 보기 · ✓ 는 섞기 저장", async () => {
    render(<AffirmSection onMeditate={vi.fn()} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "자신감 섞기" }));
    expect(mutate).toHaveBeenLastCalledWith(
      { kind: "settings", push_on: false, times: [450, 750, 1260], cats: ["steady", "diet", "mental", "thanks", "proverb"] },
      expect.anything(),
    );
    fireEvent.click(screen.getByRole("button", { name: /크게 보기/ }));
    const dlg = await screen.findByRole("dialog", { name: "확언 잠금화면처럼 보기" });
    expect(dlg).toHaveTextContent("나는 오늘도 한 걸음 더");
    fireEvent.click(screen.getAllByRole("button", { name: "다음 확언" })[0]);
    expect(dlg).toHaveTextContent("내 주먹에는 시간이 실려 있다");
  });

  it("휴대폰 알림이 이미 켜져 있으면 다시 묻지 않는다", () => {
    pushKind = "on";
    render(<AffirmSection onMeditate={vi.fn()} />);
    fireEvent.click(screen.getByRole("switch", { name: /확언 알림/ }));
    expect(enable).not.toHaveBeenCalled();
  });
});

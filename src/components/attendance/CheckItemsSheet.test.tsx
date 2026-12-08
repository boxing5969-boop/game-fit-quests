import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CheckItem } from "@/lib/calendarChecks";

// (12/08 스케줄러) 하루만 · 매월 · 기간 · 알림 · 내일로 · 오늘로 · 순서
const TODAY = "2026-12-08"; // 화요일
const saveM = vi.fn();
const moveM = vi.fn();
const orderM = vi.fn();
const idle = { isPending: false };

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/components/ui/drawer", () => ({
  Drawer: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  DrawerContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DrawerHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DrawerTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DrawerDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
}));
vi.mock("@/services/calendarCheckService", () => ({
  useMyHabits: () => ({ data: { on: true, today: TODAY, monday: "2026-12-07", items: [], todos: [] } }),
  useSaveCheckItem: () => ({ ...idle, mutateAsync: saveM }),
  useRemoveCheckItem: () => ({ ...idle, mutateAsync: vi.fn() }),
  useMoveCheckDay: () => ({ ...idle, mutate: moveM }),
  useSetCheckOrder: () => ({ ...idle, mutate: orderM }),
  useSaveTodo: () => ({ ...idle, mutate: vi.fn() }),
  useSetTodoDone: () => ({ ...idle, mutate: vi.fn() }),
  useRemoveTodo: () => ({ ...idle, mutate: vi.fn() }),
  useSetCalendarNudge: () => ({ ...idle, mutate: vi.fn() }),
  useSetWeeklyRecap: () => ({ ...idle, mutate: vi.fn() }),
}));

import CheckItemsSheet from "./CheckItemsSheet";

const w = (o: Partial<CheckItem>): CheckItem => ({
  id: "x",
  label: "보고",
  target: null,
  unit: null,
  weekdays: null,
  weekGoal: null,
  createdOn: "2026-12-01",
  archivedOn: null,
  kind: "work",
  ...o,
});
const ONCE = w({ id: "once", label: "견적서 보내기", startOn: TODAY, endOn: TODAY, remindAt: "10:00" });
const TUE = w({ id: "tue", label: "주간 회의", weekdays: [2], startOn: "2026-12-01", endOn: "2026-12-31" });
const MONTH = w({ id: "month", label: "급여 정산", monthDays: [25, 32], startOn: "2026-12-01" });
const MISSED = w({ id: "missed", label: "세금계산서", startOn: "2026-12-05", endOn: "2026-12-05" });
const ENDED = w({ id: "ended", label: "끝난 일", startOn: "2026-11-20", endOn: "2026-11-20" });

const show = (items: CheckItem[], days = new Map<string, { done: string[] }>()) =>
  render(<CheckItemsSheet open onOpenChange={() => {}} items={items} initialKind="work" days={days} />);

describe("나만의 체크 시트 — 스케줄러 (12/08)", () => {
  beforeEach(() => {
    saveM.mockReset();
    moveM.mockReset();
    orderM.mockReset();
  });

  it("목록 — 오늘만 · 매주 화 · 기간 · 매월 · 알림 시각 · 끝난 하루만은 없음 · 업무 10개", () => {
    show([ONCE, TUE, MONTH, ENDED]);
    const list = screen.getByRole("list", { name: "지금 있는 업무 체크" });
    expect(within(list).getByText("오늘만")).toBeTruthy();
    expect(within(list).getByText("매주 화 · 12/31까지")).toBeTruthy();
    expect(within(list).getByText("매월 25일 · 말일")).toBeTruthy();
    expect(within(list).queryByText("끝난 일")).toBeNull();
    expect(screen.getByRole("tab", { name: /업무/ }).textContent).toContain("3/10");
  });

  it("오늘만 체크 — 아직이면 「내일로」 · 했으면 없음", () => {
    const { unmount } = show([ONCE]);
    fireEvent.click(screen.getByRole("button", { name: "내일로" }));
    expect(moveM).toHaveBeenCalledWith({ id: "once", day: "2026-12-09" }, expect.anything());
    unmount();
    show([ONCE], new Map([[TODAY, { done: ["once"] }]]));
    expect(screen.queryByRole("button", { name: "내일로" })).toBeNull();
  });

  it("지난 하루만(6일 안 · 안 한 것) — 「오늘로」", () => {
    show([MISSED, TUE]);
    const sec = screen.getByRole("region", { name: "지난 하루만 체크" });
    fireEvent.click(within(sec).getByRole("button", { name: "오늘로" }));
    expect(moveM).toHaveBeenCalledWith({ id: "missed", day: TODAY }, expect.anything());
  });

  it("순서 바꾸기 — 위 · 아래 → 새 순서로", () => {
    show([ONCE, TUE, MONTH]);
    fireEvent.click(screen.getByRole("button", { name: "순서 바꾸기" }));
    fireEvent.click(screen.getByRole("button", { name: "급여 정산 위로" }));
    expect(orderM).toHaveBeenCalledWith(["once", "month", "tue"], expect.anything());
    expect((screen.getByRole("button", { name: "견적서 보내기 위로" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("만들기 — 언제? 5가지 · 하루만(내일) · 알림 시각 → 한 번에 저장", async () => {
    show([]);
    const radios = screen.getByRole("radiogroup", { name: "언제 체크하나" });
    expect(within(radios).getAllByRole("radio").map((r) => r.textContent)).toEqual(["매일", "요일", "주 n번", "매월", "하루만"]);
    fireEvent.change(screen.getByLabelText("무엇을 할까요?"), { target: { value: "견적서 보내기" } });
    fireEvent.click(within(radios).getByRole("radio", { name: "하루만" }));
    fireEvent.click(within(screen.getByRole("group", { name: "하루만 체크할 날" })).getByRole("button", { name: "내일" }));
    expect(screen.getByText("내일만 체크해요 · 지나면 목록에서 정리돼요")).toBeTruthy();
    expect(screen.queryByText("기간")).toBeNull(); // 하루만은 기간 칸 없음
    fireEvent.click(screen.getByRole("button", { name: /시각 정하기/ }));
    expect((screen.getByLabelText("알림 시각") as HTMLInputElement).value).toBe("09:00");
    fireEvent.click(screen.getByRole("button", { name: "업무 체크 만들기" }));
    await vi.waitFor(() => expect(saveM).toHaveBeenCalled());
    expect(saveM.mock.calls[0][0].draft).toMatchObject({ schedule: "once", onceDay: "2026-12-09", remind: "09:00", label: "견적서 보내기" });
  });

  it("만들기 — 매월 10일 · 말일 · 끝날", async () => {
    show([]);
    fireEvent.change(screen.getByLabelText("무엇을 할까요?"), { target: { value: "정산" } });
    fireEvent.click(screen.getByRole("radio", { name: "매월" }));
    const grid = screen.getByRole("group", { name: "매월 며칠" });
    fireEvent.click(within(grid).getByRole("button", { name: "10" }));
    fireEvent.click(within(grid).getByRole("button", { name: "말일" }));
    expect(screen.getByText("매월 10일 · 말일 체크해요")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("끝날 고르기"), { target: { value: "2027-06-30" } });
    fireEvent.click(screen.getByRole("button", { name: "업무 체크 만들기" }));
    await vi.waitFor(() => expect(saveM).toHaveBeenCalled());
    expect(saveM.mock.calls[0][0].draft).toMatchObject({ schedule: "month", monthDays: [10, 32], end: "2027-06-30" });
  });

  it("검사 — 이미 시작한 체크의 시작일은 그대로 보임(바꾸는 칸 없음)", () => {
    show([TUE]);
    fireEvent.click(within(screen.getByRole("list", { name: "지금 있는 업무 체크" })).getByRole("button", { name: "고치기" }));
    expect(screen.getByText("12/1부터")).toBeTruthy();
    expect(screen.queryByLabelText("시작일 고르기")).toBeNull();
  });
});

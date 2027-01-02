import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReportDate } from "@/hooks/useDailyOpsReport";
import DailyReportCard from "./DailyReportCard";
import TodayListPanel from "./manager/TodayListPanel";

const db = vi.hoisted(() => ({ read: vi.fn(), where: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from(table: string) {
      const filter = (...args: unknown[]) => {
        db.where(table, ...args);
        return q;
      };
      const q = {
        select: filter, gte: filter, eq: filter, not: filter, is: filter, in: filter, order: filter, limit: filter,
        then: (done: (value: unknown) => void) => Promise.resolve(db.read(table)).then(done),
      };
      return q;
    },
  },
}));

const props = { day: "2027-01-04", branchName: "A", isSuperAdmin: false };
const offline = { data: null, error: { message: "offline" } };
function show(view = <DailyReportCard {...props} enabled />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(<QueryClientProvider client={client}><MemoryRouter>{view}</MemoryRouter></QueryClientProvider>);
}
const number = (name: string) => screen.getByText(name).closest("button");
beforeEach(() => {
  db.where.mockClear();
  db.read.mockReset().mockReturnValue({ data: [], count: 0 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("운영 리포트", () => {
  it("한국 자정에 날짜를 넘기고 화면을 닫을 때 타이머를 해제한다", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-03T14:59:59Z"));
    const { result, unmount } = renderHook(useReportDate);
    expect(result.current).toBe("2027-01-03");
    act(() => vi.advanceTimersByTime(1100));
    expect(result.current).toBe(props.day);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("출석 오류와 0명을 구별하고 정상 신규는 그대로 표시한다", async () => {
    db.read.mockImplementation((table) => table === "attendance_logs" ? offline : { data: [], count: 3 });
    show();
    const retry = await screen.findByRole("button", { name: "다시 확인" });
    expect(number("출석")).toHaveTextContent("–");
    expect(number("신규")).toHaveTextContent("3");
    expect(db.where).toHaveBeenCalledWith("profiles", "created_at", "2027-01-03T15:00:00.000Z");
    expect(db.where).toHaveBeenCalledWith("profiles", "is_staff", "is", true);
    expect(db.where).toHaveBeenCalledWith("profiles", "merged_into", null);
    expect(db.where).toHaveBeenCalledWith("profiles", "account_kind", null);
    expect(db.read).toHaveBeenCalledTimes(3);
    db.read.mockReturnValue({ data: [], count: 0 });
    fireEvent.click(retry);
    await waitFor(() => expect(number("출석")).toHaveTextContent("0"));
  });

  it("직원 구분 실패 때 방문자를 확정하지 않고 복구 후 중복과 직원을 뺀다", async () => {
    let unavailable = true;
    db.read.mockImplementation((table) => {
      if (table === "attendance_logs") return { count: 3, data: ["a", "a", "b"].map(user_id => ({ user_id })) };
      if (table === "public_profiles") return unavailable ? offline : { data: [{ user_id: "a", is_staff: null }, { user_id: "b", is_staff: true }] };
      return { data: [], count: 0 };
    });
    show();
    const retry = await screen.findByRole("button", { name: "다시 확인" });
    expect(number("출석")).toHaveTextContent("–");
    unavailable = false;
    fireEvent.click(retry);
    await waitFor(() => expect(number("출석")).toHaveTextContent("1"));
  });

  it("명단 실패를 빈 목록과 구별하고 제출은 건수로 센다", async () => {
    db.read.mockReturnValueOnce(offline);
    show(<TodayListPanel {...props} kind="submissions" onBack={vi.fn()} />);
    const retry = await screen.findByRole("button", { name: "다시 확인" });
    expect(screen.queryByText(/아직 없어요/)).not.toBeInTheDocument();
    db.read.mockImplementation((table) => table === "profiles"
      ? { data: [{ user_id: "a", name: "회원", branch_name: "A" }] }
      : { data: ["1", "2"].map(id => ({ id, user_id: "a", status: "approved", requested_at: "2027-01-04T01:00:00Z" })) });
    fireEvent.click(retry);
    expect(await screen.findByText("2건")).toBeInTheDocument();
  });
});

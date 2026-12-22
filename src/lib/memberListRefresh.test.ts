import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REFRESH_WAIT_MS, patchMemberInList, refreshMemberList } from "./memberListRefresh";

const KEY = ["branch-members", "선릉", false];
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("회원 목록 새로 받기", () => {
  it("승인 5번을 이어 눌러도 전체 목록은 한 번만", () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    for (let i = 0; i < 5; i++) {
      refreshMemberList(qc);
      vi.advanceTimersByTime(1000);
    }
    expect(spy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(REFRESH_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it("받는 중이면 겹쳐 부르지 않고 끝난 뒤에", () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    const busy = vi.spyOn(qc, "isFetching").mockReturnValue(1);
    refreshMemberList(qc);
    vi.advanceTimersByTime(REFRESH_WAIT_MS * 3);
    expect(spy).not.toHaveBeenCalled();
    busy.mockReturnValue(0);
    vi.advanceTimersByTime(REFRESH_WAIT_MS);
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it("누른 회원만 바로 바뀐다", () => {
    const qc = new QueryClient();
    qc.setQueryData(KEY, { total: 2, rows: [{ user_id: "a", is_approved: false }, { user_id: "b", is_approved: false }] });
    patchMemberInList(qc, "a", { is_approved: true });
    expect(qc.getQueryData(KEY)).toEqual({ total: 2, rows: [{ user_id: "a", is_approved: true }, { user_id: "b", is_approved: false }] });
    patchMemberInList(qc, "b", null);
    expect(qc.getQueryData(KEY)).toEqual({ total: 1, rows: [{ user_id: "a", is_approved: true }] });
  });
});

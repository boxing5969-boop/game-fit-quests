/**
 * 대표선수단 모임 공지 — 화면에서 서버까지 (2026-12-30 대표님 「대회 메뉴에 코치님이 모임 공지 올릴수있는 기능 만들어줘」)
 *   코치님이 올리면 서버에 맞는 값이 가고 · 회원이 누르면 바로 바뀌되 서버가 막으면 되돌아가고 · 못 받았을 때 「없어요」로 보이지 않는다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const rpc = vi.fn();
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me" }, profile: { nickname: "나닉", avatar_url: null } }) }));
vi.mock("@/components/notifications/PushOptInCard", () => ({ default: () => <div data-testid="push-card" /> }));
vi.mock("sonner", () => ({ toast }));

import Team153Meets from "./Team153Meets";

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const row = (over: Record<string, unknown> = {}) => ({
  id: "m1",
  title: "합동훈련",
  starts_at: day(5),
  ends_at: null,
  place: "선릉역점",
  body: "글러브 챙겨 오세요",
  capacity: null,
  status: "open",
  mine: false,
  can_edit: false,
  author_name: "유코치",
  author_ceo: false,
  yes: 1,
  no: 0,
  moved_at: null,
  my: null,
  going: [{ user_id: "x", name: "이원투", avatar_url: null, me: false }],
  ...over,
});
const list = (over: Record<string, unknown> = {}) => ({
  data: { ok: true, on: true, can_see: true, can_write: false, can_answer: true, meets: [row()], people: null, ...over },
  error: null,
});

const show = (props: Partial<Parameters<typeof Team153Meets>[0]> = {}) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <Team153Meets demo={null} focusId={null} eventDate="2099-12-31" expect {...props} />
    </QueryClientProvider>,
  );
};
const calls = (fn: string) => rpc.mock.calls.filter((c) => c[0] === fn).map((c) => c[1]);

describe("모임 공지", () => {
  beforeEach(() => {
    rpc.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
  });
  afterEach(cleanup);

  it("신청하지 않은 회원 · 함수가 아직 없는 서버에서는 아무것도 보이지 않는다", async () => {
    rpc.mockResolvedValue(list({ can_see: false, can_answer: false, meets: [] }));
    const a = show({ expect: false });
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(a.container.textContent).toBe("");
    cleanup();
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    const b = show();
    await waitFor(() => expect(b.container.innerHTML).toBe(""));
  });

  it("못 받았을 때는 「없어요」가 아니라 다시 받기를 보여 준다", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Failed to fetch" } }).mockResolvedValue(list());
    show();
    fireEvent.click(await screen.findByText("다시 받기"));
    expect(await screen.findByRole("heading", { name: "합동훈련" })).toBeTruthy();
  });

  it("회원: 갈게요를 누르면 서버로 가고 바로 바뀐다 · 코치님 칸은 없다", async () => {
    rpc.mockImplementation((fn: string) =>
      Promise.resolve(
        fn === "team153_meet_answer"
          ? { data: { ok: true, meet: row({ yes: 2, my: { a: "yes", n: null, at: day(0) } }) }, error: null }
          : list(calls("team153_meet_answer").length ? { meets: [row({ yes: 2, my: { a: "yes", n: null, at: day(0) } })] } : {}),
      ),
    );
    show();
    expect(screen.queryByText("모임 올리기")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "갈게요" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "갈게요" }).getAttribute("aria-pressed")).toBe("true"));
    expect(calls("team153_meet_answer")).toEqual([{ p_id: "m1", p_answer: "yes", p_note: null }]);
    expect(await screen.findByText("갈게요 2명")).toBeTruthy();
    expect(screen.queryByText("누가 답했나")).toBeNull();
    expect(screen.getByTestId("push-card")).toBeTruthy();
  });

  it("회원: 마지막 자리를 놓치면 되돌아가고 까닭을 알려 준다", async () => {
    rpc.mockImplementation((fn: string) =>
      Promise.resolve(fn === "team153_meet_answer" ? { data: { ok: false, error: "FULL" }, error: null } : list()),
    );
    show();
    fireEvent.click(await screen.findByRole("button", { name: "갈게요" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("자리가 다 찼어요"));
    await waitFor(() => expect(screen.getByRole("button", { name: "갈게요" }).getAttribute("aria-pressed")).toBe("false"));
    expect(screen.getByText("갈게요 1명")).toBeTruthy();
  });

  it("코치님: 날짜 · 시각 · 장소를 다 골라야 올릴 수 있고, 고른 그대로 서버로 간다", async () => {
    const people = [
      { id: "e1", name: "가회원", branch: "153복싱짐 선릉역점", user_id: "u1", push: true },
      { id: "e2", name: "나회원", branch: "153복싱짐 칠금점", user_id: "u2", push: false },
      { id: "e3", name: "다회원", branch: "153복싱짐 칠금점", user_id: null, push: false },
    ];
    rpc.mockImplementation((fn: string) =>
      Promise.resolve(
        fn === "team153_meet_save"
          ? { data: { ok: true, meet: row({ id: "new", mine: true, can_edit: true, yes: 0, going: [] }), sent: { told: 2, push: 1, quiet: false } }, error: null }
          : list({ can_write: true, can_answer: false, meets: [], people }),
      ),
    );
    show();
    fireEvent.click(await screen.findByText("모임 올리기"));
    const form = screen.getByRole("region", { name: "모임 올리기" });
    const save = () => [...form.querySelectorAll("button")].pop() as HTMLButtonElement;
    expect(save().disabled).toBe(true);
    expect(save().textContent).toBe("날짜를 골라 주세요");
    fireEvent.change(screen.getByLabelText("날짜"), { target: { value: "2099-01-10" } });
    expect(save().textContent).toBe("시작 시각을 골라 주세요");
    fireEvent.change(screen.getByLabelText("시작 시각"), { target: { value: "14:00" } });
    fireEvent.click(screen.getByRole("button", { name: "2시간" }));
    expect(save().textContent).toBe("장소를 골라 주세요");
    fireEvent.click(screen.getByRole("button", { name: "칠금점" }));
    expect(form.textContent).toContain("대회 신청 회원 2명에게 알려요 · 휴대폰 알림을 켠 분 1명 · 앱 연결 전 1명은 따로 알려 주세요");
    fireEvent.change(screen.getByLabelText("알릴 말"), { target: { value: "글러브 챙겨 오세요" } });
    expect(save().textContent).toBe("올리고 알리기");
    fireEvent.click(save());
    await waitFor(() => expect(calls("team153_meet_save")).toHaveLength(1));
    expect(calls("team153_meet_save")[0]).toEqual({
      p_event: null,
      p_id: null,
      p_title: "합동훈련",
      p_starts: "2099-01-10T05:00:00.000Z",
      p_ends: "2099-01-10T07:00:00.000Z",
      p_place: "칠금점",
      p_body: "글러브 챙겨 오세요",
      p_capacity: null,
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("모임을 올렸어요", { description: "2명에게 알렸어요 · 휴대폰 알림을 켠 분 1명" }));
    expect(screen.queryByRole("region", { name: "모임 올리기" })).toBeNull();
  });

  it("코치님: 취소는 두 번 눌러야 나간다 · 다른 코치님은 보기만", async () => {
    const mineList = list({ can_write: true, can_answer: false, meets: [row({ mine: true, can_edit: true, replies: [], author_id: "me" })], people: [] });
    rpc.mockImplementation((fn: string) =>
      Promise.resolve(fn === "team153_meet_set" ? { data: { ok: true, meet: row({ status: "canceled" }), sent: { told: 3, push: 1, quiet: false } }, error: null } : mineList),
    );
    show();
    fireEvent.click(await screen.findByText("모임 취소"));
    expect(calls("team153_meet_set")).toHaveLength(0);
    fireEvent.click(screen.getByText("한 번 더 누르면 취소하고 모두에게 알려요"));
    await waitFor(() => expect(calls("team153_meet_set")).toEqual([{ p_id: "m1", p_status: "canceled" }]));
    cleanup();
    rpc.mockResolvedValue(list({ can_write: true, can_answer: false, meets: [row({ replies: [] })], people: [] }));
    show();
    expect(await screen.findByText("공지 글 복사")).toBeTruthy();
    expect(screen.queryByText("모임 취소")).toBeNull();
    expect(screen.queryByText("고치기")).toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { WORLD_ORIGIN } from "@/services/worldService";

const getSession = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: () => getSession() } } }));

import WorldPage from "./WorldPage";

const show = () =>
  render(
    <MemoryRouter initialEntries={["/world"]}>
      <Routes>
        <Route path="/world" element={<WorldPage />} />
        <Route path="/home" element={<p>홈 화면</p>} />
      </Routes>
    </MemoryRouter>,
  );
const frameWin = () => (document.querySelector("iframe") as HTMLIFrameElement).contentWindow as Window;
const say = async (data: unknown, o: { origin?: string; source?: Window | null } = {}) => {
  await act(async () => {
    window.dispatchEvent(
      new MessageEvent("message", { data, origin: o.origin ?? WORLD_ORIGIN, source: o.source === undefined ? frameWin() : o.source }),
    );
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("웰니스 월드로 들어가는 문", () => {
  beforeEach(() => {
    getSession.mockResolvedValue({ data: { session: { access_token: "표", refresh_token: "열쇠", expires_at: 123 } } });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("월드가 인사하면 그 주소로만 로그인 표를 건네고, 새 표를 받는 열쇠는 보내지 않는다", async () => {
    show();
    const post = vi.spyOn(frameWin(), "postMessage").mockImplementation(() => undefined);
    expect(screen.getByRole("status")).toBeTruthy();
    await say({ w153: "hi" });
    expect(post).toHaveBeenCalledTimes(1);
    const [body, target] = post.mock.calls[0] as unknown as [Record<string, unknown>, string];
    expect(target).toBe(WORLD_ORIGIN);
    expect(body).toMatchObject({ w153: "session", access_token: "표", expires_at: 123 });
    expect(JSON.stringify(body)).not.toContain("열쇠");
    expect(screen.queryByRole("status")).toBeNull();
    await say({ w153: "token" });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("다른 주소나 다른 창이 달라고 하면 주지 않는다", async () => {
    show();
    const post = vi.spyOn(frameWin(), "postMessage").mockImplementation(() => undefined);
    await say({ w153: "hi" }, { origin: "https://evil.example" });
    await say({ w153: "hi" }, { source: window });
    await say({ w153: "hi" }, { source: null });
    await say("hi");
    await say(null);
    await say({ w153: "다른 말" });
    expect(post).not.toHaveBeenCalled();
    expect(getSession).not.toHaveBeenCalled();
  });

  it("로그인이 풀려 있으면 빈 표를 보낸다", async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    show();
    const post = vi.spyOn(frameWin(), "postMessage").mockImplementation(() => undefined);
    await say({ w153: "hi" });
    expect((post.mock.calls[0] as unknown as [Record<string, unknown>])[0]).toMatchObject({ w153: "session", access_token: null });
  });

  it("월드가 나가자고 하거나 돌아가기를 누르면 앱으로 돌아간다", async () => {
    show();
    await say({ w153: "exit" });
    expect(screen.getByText("홈 화면")).toBeTruthy();
    cleanup();
    show();
    fireEvent.click(screen.getByText("돌아가기"));
    expect(screen.getByText("홈 화면")).toBeTruthy();
  });
});

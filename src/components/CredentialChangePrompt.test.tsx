import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  must: false,
  email: "boxer1@153rankup.app",
  signIn: vi.fn(),
  invoke: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u", email: h.email }, profile: { must_change_credentials: h.must }, refreshProfile: vi.fn() }),
}));
vi.mock("@/hooks/useCaptcha", () => ({ useCaptcha: () => ({ on: false, take: async () => undefined }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { signInWithPassword: h.signIn }, functions: { invoke: h.invoke } },
}));

import CredentialChangePrompt from "./CredentialChangePrompt";
import { openCredentialChange } from "@/lib/appEvents";

const fill = (ph: string, v: string) => fireEvent.change(screen.getByPlaceholderText(ph), { target: { value: v } });

describe("아이디 · 비밀번호 바꾸기", () => {
  beforeEach(() => {
    h.must = false;
    h.email = "boxer1@153rankup.app";
    vi.clearAllMocks();
    h.signIn.mockResolvedValue({ error: null });
    h.invoke.mockResolvedValue({ data: { ok: true }, error: null });
  });

  it("이미 바꾼 회원 — 저절로는 안 뜨고, 누르면 열려 지금 비밀번호를 확인하고 바꾼다", async () => {
    render(<CredentialChangePrompt />);
    expect(screen.queryByText("아이디·비밀번호 변경")).toBeNull();
    act(() => openCredentialChange());
    expect(screen.getByText("boxer1")).toBeInTheDocument();
    fill("새 아이디 (영문·숫자 4~20자)", "newboxer");
    fill("새 비밀번호 (6자 이상)", "abcdef1");
    fill("새 비밀번호 확인", "abcdef1");
    fireEvent.click(screen.getByText("변경하기"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("지금 쓰는 비밀번호"));
    expect(h.invoke).not.toHaveBeenCalled();
    fill("지금 비밀번호", "oldpass1");
    fireEvent.click(screen.getByText("변경하기"));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalled());
    expect(h.signIn).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("아이디·비밀번호 변경")).toBeNull();
  });

  it("지금 비밀번호가 틀리면 바꾸지 않는다 · 겹치는 아이디는 까닭을 보여 준다", async () => {
    h.signIn.mockResolvedValueOnce({ error: new Error("Invalid login credentials") });
    render(<CredentialChangePrompt />);
    act(() => openCredentialChange());
    fill("지금 비밀번호", "wrong");
    fill("새 아이디 (영문·숫자 4~20자)", "newboxer");
    fill("새 비밀번호 (6자 이상)", "abcdef1");
    fill("새 비밀번호 확인", "abcdef1");
    fireEvent.click(screen.getByText("변경하기"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("맞지 않아요"));
    expect(h.invoke).not.toHaveBeenCalled();
    h.invoke.mockResolvedValueOnce({ data: null, error: { context: new Response(JSON.stringify({ error: "이미 사용 중인 아이디입니다." }), { status: 400 }) } });
    fireEvent.click(screen.getByText("변경하기"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("이미 사용 중인"));
  });

  it("전화번호 모양 아이디는 막고 · 소셜 계정은 안내만 · 처음 받은 계정은 저절로 뜬다", async () => {
    h.must = true;
    const { unmount } = render(<CredentialChangePrompt />);
    fill("새 아이디 (영문·숫자 4~20자)", "01000000000");
    fireEvent.click(screen.getByText("변경하기"));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("전화번호는 아이디로"));
    unmount();
    h.must = false;
    h.email = "someone@example.com";
    render(<CredentialChangePrompt />);
    act(() => openCredentialChange());
    expect(h.toast).toHaveBeenCalled();
    expect(screen.queryByText("아이디·비밀번호 변경")).toBeNull();
  });
});

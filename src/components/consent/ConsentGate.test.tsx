import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ConsentGate from "./ConsentGate";
import AdConsentSettings from "./AdConsentSettings";
import type { MarketingConsent } from "@/lib/marketingConsent";

const st = vi.hoisted(() => ({
  auth: {
    user: { id: "u-1" } as { id: string } | null,
    role: "member" as string | null,
    profile: { is_staff: false, birth_date: "1990-01-01" } as Record<string, unknown> | null,
  },
  kids: false,
  consent: { data: undefined as MarketingConsent | undefined, isLoading: false, isError: false },
  save: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => st.auth }));
vi.mock("@/hooks/useKidsMode", () => ({ useKidsMode: () => ({ on: st.kids }) }));
vi.mock("sonner", () => ({ toast: st.toast }));
vi.mock("@/services/marketingConsentService", () => ({
  CONSENT_KEY: ["153consent", "mine"],
  useMyConsent: (_uid: string | null, enabled: boolean) =>
    enabled ? st.consent : { data: undefined, isLoading: false, isError: false },
  saveMyConsent: (...a: unknown[]) => st.save(...a),
}));

const NOT_ANSWERED: MarketingConsent = { answered: false, push: false, sms: false, kakao: false, reconfirm: false, answeredAt: null };

const renderGate = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ConsentGate>
          <p>홈 화면</p>
        </ConsentGate>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  st.auth.user = { id: "u-1" };
  st.auth.role = "member";
  st.auth.profile = { is_staff: false, birth_date: "1990-01-01" };
  st.kids = false;
  st.consent = { data: { ...NOT_ANSWERED }, isLoading: false, isError: false };
  st.save.mockReset();
  st.toast.success.mockReset();
  st.toast.error.mockReset();
});

describe("첫 화면 이용 동의 (문서 93)", () => {
  it("답한 적 없는 회원 — 홈 대신 동의 화면 · 선택 칸은 모두 꺼짐 · 필수 전엔 못 누름", () => {
    renderGate();
    expect(screen.queryByText("홈 화면")).toBeNull();
    expect(screen.getByRole("heading", { name: "마이복서153 이용 동의" })).toBeInTheDocument();
    for (const n of ["앱 알림", "문자", "카카오톡"]) {
      expect(screen.getByRole("button", { name: n })).toHaveAttribute("aria-pressed", "false");
    }
    const submit = screen.getByRole("button", { name: "필수 항목에 동의해 주세요" });
    expect(submit).toBeDisabled();
  });

  it("필수만 동의 → 광고는 모두 안 받음으로 저장 · 저장되면 홈", async () => {
    st.save.mockResolvedValue({ ...NOT_ANSWERED, answered: true });
    renderGate();
    fireEvent.click(screen.getByRole("checkbox", { name: /개인정보 수집·이용 동의/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "확인하고 시작하기" }));
    });
    expect(st.save).toHaveBeenCalledWith({ privacy: true, push: false, sms: false, kakao: false }, "first");
    expect(await screen.findByText("홈 화면")).toBeInTheDocument();
    expect(st.toast.success).toHaveBeenCalledWith("동의 내용을 저장했어요", expect.objectContaining({ description: expect.stringContaining("문자 안 받음") }));
  });

  it("전체 동의 → 넷 다 켜짐 · 받을 방법은 따로 끌 수 있다", async () => {
    st.save.mockResolvedValue({ ...NOT_ANSWERED, answered: true, push: true, kakao: true });
    renderGate();
    fireEvent.click(screen.getByRole("checkbox", { name: "전체 동의" }));
    expect(screen.getByRole("button", { name: "문자" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("카카오톡은 153복싱짐 채널을 친구로 추가한 분께만 가요.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "문자" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "확인하고 시작하기" }));
    });
    expect(st.save).toHaveBeenCalledWith({ privacy: true, push: true, sms: false, kakao: true }, "first");
  });

  it("보기 — 광고 안내(보내는 시간 · 2년마다) 펼침", () => {
    renderGate();
    const views = screen.getAllByRole("button", { name: /보기/ });
    fireEvent.click(views[1]);
    expect(screen.getByText("오전 8시부터 밤 9시 전까지만 보내요.")).toBeInTheDocument();
    expect(screen.getByText(/2년마다 동의 상태를 다시 알려 드려요/)).toBeInTheDocument();
  });

  it("저장 실패 — 화면에 남고 다시 누르라고 알림", async () => {
    st.save.mockRejectedValue(new Error("x"));
    renderGate();
    fireEvent.click(screen.getByRole("checkbox", { name: /개인정보 수집·이용 동의/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "확인하고 시작하기" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("저장하지 못했어요");
    expect(screen.queryByText("홈 화면")).toBeNull();
  });

  it("다시 확인(23개월) — 지금 동의를 켜 둔 채 · reconfirm 으로 저장", async () => {
    st.consent.data = { answered: true, push: false, sms: true, kakao: true, reconfirm: true, answeredAt: "2025-01-01T00:00:00Z" };
    st.save.mockResolvedValue({ ...st.consent.data, reconfirm: false });
    renderGate();
    expect(screen.getByText("광고 수신에 동의하신 지 2년이 다 돼서 다시 여쭤봐요.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "문자" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("checkbox", { name: /개인정보 수집·이용 동의/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "확인하고 시작하기" }));
    });
    expect(st.save).toHaveBeenCalledWith({ privacy: true, push: false, sms: true, kakao: true }, "reconfirm");
  });

  it("답한 회원 · 지도진 · 운영진 · 키즈 화면 · 만 14세 미만 · 읽기 실패 — 홈 그대로", () => {
    const cases: Array<() => void> = [
      () => (st.consent.data = { ...NOT_ANSWERED, answered: true }),
      () => (st.auth.profile = { is_staff: true }),
      () => (st.auth.role = "admin"),
      () => (st.kids = true),
      () => (st.auth.profile = { is_staff: false, birth_date: "2015-03-01" }),
      () => (st.consent = { data: undefined, isLoading: false, isError: true }),
    ];
    for (const set of cases) {
      st.auth.role = "member";
      st.auth.profile = { is_staff: false, birth_date: "1990-01-01" };
      st.kids = false;
      st.consent = { data: { ...NOT_ANSWERED }, isLoading: false, isError: false };
      set();
      const r = renderGate();
      expect(screen.getByText("홈 화면")).toBeInTheDocument();
      r.unmount();
    }
  });
});

describe("설정 「광고 수신」 (문서 93)", () => {
  const renderSettings = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <AdConsentSettings />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it("하나만 바꾼다 — 나머지는 서버가 그대로 둔다(settings)", async () => {
    st.consent.data = { answered: true, push: true, sms: true, kakao: false, reconfirm: false, answeredAt: "2026-12-16T17:40:00Z" };
    st.save.mockResolvedValue({ ...st.consent.data, sms: false });
    renderSettings();
    expect(screen.getByText(/마지막으로 바꾼 날 2026년 12월 17일/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "문자로 광고 받기" }));
    });
    expect(st.save).toHaveBeenCalledWith({ sms: false }, "settings");
    expect(st.toast.success).toHaveBeenCalledWith("문자 광고를 받지 않기로 했어요", expect.anything());
  });

  it("아직 첫 동의 전 — 홈의 동의 화면으로", () => {
    renderSettings();
    expect(screen.getByRole("button", { name: "동의하러 가기" })).toBeInTheDocument();
  });

  it("지도진 계정 — 칸을 그리지 않는다", () => {
    st.auth.profile = { is_staff: true };
    const { container } = renderSettings();
    expect(container).toBeEmptyDOMElement();
  });
});

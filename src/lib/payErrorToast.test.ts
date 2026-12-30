import { beforeEach, describe, expect, it, vi } from "vitest";

// 2026-12-31 — 「결제 중인 할인 링크가 있어요」면 같은 행사 링크를 여는 단추를 같이 보인다
const m = vi.hoisted(() => ({ error: vi.fn(), link: vi.fn(), open: vi.fn(async () => undefined) }));
vi.mock("sonner", () => ({ toast: { error: m.error } }));
vi.mock("@/services/myPayHistoryService", () => ({ fetchMyPromoLink: m.link }));
vi.mock("@/lib/payPage", () => ({ openPayPage: m.open }));

import { toastPayError } from "./payErrorToast";

describe("결제 오류 알림", () => {
  beforeEach(() => [m.error, m.link, m.open].forEach((f) => f.mockClear()));

  it("PROMO_OPEN 이면 그 행사 링크의 이름 · 금액과 여는 단추", async () => {
    m.link.mockResolvedValue({ url: "https://bill.payssam.kr/a", name: "수험생 주5회 1개월", amount: 198000 });
    await toastPayError("u1", { message: "링크가 있어요", code: "PROMO_OPEN" }, "p1");
    expect(m.link).toHaveBeenCalledWith("u1", "p1");
    const opts = m.error.mock.calls[0][1] as { description: string; action: { onClick: () => void } };
    expect(opts.description).toBe("수험생 주5회 1개월 · 198,000원");
    opts.action.onClick();
    expect(m.open).toHaveBeenCalledWith("https://bill.payssam.kr/a", expect.any(Function));
  });

  it("같은 행사 링크를 못 찾으면 글만 — 다른 상품 링크를 열지 않는다", async () => {
    m.link.mockResolvedValue(null);
    await toastPayError("u1", { message: "링크가 있어요", code: "PROMO_OPEN" }, "p1");
    expect(m.error).toHaveBeenCalledWith("링크가 있어요", undefined);
  });

  it("다른 오류는 찾아보지 않는다", async () => {
    await toastPayError("u1", { message: "인터넷 연결을 확인하고 다시 시도해 주세요.", code: null }, "p1");
    expect(m.link).not.toHaveBeenCalled();
    expect(m.error).toHaveBeenCalledWith("인터넷 연결을 확인하고 다시 시도해 주세요.", undefined);
  });
});

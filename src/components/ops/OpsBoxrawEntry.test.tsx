import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null }) }));

import { BoxrawEntryCard } from "./OpsBoxrawEntry";
import { BOXRAW_BOARD_PATH, boxrawDemoEntry, boxrawEntryView, type BoxrawEntryView } from "@/lib/boxrawCoach";

/** 153 브랜드 금칙(BoxrawCard 시험과 같은 결) — 칸 글자에 줄표 · 과장 말 없음 */
const BANNED = /국가대표|최고|프리미엄|무조건|보장|—|–|100%|벨트|계급/;

const viewOf = (who: "coach" | "manager" | "hq"): BoxrawEntryView => boxrawEntryView(boxrawDemoEntry(who))!;

describe("운영본부 복스로우 칸", () => {
  it("코치 — 옷 고르기 하나 · 누르면 내 지점 코치 페이지", () => {
    const go = vi.fn();
    const { container } = render(<BoxrawEntryCard view={viewOf("coach")} onGo={go} />);
    expect(screen.queryByText("현황판")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /옷 고르기/ }));
    expect(go).toHaveBeenCalledWith("/boxraw/?b=sl-00000000&from=app");
    expect(screen.getByAltText("BOXRAW")).toHaveAttribute("src", "/market/boxraw/logo.svg");
    expect(container.textContent).not.toMatch(BANNED);
  });
  it("지점장 — 옷 고르기 + 현황판", () => {
    const go = vi.fn();
    render(<BoxrawEntryCard view={viewOf("manager")} onGo={go} />);
    fireEvent.click(screen.getByRole("button", { name: "현황판" }));
    expect(go).toHaveBeenCalledWith(BOXRAW_BOARD_PATH);
  });
  it("본사 — 현황판만", () => {
    render(<BoxrawEntryCard view={viewOf("hq")} onGo={() => {}} />);
    expect(screen.queryByRole("button", { name: /옷 고르기/ })).toBeNull();
    expect(screen.getByRole("button", { name: /현황판/ })).toBeTruthy();
  });
  it("마감 — 내 목록 보기", () => {
    render(<BoxrawEntryCard view={{ ...viewOf("coach"), chip: "마감", sub: "x" }} onGo={() => {}} />);
    expect(screen.getByRole("button", { name: /내 목록 보기/ })).toBeTruthy();
    expect(screen.getByText("마감")).toBeTruthy();
  });
});

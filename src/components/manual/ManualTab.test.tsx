import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ManualBook, ManualChapter } from "@/lib/coachManual/types";

// 📘 매뉴얼 탭 서재 — 3권(읽기 전용 · 2026-12-15) · 지어낸 책(실제 책 글 아님)
const ch = (id: string, no: string, required: boolean): ManualChapter => ({
  id,
  no,
  title: `장 ${id}`,
  gain: null,
  minutes: 3,
  image: null,
  version: 1,
  required,
  cards: [{ title: "장면", blocks: [{ t: "p", text: "글" }] }],
  today: null,
  quiz: [],
});
const mk = (id: string, no: string, chapters: ManualChapter[], extra: Partial<ManualBook> = {}): ManualBook => ({
  id,
  no,
  title: `시험 책 ${no}`,
  tagline: null,
  cover: "cover",
  guide: [],
  signature: null,
  source: "시험",
  chapters,
  ...extra,
});
const BOOKS: Record<string, ManualBook> = {
  book1: mk("book1", "1권", [ch("prologue", "프롤로그", true), ch("ch1", "1장", true)]),
  book2: mk("book2", "2권", [ch("b2_prep", "1장", true)]),
  book3: mk("book3", "3권", [ch("b3_intro", "들어가며", false), ch("b3_ch1", "1장", false)], { readOnly: true }),
};

vi.mock("@/services/coachManualService", () => ({
  useManualBook: (id: string) => ({
    data: { book: BOOKS[id] ?? null, source: BOOKS[id] ? "server" : "empty" },
    isLoading: false,
    refetch: vi.fn(),
  }),
  useManualMe: () => ({
    data: { staff: true, can_direct: true, reads: [], offline: false },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("./ManualReader", () => ({ default: () => <div data-testid="reader" /> }));
vi.mock("./ManualBoard", () => ({ default: () => <div data-testid="board" /> }));
vi.mock("./ManualFeedback", () => ({ default: () => <div data-testid="feedback" /> }));

import ManualTab from "./ManualTab";

const open = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <ManualTab reviewerFallback={false} />
    </MemoryRouter>,
  );

afterEach(() => localStorage.clear());

describe("153 매뉴얼 탭 — 3권 읽기 전용 책", () => {
  it("서재에 1 · 2 · 3권 — 3권 칸은 '읽기 전용'이고 한 줄 전체", () => {
    open("/office?tab=manual");
    const shelf = screen.getByRole("group", { name: "책 고르기" }).querySelectorAll("button");
    expect(shelf).toHaveLength(3);
    expect(shelf[0].textContent).toContain("서명 0/2");
    expect(shelf[2].textContent).toContain("읽기 전용");
    expect(shelf[2].className).toContain("col-span-2");
    expect(shelf[0].className).not.toContain("col-span-2");
    // 1권은 그대로 — 필독 · 내 서명 · 읽음 현황
    expect(document.body.textContent).toContain("153 매뉴얼 1권 · 필독");
    expect(screen.getByText("내 서명")).toBeTruthy();
    expect(screen.getByText("읽음 현황")).toBeTruthy();
  });

  it("3권 — 서명 칸 · 읽음 현황 없이 '처음부터 읽기', 연 장을 기억해 '이어 읽기'", () => {
    open("/office?tab=manual&book=book3");
    expect(document.body.textContent).toContain("153 매뉴얼 3권 · 읽기 전용");
    expect(screen.queryByText("내 서명")).toBeNull();
    expect(screen.queryByText("읽음 현황")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /처음부터 읽기/ }));
    expect(localStorage.getItem("153manual:book3:last")).toBe("b3_intro");
    expect(screen.getByTestId("reader")).toBeTruthy();
  });

  it("3권 장 주소(?ch=b3_…)만으로도 3권 · 마지막으로 연 장부터 이어 읽기", () => {
    localStorage.setItem("153manual:book3:last", "b3_ch1");
    open("/office?tab=manual&book=book3");
    expect(screen.getByRole("button", { name: /이어 읽기 · 1장/ })).toBeTruthy();
    localStorage.clear();
    const { unmount } = open("/office?tab=manual&ch=b3_ch1");
    expect(screen.getAllByTestId("reader").length).toBeGreaterThan(0);
    unmount();
  });
});

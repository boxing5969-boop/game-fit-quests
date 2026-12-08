import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { parseNoticeBody } from "@/lib/noticeBody";

const { leaveApp } = vi.hoisted(() => ({ leaveApp: vi.fn(() => Promise.resolve()) }));
vi.mock("@/lib/docCache", () => ({ leaveApp }));

import NoticeBody, { NoticeCover, NoticeCta } from "./NoticeBody";

const BODY = [
  "[NO KO NO WIN 전국 생활체육 복싱 대회]",
  "· 일시: 2027년 1월 23일(토) 오전 9시",
  "· 참가비: 10만원",
  "",
  "수강권은 https://myboxer153.com/membership 에서 봐요",
  "https://myboxer153.com/events/nokonowin",
  "https://naver.me/abc",
  "153 건강과 행복. 153복싱짐",
].join("\n");

const show = () => {
  const p = parseNoticeBody(BODY);
  return render(
    <MemoryRouter initialEntries={["/notices/x"]}>
      <Routes>
        <Route
          path="/notices/x"
          element={
            <>
              {p.cover && <NoticeCover cover={p.cover} />}
              {p.primary && <NoticeCta link={p.primary} size="sm" />}
              <NoticeBody parsed={p} />
            </>
          }
        />
        <Route path="/membership" element={<div>수강권 화면</div>} />
      </Routes>
    </MemoryRouter>,
  );
};

describe("공지 본문 화면 (12/08)", () => {
  it("정보 표 · 소제목 · 서명 · 주소 대신 큰 단추", () => {
    show();
    expect(screen.getByRole("heading", { name: "NO KO NO WIN 전국 생활체육 복싱 대회" })).toBeTruthy();
    expect(screen.getByText("일시")).toBeTruthy();
    expect(screen.getByText("2027년 1월 23일(토) 오전 9시")).toBeTruthy();
    expect(screen.getByText("153 건강과 행복. 153복싱짐")).toBeTruthy();
    expect(screen.queryByText("https://myboxer153.com/events/nokonowin")).toBeNull();
  });

  it("대회 단추 → 같은 창으로 신청 페이지(from=app) · 표지 그림도 같은 곳", () => {
    show();
    const btns = screen.getAllByRole("link", { name: /대회 신청하러 가기/ });
    expect(btns.length).toBe(3); // 표지 · 위 단추 · 본문 단추
    fireEvent.click(btns[2]);
    expect(leaveApp).toHaveBeenCalledWith("/events/nokonowin?from=app");
    expect(btns[0].getAttribute("href")).toBe("/events/nokonowin?from=app");
  });

  it("앱 화면 주소는 앱 안에서 · 다른 사이트는 새 창", () => {
    show();
    const ext = screen.getByRole("link", { name: /naver\.me 열기/ });
    expect(ext.getAttribute("target")).toBe("_blank");
    expect(ext.getAttribute("rel")).toContain("noopener");
    fireEvent.click(screen.getAllByRole("link", { name: "수강권 보기" })[0]);
    expect(screen.getByText("수강권 화면")).toBeTruthy();
  });
});

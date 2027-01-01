import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { addSurveyComment, getSurveyComments } from "@/services/memberSurveyService";
import { SurveyComments, useSurveyComments } from "./SurveyComments";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "viewer" } }) }));
vi.mock("@/services/memberSurveyService", () => ({
  getSurveyComments: vi.fn(),
  addSurveyComment: vi.fn(),
}));

function Card({ staff }: { staff: boolean }) {
  const thread = useSurveyComments(["a", "b"], staff);
  return <SurveyComments id="a" thread={thread} />;
}

it.each([false, true])("답변별 댓글 표시와 등록 (운영진=%s)", async (staff) => {
  vi.clearAllMocks();
  const comment = { id: "1", staff: false, body: "저녁 수업이 좋아요", created_at: "2026-12-31T12:00:00Z" };
  vi.mocked(getSurveyComments).mockResolvedValue({
    a: [comment], b: [{ ...comment, body: "다른 설문" }],
  });
  render(<QueryClientProvider client={new QueryClient()}><Card staff={staff} /></QueryClientProvider>);
  expect(await screen.findByText(staff ? "익명 회원" : "나")).toBeInTheDocument();
  expect(screen.queryByText("다른 설문")).toBeNull();
  fireEvent.click(screen.getByText("댓글 남기기"));
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "  " } });
  expect(screen.getByText("댓글 등록")).toBeDisabled();
  fireEvent.change(input, { target: { value: "  감사합니다  " } });
  vi.mocked(getSurveyComments).mockResolvedValue({ a: [comment, { ...comment, id: "2", staff, body: "감사합니다" }] });
  fireEvent.click(screen.getByText("댓글 등록"));
  await waitFor(() => expect(addSurveyComment).toHaveBeenCalledWith("a", staff, "감사합니다"));
  expect(await screen.findByText("감사합니다")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).toBeNull();
});

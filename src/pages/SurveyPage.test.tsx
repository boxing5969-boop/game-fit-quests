import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import SurveyPage from "./SurveyPage";

const api = vi.hoisted(() => ({
  getBranchSurveyLinks: vi.fn(async () => ({ survey_slug: "gym", feedback_slug: "voice" })),
  getFeedbackChannel: vi.fn(async () => ({})),
  getMySurveyRewards: vi.fn(async () => ({})),
  getMyVoiceReceipts: vi.fn(async () => []),
  getMyFeedbackTexts: vi.fn(async () => ({})),
  getPublicSurvey: vi.fn(async () => ({ template: {}, questions: [] })),
}));
vi.mock("@/services/memberSurveyService", () => ({ ...api, SURVEY_REWARD: { satisfaction: 3000 } }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "admin", user: { id: "a" }, profile: { branch_name: "gym" } }),
}));
vi.mock("@/hooks/useKidsMode", () => ({ useKidsMode: () => ({ eligible: false }) }));
vi.mock("@/hooks/useMileage", () => ({ MILEAGE_KEY: ["mileage"] }));
vi.mock("@/components/ui/rankingup", () => ({
  AppPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  PageHeader: () => null,
}));
vi.mock("@/components/survey/MemberVoiceInbox", () => ({ default: () => <div>받은 설문함</div> }));

function visit(path: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><SurveyPage /></MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => { vi.clearAllMocks(); });

it("받은 설문함 링크로 들어오면 회원용 요청을 보내지 않는다", () => {
  visit("/survey?inbox=1");
  expect(screen.getByText("받은 설문함")).toBeInTheDocument();
  for (const call of Object.values(api)) expect(call).not.toHaveBeenCalled();
});

it("만족도 조사를 열 때만 질문을 읽는다", async () => {
  visit("/survey");
  const button = await screen.findByText("만족도 조사");
  expect(api.getPublicSurvey).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(await screen.findByText("제출하기")).toBeInTheDocument();
  expect(api.getPublicSurvey).toHaveBeenCalledTimes(1);
});

it("지점 조회 실패를 설문 미개설로 표시하지 않고 재시도할 수 있다", async () => {
  api.getBranchSurveyLinks.mockRejectedValueOnce(new Error("offline"));
  visit("/survey");
  fireEvent.click(await screen.findByText(/설문을 불러오지 못했어요/));
  expect(await screen.findByText("만족도 조사")).toBeInTheDocument();
});

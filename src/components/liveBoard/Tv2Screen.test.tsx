import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, getGoodsCampaign } = vi.hoisted(() => ({ rpc: vi.fn(), getGoodsCampaign: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
// 긴 편(tv_ms)을 빼면 한 차례가 192초로 똑같다 — 장면 · 공지 시험은 이 시계로(긴 편 차례는 lib/tv2Tech.test.ts)
vi.mock("@/data/realTech", async (orig) => {
  const m = await orig<typeof import("@/data/realTech")>();
  return { ...m, REAL_TECH: m.REAL_TECH.filter((r) => !r.tv_ms), TV_TECH: [] };
});
vi.mock("@/services/goodsService", () => ({ getGoodsCampaign }));

import Tv2Screen, { type Tv2Rank, type Tv2Visit } from "./Tv2Screen";
import { NOTICE_TAB_MS } from "@/lib/gymNotices";

// 지어낸 숫자 · 이름만 (저장소가 공개)
const SUNREUNG = "153복싱짐 선릉역점";
const JAMSIL = "153복싱짐 잠실점";
const pulseOf = (branch: string) => ({
  branch,
  days: 28,
  members: 120,
  visits: 900,
  minutes: 61_234,
  level_ups: 88,
  points: 352_100,
  rules: {
    mileage: { enabled: true, attendance: 300, level_up: 300, title_match: 2500, record: 10000 },
    levels: [{ rank: "white", visits: 3, auto: true, first: 1, last: 10 }],
  },
  features: { promise: true, return_bonus: 5000, weather: true, market: true, market_count: 60 },
});
const endedOf = (branch: string) => ({
  branch,
  since: "2026-10-01",
  period: "",
  items: [],
  start_date: "2026-10-01",
  end_date: "2026-11-09",
  status: "ended",
  days_until_start: 0,
  days_left: 0,
});
const answer = (branch: string) =>
  rpc.mockImplementation(async (name: string) => {
    if (name === "get_launch_event_board") return { data: endedOf(branch), error: null };
    if (name === "board_app_pulse") return { data: pulseOf(branch), error: null };
    return { data: null, error: { message: `no ${name}` } };
  });

const VISITS: Tv2Visit[] = [
  { id: "u1", name: "예시 복서", active: true, birthday: false },
  { id: "u2", name: "봄비", active: false, birthday: true },
];
const RANKS: Tv2Rank[] = [
  { id: "r1", name: "가람", rank: "blue", level: 10 },
  { id: "r2", name: "나래", rank: "blue", level: 9 },
  { id: "r3", name: "다온", rank: "white", level: 8 },
];

const show = (branch: string, extra?: Partial<{ visits: Tv2Visit[]; ranks: Tv2Rank[]; xmas: boolean }>) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui: ReactElement = (
    <QueryClientProvider client={client}>
      <Tv2Screen
        branchName={branch}
        activeCount={4}
        now={new Date(Date.now())}
        connected
        visits={extra?.visits ?? VISITS}
        ranks={extra?.ranks ?? RANKS}
        xmas={extra?.xmas}
      />
    </QueryClientProvider>
  );
  return render(ui);
};

// 2026-11-26 (KST) 안에서 공지 → 마이복서153 → 기술 분석 영상 한 바퀴가 시작하는 시각 (Tv2Tabs.test 와 같은 셈)
const CYCLE = NOTICE_TAB_MS * 144;
const DAY0 = Math.ceil(Date.UTC(2026, 10, 25, 15, 0, 0) / CYCLE) * CYCLE;
/** 마이복서153 1분이 시작한 때 */
const VALUE0 = DAY0 + NOTICE_TAB_MS + 500;
let now = VALUE0;
beforeEach(() => {
  rpc.mockReset();
  getGoodsCampaign.mockReset();
  getGoodsCampaign.mockResolvedValue({ ok: true, open: false, closes_at: "2026-11-01T00:00:00+09:00", sizes: [], colors: [] });
  now = VALUE0;
  vi.spyOn(Date, "now").mockImplementation(() => now);
});
afterEach(() => vi.restoreAllMocks());

describe("TV 2번 새 판 (2026-12-22 대표님 「전체적인 디자인을 다시 해줘 대기업처럼」 → 「적용하자」)", () => {
  it("맨 위 막대 — 로고 · 지점 · 서명 · 가운데 탭 · 운동 중 인원 · 시각", async () => {
    answer(SUNREUNG);
    show(SUNREUNG);
    expect(screen.getByAltText("153 BOXING GYM")).toBeInTheDocument();
    expect(screen.getByText(SUNREUNG)).toBeInTheDocument();
    expect(screen.getByText("153 건강과 행복.")).toBeInTheDocument();
    expect(screen.getByLabelText("4명 운동 중")).toHaveTextContent("4명 운동 중");
    // 짝수 분 = 가치 전달 첫 장면 · 탭은 맨 위 막대에
    expect(await screen.findByRole("article", { name: "마이복서153 · 기록" })).toBeInTheDocument();
    const tabs = await screen.findByRole("tablist", { name: "TV 2번 탭" });
    expect(within(tabs).getAllByRole("tab")).toHaveLength(3);
    expect(within(tabs).getByRole("tab", { selected: true })).toHaveTextContent(/마이복서153\s*1\s*\/\s*9/);
  });

  it("오른쪽 기둥 — 「오늘의 1분 성장」 + 앱 홈 QR(맨 위 「내 레벨 보기」 QR 은 없다)", async () => {
    answer(SUNREUNG);
    show(SUNREUNG);
    const rail = await screen.findByRole("complementary", { name: "오늘의 1분 성장" });
    expect(rail).toHaveTextContent("이야기는 앱 홈에서");
    expect(rail).toHaveTextContent("카메라로 찍어요");
    expect(rail.querySelector("svg")).not.toBeNull();
    expect(screen.queryByText(/내 레벨/)).toBeNull();
  });

  it("아래 막대 — 오늘 다녀간 회원(운동 중은 밝게 · 생일 케이크) · 랭킹 1 · 2 · 3위 · 코치진 · 153 RECORD · 명예의 전당은 없다", async () => {
    answer(SUNREUNG);
    show(SUNREUNG);
    await screen.findByRole("article", { name: "마이복서153 · 기록" });
    expect(screen.getByText("오늘 다녀간 회원")).toBeInTheDocument();
    // 이름 띠는 두 벌(이음매 없이 흐르게)
    expect(screen.getAllByText("예시 복서")).toHaveLength(2);
    expect(screen.getAllByAltText("오늘 생일")).toHaveLength(2);
    const rank = screen.getByLabelText("랭킹");
    expect(rank).toHaveTextContent("가람");
    expect(rank).toHaveTextContent("블루 · LV.20");
    expect(rank).toHaveTextContent("화이트 · LV.8");
    expect(document.body.textContent).not.toMatch(/명예의 전당|153 RECORD|코치진/);
  });

  it("오른쪽 기둥이 없는 지점(오늘의 1분을 켜지 않음) — 포스터가 무대를 다 쓰고 앱 QR 은 맨 위 막대에", async () => {
    answer(JAMSIL);
    now = DAY0 + 1_000;
    show(JAMSIL);
    expect(await screen.findByRole("article", { name: /마이복서153 · / })).toBeInTheDocument();
    expect(await screen.findByText(/내 레벨/)).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "오늘의 1분 성장" })).toBeNull();
  });

  it("오늘 방문 · 랭킹이 없으면 아래 막대를 접는다", async () => {
    answer(SUNREUNG);
    show(SUNREUNG, { visits: [], ranks: [] });
    await screen.findByRole("article", { name: "마이복서153 · 기록" });
    expect(screen.queryByText("오늘 다녀간 회원")).toBeNull();
    expect(screen.queryByLabelText("랭킹")).toBeNull();
  });

  it("글자는 28px 이상 — 랭킹 동그라미 숫자 · 리그 줄(보조 정보)만 예외", async () => {
    answer(SUNREUNG);
    const { container } = show(SUNREUNG);
    await screen.findByRole("article", { name: "마이복서153 · 기록" });
    await screen.findByRole("complementary", { name: "오늘의 1분 성장" });
    const px = (el: Element) => Number(/text-\[(\d+)px\]/.exec(el.getAttribute("class") ?? "")?.[1] ?? 99);
    const small = [...container.querySelectorAll("*")].filter((el) => px(el) < 28 && !el.closest("[aria-label='랭킹']"));
    expect(small.map((el) => el.textContent)).toEqual([]);
    expect(container.innerHTML).not.toMatch(/\btext-(xs|sm|base|lg|xl|2xl)\b/);
  });
  it("🎄 크리스마스 옷(12/23~12/31 · 2026-12-23 대표님 「메리크리스마스 버전으로」) — 서명 자리에 Merry Christmas · 포스터는 크리스마스 색 · 끄면 예전 그대로", async () => {
    answer(SUNREUNG);
    const { container, unmount } = show(SUNREUNG, { xmas: true });
    expect(container.querySelector('[data-season="xmas"]')).not.toBeNull();
    expect(screen.getByText("Merry Christmas")).toBeInTheDocument();
    expect(screen.queryByText("153 건강과 행복.")).toBeNull();
    const poster = await screen.findByRole("article", { name: "마이복서153 · 기록" });
    expect(poster).toHaveAttribute("data-season", "xmas");
    // 글 · 탭 · 인원은 그대로
    expect(screen.getByLabelText("4명 운동 중")).toHaveTextContent("4명 운동 중");
    unmount();

    show(SUNREUNG);
    expect(screen.getByText("153 건강과 행복.")).toBeInTheDocument();
    expect(screen.queryByText("Merry Christmas")).toBeNull();
    const plain = await screen.findByRole("article", { name: "마이복서153 · 기록" });
    expect(plain).not.toHaveAttribute("data-season");
  });
});

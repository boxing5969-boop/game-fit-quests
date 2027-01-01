import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { totalMs } from "@/lib/boxingTimer";
import { DEFAULT_COMBO } from "@/lib/comboCall";
import { newSession, saysBetween } from "@/lib/comboSession";

// 콤보 구령 — 고르기 · 내 콤보 · 달리는 동안 잡는 말이 표와 같은지 (2026-12-31 · 문서 110)

const v = vi.hoisted(() => ({ said: [] as { v: string; at: number }[], hush: 0, rest: 0, ready: true, pending: null as Promise<boolean> | null }));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "member", profile: null, user: { id: "u1" } }) }));
vi.mock("@/services/sparringVideoService", () => ({ SPARVID_KEY: ["sparvid"], endMatch: vi.fn() }));
vi.mock("@/components/sparring/SparringRecorderPanel", () => ({ default: () => null, COACH_MATCH_MAX_MIN: 30 }));
vi.mock("@/lib/loudBell", () => ({ unlockLoud: vi.fn(), releaseLoud: vi.fn(), resumeLoud: vi.fn(), loudBell: vi.fn(), loudBeep: vi.fn(), loudClapper: vi.fn() }));
vi.mock("@/lib/coachVoice", async (orig) => {
  const real = await orig<typeof import("@/lib/coachVoice")>();
  return {
    coachLen: real.coachLen,
    coachReady: () => v.ready,
    loadCoach: () => v.pending ?? Promise.resolve(v.ready),
    restCoach: () => {
      v.rest += 1;
    },
    coachNow: () => performance.now() / 1000,
    coachLag: () => 0,
    sayAt: (name: string, when: number) => {
      v.said.push({ v: name, at: when * 1000 });
      return true;
    },
    hushCoach: () => {
      /* 아직 안 나온 말은 거둔다 — 진짜와 같게 */
      v.said = v.said.filter((q) => q.at <= performance.now());
      v.hush += 1;
    },
  };
});

import BoxingTimerEntry from "./BoxingTimerEntry";

const Where = () => <p data-testid="where">{useLocation().search}</p>;
const open = (url = "/missions?timer=combo") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <BoxingTimerEntry />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const saved = (k: string) => JSON.parse(localStorage.getItem(k) ?? "null");
const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false });
const custom = async () => { await screen.findByRole("tab", { name: "맞춤 연습" }); tab("맞춤 연습"); };

beforeEach(() => {
  localStorage.clear();
  v.said = [];
  v.hush = 0;
  v.rest = 0;
  v.ready = true;
  v.pending = null;
});

describe("콤보 구령 고르기", () => {
  it("화면을 닫으면 풀어 둔 목소리를 내려놓을 차비를 한다", async () => {
    const { unmount } = open();
    await screen.findByRole("dialog", { name: "콤보 구령" });
    await screen.findByRole("button", { name: "시작" }, { timeout: 10_000 });
    expect(v.rest).toBe(0);
    unmount();
    expect(v.rest).toBe(1);
  });

  it("?timer=combo 로 열면 콤보 구령 칸이고, 주소에서 지운다", async () => {
    open();
    const d = await screen.findByRole("dialog", { name: "콤보 구령" });
    expect(within(d).getByRole("tab", { name: "콤보 구령" })).toHaveAttribute("aria-selected", "true");
    expect(within(d).queryByRole("tab", { name: "스파링 기록" })).toBeNull();
    await waitFor(() => expect(screen.getByTestId("where").textContent).not.toContain("timer"));
  });

  it("훈련 탭 줄 두 개 — 타이머는 타이머 칸, 콤보 구령은 콤보 칸", async () => {
    open("/missions");
    fireEvent.click(screen.getByRole("button", { name: /콤보 구령/ }));
    expect(await screen.findByRole("tab", { name: "콤보 구령" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("button", { name: "타이머 닫기" }));
    fireEvent.click(screen.getByRole("button", { name: /복싱 타이머/ }));
    expect(await screen.findByRole("tab", { name: "타이머" })).toHaveAttribute("aria-selected", "true");
  });

  it("안 배운 콤보는 빼 두고, 마지막 하나는 남긴다", async () => {
    open();
    await custom();
    fireEvent.click(await screen.findByRole("button", { name: "샌드백 듣고 치기" }));
    expect(screen.getByText(/부를 콤보 6개/)).toBeInTheDocument();
    for (const n of ["잽 잽", "원투", "잽 잽 투", "원투쓰리", "원투 원투", "원투 쓱빡"]) {
      const row = screen.getByRole("button", { name: `${n} 들어 보기` }).previousElementSibling as HTMLElement;
      fireEvent.click(row);
    }
    expect(screen.getByText(/부를 콤보 1개/)).toBeInTheDocument();
    expect(saved("153combo:settings").off).toHaveLength(5);
    expect(saved("153combo:settings").off).not.toContain("b-jtsx");
  });

  it("내 콤보 — 이어 붙여 넣고, 같은 것은 한 번만, 다시 열어도 남아 있다", async () => {
    const { unmount } = open();
    await custom();
    fireEvent.click(await screen.findByRole("button", { name: /내 콤보/ }));
    expect(screen.getByRole("button", { name: "콤보를 먼저 만들어 주세요" })).toBeDisabled();
    const tap = (n: string) => fireEvent.click(screen.getByRole("button", { name: n }));
    const jth = () => ["잽 · 앞손 곧게", "투 · 뒷손 곧게", "훅 · 앞손 훅"].forEach(tap);
    jth();
    tap("내 콤보에 넣기");
    jth();
    expect(screen.getByRole("button", { name: "이미 있어요" })).toBeDisabled();
    expect(saved("153combo:mine")).toEqual(["JTH"]);
    unmount();
    open(); /* 고른 칸도 기억한다 */
    await custom();
    expect(await screen.findByRole("button", { name: "원투 훅 빼기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "시작" })).toBeEnabled();
  });
});

describe("콤보 구령 업그레이드", () => {
  it("처음에는 추천 3개와 소리 확인만 보이고 세부 설정은 맞춤 연습에서 연다", async () => {
    const { unmount } = open();
    expect(await screen.findByRole("tab", { name: "바로 시작" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: /1분 맛보기.*총 1분 10초/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "소리 확인" })).toBeEnabled();
    expect(screen.queryByRole("radiogroup", { name: "빠르기" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "루틴 이름" })).toBeNull();
    tab("맞춤 연습");
    expect(screen.getByRole("radiogroup", { name: "빠르기" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "빠르게" }));
    tab("바로 시작");
    expect(saved("153combo:settings").pace).toBe("fast");
    tab("맞춤 연습");
    expect(screen.getByRole("radio", { name: "빠르게" })).toHaveAttribute("aria-checked", "true");
    expect(saved("153combo:timer").roundSec).toBe(60);
    unmount(); open(); await custom();
    expect(screen.getByRole("radio", { name: "빠르게" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: /라운드 1분/ })).toBeInTheDocument();
  });

  it("빈 내 콤보는 원투 하나로 시작할 수 있다", async () => {
    open(); await custom();
    fireEvent.click(screen.getByRole("button", { name: "내 콤보 직접 짜기" }));
    expect(screen.getByRole("button", { name: "콤보를 먼저 만들어 주세요" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "원투부터 넣기" }));
    expect(saved("153combo:mine")).toEqual(["JT"]);
    expect(screen.getByRole("button", { name: "시작" })).toBeEnabled();
  });
  it("빠른 루틴은 속도·시간을 함께 고르고 사용자가 시작할 때까지 기다린다", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: /가볍게 섀도/ }));
    expect(saved("153combo:settings")).toMatchObject({ menu: "shadow", pace: "slow", dash: false });
    expect(saved("153combo:timer")).toMatchObject({ roundSec: 120, rounds: 2, restSec: 30 });
    expect(screen.getByRole("button", { name: "시작" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "멈추기" })).toBeNull();
  });

  it("이름을 붙여 저장한 루틴은 다시 열어 불러오고 중복 저장을 막는다", async () => {
    const { unmount } = open();
    await screen.findByRole("tab", { name: "내 루틴" }); tab("내 루틴");
    fireEvent.change(screen.getByRole("textbox", { name: "루틴 이름" }), { target: { value: "아침 연습" } });
    fireEvent.click(screen.getByRole("button", { name: "지금 설정 저장" }));
    expect(saved("153combo:routines")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "이미 저장한 설정이에요" })).toBeDisabled();
    unmount();
    open();
    fireEvent.click(await screen.findByRole("button", { name: /가볍게 섀도/ }));
    tab("내 루틴");
    fireEvent.click(screen.getByRole("button", { name: "아침 연습 불러오기" }));
    expect(saved("153combo:settings").menu).toBe("yeonta");
    expect(saved("153combo:timer").roundSec).toBe(60);
  });

  it("내 콤보 루틴을 불러와도 나중에 만든 콤보를 지우지 않는다", async () => {
    localStorage.setItem("153combo:settings", JSON.stringify({ ...DEFAULT_COMBO, menu: "mine" }));
    localStorage.setItem("153combo:mine", JSON.stringify(["JTH"]));
    const { unmount } = open();
    await screen.findByRole("tab", { name: "내 루틴" }); tab("내 루틴");
    fireEvent.change(screen.getByRole("textbox", { name: "루틴 이름" }), { target: { value: "내 미트" } });
    fireEvent.click(screen.getByRole("button", { name: "지금 설정 저장" }));
    unmount();
    localStorage.setItem("153combo:mine", JSON.stringify(["TT"]));
    open();
    await screen.findByRole("tab", { name: "내 루틴" }); tab("내 루틴");
    fireEvent.click(screen.getByRole("button", { name: "내 미트 불러오기" }));
    expect(saved("153combo:mine")).toEqual(["TT", "JTH"]);
    expect(saved("153combo:settings").off).toEqual(["m-TT"]);
    tab("맞춤 연습");
    expect(screen.getByRole("button", { name: "투 투 연습에 포함" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "투 투 연습에 포함" }));
    expect(saved("153combo:settings").off).toEqual([]);
  });

  it("미리듣기 다운로드 중 화면을 닫으면 뒤늦게 소리를 재생하지 않는다", async () => {
    v.ready = false;
    let finish!: (ok: boolean) => void;
    v.pending = new Promise((resolve) => { finish = resolve; });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "소리 확인" }));
    fireEvent.click(screen.getByRole("button", { name: "타이머 닫기" }));
    await act(async () => { v.ready = true; finish(true); await v.pending; });
    expect(v.said).toEqual([]);
  });
});

describe("콤보 구령 달리기", () => {
  const T = { roundSec: 60, restSec: 10, rounds: 2, prepSec: 10, warn10: true };
  const O = { ...DEFAULT_COMBO, menu: "bag" as const, bagStep: "basic" as const, order: "mix" as const };
  beforeEach(() => {
    localStorage.setItem("153combo:settings", JSON.stringify(O));
    localStorage.setItem("153combo:timer", JSON.stringify(T));
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance", "Date"], now: 1_000_000 });
  });
  afterEach(() => vi.useRealTimers());
  const go = async (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const start = async () => {
    open();
    await go(0);
    fireEvent.click(screen.getByRole("button", { name: v.ready ? "시작" : "기다리지 않고 시작" }));
    const t0 = performance.now();
    const plan = saysBetween(newSession(O, [], T, (await import("@/lib/coachVoice")).coachLen, Date.now()), -1, totalMs(T)!);
    return { t0, plan };
  };

  it("표에 있는 말을 표의 때에 하나도 빠짐없이 한 번씩 부르고, 끝나면 기록한다", async () => {
    const { t0, plan } = await start();
    await go(totalMs(T)! + 200);
    expect(v.said.map((q) => q.v)).toEqual(plan.map((q) => q.v));
    v.said.forEach((q, i) => expect(Math.abs(q.at - t0 - plan[i].at)).toBeLessThan(3));
    expect(screen.getByText("수고했어요!")).toBeInTheDocument();
    const [log] = saved("153combo:log");
    expect(log).toMatchObject({ n: "샌드백 기본 · 보통", r: 2 });
    expect(log.c).toBeGreaterThan(15);
    expect(log.p).toBeGreaterThan(log.c);
    /* 다시 하기를 눌러도 같은 판이 두 번 적히지 않는다 */
    fireEvent.click(screen.getByRole("button", { name: /다시 하기/ }));
    await go(2_000);
    expect(saved("153combo:log")).toHaveLength(1);
  });

  it("멈췄다 이어 하면 — 멈춘 동안 부르지 않고, 이어서 빠진 말도 겹친 말도 없다", async () => {
    const { t0, plan } = await start();
    await go(23_450);
    fireEvent.click(screen.getByRole("button", { name: "멈추기" }));
    const n = v.said.length;
    expect(v.said.every((q) => q.at <= performance.now())).toBe(true);
    await go(30_000);
    expect(v.said).toHaveLength(n);
    fireEvent.click(screen.getByRole("button", { name: "계속" }));
    await go(20_000);
    const now = performance.now() - t0 - 30_000;
    const want = plan.filter((q) => q.at <= now).map((q) => q.v);
    expect(v.said.filter((q) => q.at <= performance.now()).map((q) => q.v)).toEqual(want);
  });

  it("건너뛰면 잡아 둔 말을 거두고 다음 구간부터 부른다", async () => {
    const { plan } = await start();
    await go(15_000);
    fireEvent.click(screen.getByRole("button", { name: "다음 구간으로 건너뛰기" }));
    const n = v.said.length;
    await go(9_000);
    const rest = plan.filter((q) => q.at >= 70_000 && q.at <= 79_000).map((q) => q.v);
    expect(v.said.slice(n).filter((q) => q.at <= performance.now()).map((q) => q.v)).toEqual(rest);
  });

  it("목소리를 못 받으면 알리고 글자만으로 이어 간다", async () => {
    v.ready = false;
    await start();
    await go(1_000);
    expect(screen.getByText(/목소리를 받지 못했어요/)).toBeInTheDocument();
    v.ready = true;
    fireEvent.click(screen.getByRole("button", { name: "다시 받기" }));
    await go(100);
    expect(screen.queryByText(/목소리를 받지 못했어요/)).toBeNull();
  });

  it("큰 운동 화면 터치로 멈추고 이어가며 집중 보기를 전환한다", async () => {
    await start();
    await go(15000);
    fireEvent.click(screen.getByRole("button", { name: "집중 보기" }));
    expect(screen.getByRole("button", { name: "전체 보기" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "운동 화면 눌러 멈추기" }));
    const count = v.said.length;
    await go(5000);
    expect(v.said).toHaveLength(count);
    fireEvent.click(screen.getByRole("button", { name: "운동 화면 눌러 계속하기" }));
    await go(5000);
    expect(v.said.length).toBeGreaterThan(count);
  });

  it("소리 연결이 멈춰도 8초 후 재시도와 화면으로 시작하는 선택을 준다", async () => {
    v.ready = false; v.pending = new Promise(() => {});
    open(); await go(0);
    expect(screen.getByRole("button", { name: "목소리 준비 중" })).toBeDisabled();
    await go(8100);
    expect(screen.getByRole("button", { name: "다시 받기" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "기다리지 않고 시작" }));
    expect(screen.getByRole("button", { name: "멈추기" })).toBeInTheDocument();
  });

  it("다른 앱으로 나가면 자동으로 멈추고 돌아와도 직접 눌러야 계속한다", async () => {
    await start(); await go(15000);
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("pagehide"));
    });
    const count = v.said.length;
    await go(30000);
    expect(v.said).toHaveLength(count);
    expect(screen.getByText("다른 화면을 열어 잠깐 멈췄어요")).toBeInTheDocument();
    visibility.mockReturnValue("visible");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await go(1000);
    expect(v.said).toHaveLength(count);
    fireEvent.click(screen.getByRole("button", { name: "계속" }));
    await go(4000);
    expect(v.said.length).toBeGreaterThan(count);
    expect(screen.getByRole("timer")).toHaveAttribute("aria-label", "남은 시간 0:51");
    visibility.mockRestore();
  });

  it("실수로 처음부터를 눌러도 확인 전에는 운동을 초기화하지 않는다", async () => {
    await start(); await go(25000);
    fireEvent.click(screen.getByRole("button", { name: "처음부터" }));
    expect(screen.getByRole("group", { name: "처음부터 다시 시작 확인" })).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveAttribute("aria-label", "남은 시간 0:45");
    await go(5000);
    fireEvent.click(screen.getByRole("button", { name: "돌아가기" }));
    expect(screen.getByRole("button", { name: "멈추기" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "처음부터" }));
    fireEvent.click(screen.getByRole("button", { name: "처음부터 다시" }));
    expect(screen.getByRole("timer")).toHaveAttribute("aria-label", "남은 시간 0:10");
  });

  it("완료 화면에서 방금 한 설정을 바로 저장할 수 있다", async () => {
    await start(); await go(totalMs(T)! + 200);
    fireEvent.click(screen.getByRole("button", { name: "이 설정을 내 루틴에 저장" }));
    expect(screen.getByRole("tab", { name: "내 루틴" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("button", { name: "지금 설정 저장" }));
    expect(saved("153combo:routines")[0].s).toEqual(T);
  });
});

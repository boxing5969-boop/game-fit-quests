import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { totalMs } from "@/lib/boxingTimer";
import { DEFAULT_COMBO } from "@/lib/comboCall";
import { newSession, saysBetween } from "@/lib/comboSession";

// 콤보 구령 — 고르기 · 내 콤보 · 달리는 동안 잡는 말이 표와 같은지 (2026-12-31 · 문서 110)

const v = vi.hoisted(() => ({ said: [] as { v: string; at: number }[], hush: 0, rest: 0, ready: true }));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "member", profile: null, user: { id: "u1" } }) }));
vi.mock("@/services/sparringVideoService", () => ({ SPARVID_KEY: ["sparvid"], endMatch: vi.fn() }));
vi.mock("@/components/sparring/SparringRecorderPanel", () => ({ default: () => null, COACH_MATCH_MAX_MIN: 30 }));
vi.mock("@/lib/loudBell", () => ({ unlockLoud: vi.fn(), releaseLoud: vi.fn(), resumeLoud: vi.fn(), loudBell: vi.fn(), loudBeep: vi.fn(), loudClapper: vi.fn() }));
vi.mock("@/lib/coachVoice", async (orig) => {
  const real = await orig<typeof import("@/lib/coachVoice")>();
  return {
    coachLen: real.coachLen,
    coachReady: () => v.ready,
    loadCoach: async () => v.ready,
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

beforeEach(() => {
  localStorage.clear();
  v.said = [];
  v.hush = 0;
  v.rest = 0;
  v.ready = true;
});

describe("콤보 구령 고르기", () => {
  it("화면을 닫으면 풀어 둔 목소리를 내려놓을 차비를 한다", async () => {
    const { unmount } = open();
    await screen.findByRole("dialog", { name: "콤보 구령" });
    await screen.findByRole("button", { name: "시작" });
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
    fireEvent.click(await screen.findByRole("button", { name: /샌드백/ }));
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
    expect(await screen.findByRole("button", { name: "원투 훅 빼기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "시작" })).toBeEnabled();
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
    fireEvent.click(screen.getByRole("button", { name: "시작" }));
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
});

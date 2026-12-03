import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SelfStatus } from "@/services/sparringVideoService";

// 🎥 링 영상 받기 — 운동 끝나고 받기 (2026-12-03 · docs/features/64-스파링-영상.md)

const T0 = Math.floor(Date.now() / 1000) - 50 * 60; // 50분 전부터 2분 칸 10개(19:xx 같은 시각은 시험이 보지 않는다)
const seg = (i: number, lv = 3) => [T0 + i * 120, 120, lv] as [number, number, number];
const mocks = vi.hoisted(() => ({
  blocks: null as unknown,
  partners: null as unknown,
  livePartners: null as unknown,
  afterRequest: vi.fn(),
  selfRespond: vi.fn(),
  setAfterAuto: vi.fn(),
  selfRequest: vi.fn(),
  selfCancel: vi.fn(),
}));

vi.mock("@/services/sparringVideoService", () => ({
  SPARVID_KEY: ["153sparvid"],
  useAfterBlocks: () => ({ data: mocks.blocks, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
  useAfterPartners: (range: unknown) => ({ data: range ? mocks.partners : undefined, isLoading: false, isError: false }),
  useSelfPartners: (on: boolean) => ({ data: on ? mocks.livePartners : undefined, isLoading: false, isError: false }),
  afterRequest: (...a: unknown[]) => mocks.afterRequest(...a),
  selfRespond: (...a: unknown[]) => mocks.selfRespond(...a),
  selfRequest: (...a: unknown[]) => mocks.selfRequest(...a),
  selfCancel: (...a: unknown[]) => mocks.selfCancel(...a),
  selfEnd: vi.fn(),
  setAfterAuto: (...a: unknown[]) => mocks.setAfterAuto(...a),
}));
vi.mock("./MittSoundRow", () => ({ default: () => <div>영상 소리 줄</div> }));
vi.mock("@/components/SparringConsentModal", () => ({ default: () => <div>동의서</div> }));

import SelfRecordSheet from "./SelfRecordSheet";

const base: SelfStatus = { available: true, branch: "153복싱짐 선릉역점", checked_in: true, my_block: null, audio_me: true, audio_all_me: true, incoming: [], after: [], live: null };

const renderSheet = (status: SelfStatus, extra: { onOpenVideos?: () => void; focusId?: string | null } = {}) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <SelfRecordSheet
          open
          status={status}
          loading={false}
          errorText={null}
          focusId={extra.focusId ?? null}
          myName="이용희"
          defaultName="이용희"
          onRefresh={async () => undefined}
          onClose={() => undefined}
          onOpenVideos={extra.onOpenVideos ?? (() => undefined)}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

/** SNAP_DIR 이 있으면 지금 화면 HTML 을 남긴다(크롬으로 휴대폰 폭 그림 확인용 · 시험에는 영향 없음) */
const snap = (name: string) => {
  const dir = process.env.SNAP_DIR;
  if (dir) writeFileSync(`${dir}/${name}.html`, document.body.innerHTML);
};

describe("SelfRecordSheet — 운동 끝나고 받기", () => {
  beforeEach(() => {
    mocks.blocks = {
      available: true,
      windows: [{ start: new Date((T0 - 600) * 1000).toISOString(), end: new Date().toISOString() }],
      blocks: [
        {
          start: new Date(T0 * 1000).toISOString(),
          end: new Date((T0 + 10 * 120) * 1000).toISOString(),
          segs: [seg(0, 2), seg(1), seg(2), seg(3, 0), seg(4), seg(5, 1), seg(6), seg(7), seg(8, 2), seg(9)],
        },
      ],
      mine: [],
      auto_accept: false,
    };
    mocks.partners = {
      people: [{ user_id: "p1", name: "함은미", checked_in_at: new Date((T0 - 300) * 1000).toISOString(), audio_all: true }],
      coaches: [{ user_id: "c1", name: "박성현", title: "코치", audio_ok: true, audio_all: false }],
    };
    mocks.livePartners = {
      people: [{ user_id: "p2", name: "김지온", checked_in_at: new Date(Date.now() - 20 * 60_000).toISOString(), audio_all: true }],
      coaches: [{ user_id: "c1", name: "박성현", title: "코치", audio_ok: true, audio_all: true }],
    };
    mocks.afterRequest.mockReset();
    mocks.selfRespond.mockReset();
    mocks.setAfterAuto.mockReset();
    mocks.selfRequest.mockReset();
    mocks.selfCancel.mockReset();
    window.localStorage.clear();
  });

  it("라운드 고르기 없이 — 덩어리 · 2분 칸 · 20분이면 전체가 골라져 있다", () => {
    renderSheet(base);
    expect(screen.getByRole("dialog", { name: "링 영상 찍기 · 받기" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "끝나고 받기" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText("라운드")).toBeNull();
    expect(screen.getAllByRole("button", { pressed: true }).length).toBeGreaterThanOrEqual(10); // 칸 10 + 스파링 고르기
    expect(screen.getByText(/고른 구간/)).toHaveTextContent("20분");
    snap("after-sparring");
  });

  it("스파링 — 같이 한 사람(소리 동의 표시)을 고르고 받기 → 서버에 구간 · 상대", async () => {
    mocks.afterRequest.mockResolvedValue({ ok: true, status: "pending", request_id: "r1", partner_name: "함은미", expires_at: "", when: "오늘 12:00~12:20" });
    renderSheet(base);
    expect(screen.getByText(/같이 한 분도 「영상 소리」를 켰으면/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /함은미/ }));
    expect(screen.getByText(/스파링 소리도 담겨요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "함은미 님과 영상 받기" }));
    await waitFor(() => expect(mocks.afterRequest).toHaveBeenCalledTimes(1));
    const [kind, start, end, partner] = mocks.afterRequest.mock.calls[0];
    expect(kind).toBe("sparring");
    expect(Date.parse(start as string)).toBe(T0 * 1000);
    expect(Date.parse(end as string)).toBe((T0 + 1200) * 1000);
    expect(partner).toBe("p1");
    expect(await screen.findByText("확인을 보냈어요")).toBeInTheDocument();
    snap("after-pending");
  });

  it("칸 고르기 — 처음 · 끝 칸 → 미트는 코치님 없이도 바로", async () => {
    mocks.afterRequest.mockResolvedValue({ ok: true, status: "done", match: { id: "m1", film_ok: true, audio: true }, when: "오늘" });
    renderSheet(base);
    fireEvent.click(screen.getByRole("button", { name: /미트/ }));
    const grid = screen.getAllByRole("button").filter((b) => /^\d{2}:\d{2}$/.test(b.getAttribute("aria-label") ?? ""));
    expect(grid).toHaveLength(10);
    fireEvent.click(grid[2]); // 새로 고르기 시작
    fireEvent.click(grid[4]);
    expect(screen.getByText(/고른 구간/)).toHaveTextContent("6분");
    snap("after-mitt-partial");
    fireEvent.click(screen.getByRole("button", { name: /미트 영상 받기/ }));
    await waitFor(() => expect(mocks.afterRequest).toHaveBeenCalledTimes(1));
    const [kind, start, end, holder] = mocks.afterRequest.mock.calls[0];
    expect(kind).toBe("mitt");
    expect(Date.parse(start as string)).toBe((T0 + 240) * 1000);
    expect(Date.parse(end as string)).toBe((T0 + 600) * 1000);
    expect(holder).toBeNull();
    expect(await screen.findByText("받았어요!")).toBeInTheDocument();
    expect(screen.getByText(/소리도 담겨요/)).toBeInTheDocument();
  });

  it("받은 칸은 「받음」 · 고를 수 없고 처음 고르기에서 빠진다", () => {
    (mocks.blocks as { mine: unknown[] }).mine = [
      { start: new Date((T0 + 240) * 1000).toISOString(), end: new Date((T0 + 480) * 1000).toISOString(), kind: "mitt", state: "making" },
    ];
    renderSheet(base);
    expect(screen.getAllByText("받음")).toHaveLength(2);
    expect(screen.getByText("내가 운동한 처음 칸과 끝 칸을 눌러 주세요")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /영상 받기/ })).toBeNull();
  });

  it("출석이 없으면 안내 · 움직임이 없으면 안내", () => {
    mocks.blocks = { available: true, windows: [], blocks: [], mine: [] };
    const { unmount } = renderSheet(base);
    expect(screen.getByText(/출석한 기록이 없어요/)).toBeInTheDocument();
    unmount();
    mocks.blocks = { available: true, windows: [{ start: "2026-12-03T00:00:00Z", end: "2026-12-03T01:00:00Z" }], blocks: [], mine: [] };
    renderSheet(base);
    expect(screen.getByText(/링에서 움직임이 아직 없어요/)).toBeInTheDocument();
  });

  it("받은 확인 요청 — 「다음부터 자동으로 받기」 체크하고 확인", async () => {
    mocks.selfRespond.mockResolvedValue({ ok: true, status: "done" });
    mocks.setAfterAuto.mockResolvedValue({ ok: true, auto: true });
    renderSheet({
      ...base,
      incoming: [
        {
          id: "r9", from_name: "함은미", kind: "sparring", mode: "after",
          start_at: new Date(T0 * 1000).toISOString(), end_at: new Date((T0 + 360) * 1000).toISOString(),
          rounds: 1, round_sec: 360, rest_sec: 0, created_at: "", expires_at: "",
        },
      ],
    }, { focusId: "r9" });
    const card = screen.getByText(/같이 찍힌 스파링 영상을 받으려고 해요/).closest("div") as HTMLElement;
    expect(within(card).getByText(/6분/)).toBeInTheDocument();
    snap("after-incoming");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "확인 · 같이 받기" }));
    await waitFor(() => expect(mocks.selfRespond).toHaveBeenCalledWith("r9", true));
    expect(mocks.setAfterAuto).toHaveBeenCalledWith(true);
  });

  it("받은 영상 줄 — 영상이 오면 「보기」", () => {
    const open = vi.fn();
    renderSheet({
      ...base,
      after: [
        {
          id: "a1", kind: "mitt", start_at: new Date(T0 * 1000).toISOString(), end_at: new Date((T0 + 360) * 1000).toISOString(),
          status: "accepted", mine: true, other_name: null, holder_name: "박성현", created_at: "", expires_at: "",
          film_ok: true, match_status: "done", video_id: "v1", audio: true,
        },
      ],
    }, { onOpenVideos: open });
    expect(screen.getByText(/영상이 왔어요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "보기" }));
    expect(open).toHaveBeenCalled();
  });

  it("지금 찍기 — 미트는 누르면 바로(라운드 없이 6 × 300초 · 쉬기 0) · 고른 칸은 기억", async () => {
    mocks.selfRequest.mockResolvedValue({ ok: true, status: "live", match: { id: "m1" } });
    const { unmount } = renderSheet(base);
    fireEvent.click(screen.getByRole("tab", { name: "지금 찍기" }));
    expect(screen.queryByText(/링에서 움직인 시간/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /미트/ }));
    fireEvent.click(screen.getByRole("button", { name: /박성현/ }));
    expect(screen.getByText(/박성현 코치님도 동의했어요/)).toBeInTheDocument();
    snap("live-mitt");
    fireEvent.click(screen.getByRole("button", { name: "● 미트 찍기 시작" }));
    await waitFor(() => expect(mocks.selfRequest).toHaveBeenCalledWith("mitt", "c1", 6, 300, 0));
    unmount();
    renderSheet(base);
    expect(screen.getByRole("tab", { name: "지금 찍기" })).toHaveAttribute("aria-selected", "true");
  });

  it("지금 찍기 — 스파링은 오늘 출석한 사람에게 요청 · 기다림 카드에서 취소", async () => {
    mocks.selfRequest.mockResolvedValue({ ok: true, status: "pending", request_id: "q1", partner_name: "김지온", expires_at: "" });
    mocks.selfCancel.mockResolvedValue({ ok: true });
    window.localStorage.setItem("153sparvid.rec-mode", "live");
    const { unmount } = renderSheet(base);
    expect(screen.getByRole("button", { name: "같이 찍을 사람을 골라 주세요" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /김지온/ }));
    fireEvent.click(screen.getByRole("button", { name: "김지온 님에게 찍기 요청" }));
    await waitFor(() => expect(mocks.selfRequest).toHaveBeenCalledWith("sparring", "p2", 6, 300, 0));
    unmount();
    renderSheet({
      ...base,
      outgoing: { id: "q1", partner_name: "김지온", status: "pending", created_at: "", expires_at: new Date(Date.now() + 150_000).toISOString(), match_id: null },
    });
    expect(screen.getByText(/김지온 님 수락을 기다려요/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /찍기 요청/ })).toBeNull();
    snap("live-waiting");
    fireEvent.click(screen.getByRole("button", { name: "요청 취소" }));
    await waitFor(() => expect(mocks.selfCancel).toHaveBeenCalledWith("q1"));
  });

  it("지금 찍기 — 출석 전이면 안내만 · 시작 단추 없음", () => {
    window.localStorage.setItem("153sparvid.rec-mode", "live");
    renderSheet({ ...base, checked_in: false });
    expect(screen.getByText("오늘 출석 체크를 먼저 해 주세요")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /찍기 시작|찍기 요청|골라 주세요/ })).toBeNull();
  });

  it("지금 찍기로 시작한 촬영은 지난 시간 · 「끝을 누를 때까지 · 최대 30분」 · 끝 단추", () => {
    renderSheet({
      ...base,
      live: {
        id: "m2", match_code: "sunreung-261203-02", kind: "mitt", started_at: new Date(Date.now() - 125_000).toISOString(),
        rounds: 6, round_sec: 300, rest_sec: 0, ends_at_est: "", a_name: "이용희", b_name: null, film_ok: true,
        started_via: "member", can_end: true, audio: true, holder_name: null,
      },
    });
    expect(screen.getByText("찍는 중")).toBeInTheDocument();
    expect(screen.getByText(/2:0[5-9]/)).toBeInTheDocument();
    expect(screen.getByText(/끝을 누를 때까지 · 최대 30분/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "끝 · 영상 만들기" })).toBeInTheDocument();
    snap("live-recording");
  });

  it("코치님이 기록 중인 경기는 지난 시간 · 끝은 코치님", () => {
    renderSheet({
      ...base,
      live: {
        id: "m1", match_code: "sunreung-261203-01", kind: "sparring", started_at: new Date(Date.now() - 65_000).toISOString(),
        rounds: 3, round_sec: 600, rest_sec: 0, ends_at_est: "", a_name: "이용희", b_name: "함은미", film_ok: true,
        started_via: "coach", can_end: false, audio: false, holder_name: null,
      },
    });
    expect(screen.getByText("기록 중")).toBeInTheDocument();
    expect(screen.getByText(/1:0[5-9]/)).toBeInTheDocument();
    expect(screen.getByText(/끝은 코치님이 눌러요/)).toBeInTheDocument();
  });
});

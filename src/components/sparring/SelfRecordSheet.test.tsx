import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { writeFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SelfStatus } from "@/services/sparringVideoService";

// 🎥 링 영상 찍기 · 받기 — 12-03 밤 「간편하게」(지금 찍기 = 시작 · 끝 · 끝나고 받기 = 손잡이 시간 막대 · 코치님 「누구 미트?」)
//    docs/features/64-스파링-영상.md

// Radix 슬라이더는 크기를 ResizeObserver 로 본다 — jsdom 에는 없어서 빈 것으로
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= RO;

const T0 = Math.floor(Date.now() / 1000) - 50 * 60; // 50분 전부터 2분 조각 10개(20분)
const seg = (i: number, lv = 3) => [T0 + i * 120, 120, lv] as [number, number, number];
const mocks = vi.hoisted(() => ({
  blocks: null as unknown,
  partners: null as unknown,
  livePartners: null as unknown,
  afterRequest: vi.fn(),
  afterMittFor: vi.fn(),
  selfRespond: vi.fn(),
  setAfterAuto: vi.fn(),
  liveStart: vi.fn(),
  liveEnd: vi.fn(),
  selfCancel: vi.fn(),
}));

// 영상 촬영 동의 「동의하고 찍기」(12-22)
const film = vi.hoisted(() => ({ my: null as unknown, set: vi.fn(async (..._a: unknown[]) => ({ ok: true, on: true, removed: 0 })) }));
vi.mock("@/services/sparringVideoService", () => ({
  SPARVID_KEY: ["153sparvid"],
  useAfterBlocks: () => ({ data: mocks.blocks, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
  useAfterPartners: (range: unknown) => ({ data: range ? mocks.partners : undefined, isLoading: false, isError: false }),
  useSelfPartners: (on: boolean) => ({ data: on ? mocks.livePartners : undefined, isLoading: false, isError: false }),
  afterRequest: (...a: unknown[]) => mocks.afterRequest(...a),
  afterMittFor: (...a: unknown[]) => mocks.afterMittFor(...a),
  selfRespond: (...a: unknown[]) => mocks.selfRespond(...a),
  liveStart: (...a: unknown[]) => mocks.liveStart(...a),
  liveEnd: (...a: unknown[]) => mocks.liveEnd(...a),
  selfCancel: (...a: unknown[]) => mocks.selfCancel(...a),
  selfEnd: vi.fn(),
  setAfterAuto: (...a: unknown[]) => mocks.setAfterAuto(...a),
  useFilmMy: () => ({ data: film.my, isLoading: false }),
  setFilmConsent: (...a: unknown[]) => film.set(...a),
}));
vi.mock("./RingPowerButton", () => ({ default: () => null }));
vi.mock("./MittSoundRow", () => ({ default: () => <div>영상 소리 줄</div> }));
vi.mock("@/components/SparringConsentModal", () => ({ default: () => <div>동의서</div> }));

import SelfRecordSheet from "./SelfRecordSheet";

const base: SelfStatus = { available: true, branch: "153복싱짐 선릉역점", checked_in: true, my_block: null, audio_me: true, audio_all_me: true, incoming: [], after: [], live: null };
const coach: SelfStatus = { ...base, checked_in: false, staff: true };

const renderSheet = (
  status: SelfStatus,
  extra: { onOpenVideos?: () => void; onPhone?: () => void; ringReady?: boolean; focusId?: string | null; initialMode?: "live" | "after" | null } = {},
) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <SelfRecordSheet
          open
          initialMode={extra.initialMode ?? null}
          status={status}
          loading={false}
          errorText={null}
          focusId={extra.focusId ?? null}
          myName="이용희"
          defaultName="이용희"
          onRefresh={async () => undefined}
          onClose={() => undefined}
          onOpenVideos={extra.onOpenVideos ?? (() => undefined)}
          onPhone={extra.onPhone ?? (() => undefined)}
          ringReady={extra.ringReady ?? true}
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

const picked = () => screen.getByText(/고른 구간/);

describe("SelfRecordSheet — 지금 찍기 · 끝나고 받기", () => {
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
      people: [
        { user_id: "p2", name: "김지온", checked_in_at: new Date(Date.now() - 20 * 60_000).toISOString(), audio_all: true, film_ok: true },
        { user_id: "p3", name: "이서준", checked_in_at: new Date(Date.now() - 10 * 60_000).toISOString(), audio_all: false, film_ok: false },
      ],
      coaches: [{ user_id: "c1", name: "박성현", title: "코치", audio_ok: true, audio_all: true }],
    };
    for (const f of [mocks.afterRequest, mocks.afterMittFor, mocks.selfRespond, mocks.setAfterAuto, mocks.liveStart, mocks.liveEnd, mocks.selfCancel]) f.mockReset();
    window.localStorage.clear();
  });

  it("끝나고 받기 — 미트가 먼저 · 손잡이 두 개 · 처음엔 가장 많이 움직인 10분 · 볼 수 있는 시각 · 설정은 접혀 있다", () => {
    renderSheet(base, { initialMode: "after" });
    expect(screen.getByRole("dialog", { name: "영상 찍기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^🥊 미트/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("slider")).toHaveLength(2);
    expect(picked()).toHaveTextContent("10분");
    expect(screen.getByText(/「내 영상」에서 봐요 · 처음엔 나만/)).toHaveTextContent(/\d{2}:\d{2}~\d{2}:\d{2}쯤/);
    snap("after-default");
    expect(screen.getByRole("button", { name: "가장 많이 움직인 10분" })).toBeInTheDocument();
    expect(screen.queryByText("영상 소리 줄")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /설정 · 소리 · 자동 받기/ }));
    expect(screen.getByText("영상 소리 줄")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "같이 찍힌 영상 자동으로 받기" })).toBeInTheDocument();
  });

  it("링 소리 스위치가 꺼진 지점(ring_audio false) — 「소리 없이 와요」 · 사람 줄 🔊 없음 (12-04)", () => {
    const { unmount } = renderSheet(base);
    fireEvent.click(screen.getByRole("button", { name: /스파링 찍기/ }));
    expect(screen.getByRole("button", { name: /김지온/ })).toHaveTextContent("🔊");
    unmount();
    renderSheet({ ...base, ring_audio: false });
    fireEvent.click(screen.getByRole("button", { name: /스파링 찍기/ }));
    expect(screen.getByRole("button", { name: /김지온/ })).not.toHaveTextContent("🔊");
    expect(screen.queryByText(/🔊 = 소리 동의/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "뒤로" }));
    fireEvent.click(screen.getByRole("button", { name: /설정 · 소리 · 자동 받기/ }));
    expect(screen.getByText(/지금은 링 영상에 소리를 넣지 않아요/)).toBeInTheDocument();
    expect(screen.getByText(/지금은 소리 없이 와요/)).toBeInTheDocument();
  });

  it("스파링 — 누구랑 했는지 고르고 받기 → 서버에 그 10분 · 상대", async () => {
    mocks.afterRequest.mockResolvedValue({ ok: true, status: "pending", request_id: "r1", partner_name: "함은미", expires_at: "", when: "오늘 12:08~12:18" });
    renderSheet(base, { initialMode: "after" });
    fireEvent.click(screen.getByRole("button", { name: /^🥊 스파링/ }));
    fireEvent.click(screen.getByRole("button", { name: /함은미/ }));
    snap("after-sparring");
    fireEvent.click(screen.getByRole("button", { name: "함은미 님과 영상 받기" }));
    await waitFor(() => expect(mocks.afterRequest).toHaveBeenCalledTimes(1));
    const [kind, start, end, partner] = mocks.afterRequest.mock.calls[0];
    expect(kind).toBe("sparring");
    expect(Date.parse(start as string)).toBe((T0 + 480) * 1000);
    expect(Date.parse(end as string)).toBe((T0 + 1080) * 1000);
    expect(partner).toBe("p1");
    expect(await screen.findByText("확인을 보냈어요")).toBeInTheDocument();
  });

  it("미트 — 손잡이를 밀면(처음 → 맨 앞) 구간이 바뀌고 코치님 없이도 바로 · 처음엔 나만", async () => {
    mocks.afterRequest.mockResolvedValue({ ok: true, status: "done", match: { id: "m1", film_ok: true, audio: true }, when: "오늘" });
    renderSheet(base, { initialMode: "after" });
    const [first] = screen.getAllByRole("slider");
    fireEvent.focus(first);
    fireEvent.keyDown(first, { key: "Home" });
    expect(picked()).toHaveTextContent("18분");
    snap("after-mitt");
    fireEvent.click(screen.getByRole("button", { name: /미트 영상 받기/ }));
    await waitFor(() => expect(mocks.afterRequest).toHaveBeenCalledTimes(1));
    const [kind, start, end, holder] = mocks.afterRequest.mock.calls[0];
    expect(kind).toBe("mitt");
    expect(Date.parse(start as string)).toBe(T0 * 1000);
    expect(Date.parse(end as string)).toBe((T0 + 1080) * 1000);
    expect(holder).toBeNull();
    expect(await screen.findByText("받았어요!")).toBeInTheDocument();
    expect(screen.getByText(/볼 수 있어요/)).toHaveTextContent(/\d{2}:\d{2}~\d{2}:\d{2}쯤 볼 수 있어요/);
    expect(screen.getByText(/처음엔 나만 보여요/)).toBeInTheDocument();
  });

  it("받은 구간은 피해서 고른다 · 다 받은 덩어리는 받기 단추 없음", () => {
    (mocks.blocks as { mine: unknown[] }).mine = [
      { start: new Date((T0 + 600) * 1000).toISOString(), end: new Date((T0 + 900) * 1000).toISOString(), kind: "mitt", state: "making" },
    ];
    const { unmount } = renderSheet(base, { initialMode: "after" });
    expect(picked()).toHaveTextContent("10분");
    fireEvent.click(screen.getByRole("button", { name: "전체 20분" }));
    expect(picked()).toHaveTextContent("20분");
    unmount();
    (mocks.blocks as { mine: unknown[] }).mine = [
      { start: new Date(T0 * 1000).toISOString(), end: new Date((T0 + 1200) * 1000).toISOString(), kind: "mitt", state: "ready" },
    ];
    renderSheet(base, { initialMode: "after" });
    expect(screen.getByText("이 시간은 이미 받았어요")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /영상 받기/ })).toBeNull();
  });

  it("출석이 없으면 안내 · 움직임이 없으면 안내", () => {
    mocks.blocks = { available: true, windows: [], blocks: [], mine: [] };
    const { unmount } = renderSheet(base, { initialMode: "after" });
    expect(screen.getByText(/출석한 기록이 없어요/)).toBeInTheDocument();
    unmount();
    mocks.blocks = { available: true, windows: [{ start: "2026-12-03T00:00:00Z", end: "2026-12-03T01:00:00Z" }], blocks: [], mine: [] };
    renderSheet(base, { initialMode: "after" });
    expect(screen.getByText(/링에서 움직임이 아직 없어요/)).toBeInTheDocument();
  });

  it("코치님 끝나고 받기 — 미트는 「누구 미트예요?」 회원을 골라 그 회원에게 보내기", async () => {
    mocks.blocks = { ...(mocks.blocks as object), staff: true };
    mocks.afterMittFor.mockResolvedValue({ ok: true, status: "done", match: { id: "m3", film_ok: true, audio: false }, when: "오늘", member_name: "함은미" });
    renderSheet(coach, { initialMode: "after" });
    expect(screen.getByText("누구 미트예요?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "누구 미트인지 골라 주세요" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /함은미/ }));
    snap("after-coach-mitt");
    fireEvent.click(screen.getByRole("button", { name: /함은미 님에게 미트 영상 보내기/ }));
    await waitFor(() => expect(mocks.afterMittFor).toHaveBeenCalledTimes(1));
    const [member, start, end] = mocks.afterMittFor.mock.calls[0];
    expect(member).toBe("p1");
    expect(Date.parse(start as string)).toBe((T0 + 480) * 1000);
    expect(Date.parse(end as string)).toBe((T0 + 1080) * 1000);
    expect(mocks.afterRequest).not.toHaveBeenCalled();
    expect(await screen.findByText("보냈어요!")).toBeInTheDocument();
    expect(screen.getByText(/처음엔 함은미 님만 봐요/)).toBeInTheDocument();
  });

  it("받은 확인 요청(지금 찍기로 같이 찍은 것) — 「다음부터 자동으로 받기」 체크하고 확인", async () => {
    mocks.selfRespond.mockResolvedValue({ ok: true, status: "done" });
    mocks.setAfterAuto.mockResolvedValue({ ok: true, auto: true });
    renderSheet(
      {
        ...base,
        incoming: [
          {
            id: "r9", from_name: "함은미", kind: "sparring", mode: "after", origin: "live",
            start_at: new Date(T0 * 1000).toISOString(), end_at: new Date((T0 + 360) * 1000).toISOString(),
            rounds: 1, round_sec: 360, rest_sec: 0, created_at: "", expires_at: "",
          },
        ],
      },
      { focusId: "r9" },
    );
    const card = screen.getByText(/방금 같이 찍은 스파링 영상이에요/).closest("div") as HTMLElement;
    expect(within(card).getByText(/6분/)).toBeInTheDocument();
    snap("after-incoming");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "확인 · 같이 받기" }));
    await waitFor(() => expect(mocks.selfRespond).toHaveBeenCalledWith("r9", true));
    expect(mocks.setAfterAuto).toHaveBeenCalledWith(true);
  });

  it("최근 영상 줄 — 영상이 오면 「보기」 · 코치님이 보내 준 미트", () => {
    const open = vi.fn();
    renderSheet(
      {
        ...base,
        after: [
          {
            id: "a1", kind: "mitt", origin: "coach", start_at: new Date(T0 * 1000).toISOString(), end_at: new Date((T0 + 360) * 1000).toISOString(),
            status: "accepted", mine: false, other_name: "박성현", holder_name: "박성현 코치님", created_at: "", expires_at: "",
            film_ok: true, match_status: "done", video_id: "v1", audio: true,
          },
        ],
      },
      { onOpenVideos: open, initialMode: "after" },
    );
    expect(screen.getByText(/미트 · 박성현 코치님/)).toBeInTheDocument();
    expect(screen.getByText(/영상이 왔어요/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "보기" }));
    expect(open).toHaveBeenCalled();
  });

  it("영상 찍기 — 미트는 한 번 누르면 바로 (12-22 「조금더 심플하고 쉽게」)", async () => {
    mocks.liveStart.mockResolvedValue({ ok: true, status: "live", id: "k1", started_at: new Date().toISOString() });
    renderSheet(base);
    expect(screen.queryByText(/링에서 움직인 시간/)).toBeNull();
    expect(screen.queryByText("박성현")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /미트 찍기/ }));
    await waitFor(() => expect(mocks.liveStart).toHaveBeenCalledWith("mitt", { holder: null }));
    expect(mocks.liveStart).toHaveBeenCalledTimes(1);
  });

  it("영상 찍기 — 스파링은 상대 이름을 누르면 바로(두 번)", async () => {
    mocks.liveStart.mockResolvedValue({ ok: true, status: "live", id: "k2", started_at: new Date().toISOString() });
    renderSheet(base);
    fireEvent.click(screen.getByRole("button", { name: /스파링 찍기/ }));
    expect(mocks.liveStart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /김지온/ }));
    await waitFor(() => expect(mocks.liveStart).toHaveBeenCalledWith("sparring", { partner: "p2" }));
  });

  it("동의 전인 어른 회원 — 막지 않고 「미트 찍기」 → 「동의하고 찍기」 한 번이면 바로 찍는다 (12-22)", async () => {
    film.my = { on: false, block: "동의서 없음", quick: true, need_adult: false };
    film.set.mockClear();
    mocks.liveStart.mockResolvedValueOnce({ ok: false, need_consent: true, reason: "동의서 없음" });
    renderSheet({ ...base, my_block: "동의서 없음" });
    fireEvent.click(screen.getByRole("button", { name: /미트 찍기/ }));
    fireEvent.click(await screen.findByRole("button", { name: "동의하고 찍기" }));
    await waitFor(() => expect(film.set).toHaveBeenCalledWith(true, false));
    await waitFor(() => expect(mocks.liveStart).toHaveBeenCalledTimes(2));
    film.my = null;
  });

  it("생년월일이 없으면 만 18세 이상인지 눌러야 동의할 수 있다", async () => {
    film.my = { on: false, block: "동의서 없음", quick: true, need_adult: true };
    mocks.liveStart.mockResolvedValueOnce({ ok: false, need_consent: true, reason: "동의서 없음" });
    renderSheet({ ...base, my_block: "동의서 없음" });
    fireEvent.click(screen.getByRole("button", { name: /미트 찍기/ }));
    const go = await screen.findByRole("button", { name: "동의하고 찍기" });
    expect(go).toBeDisabled();
    fireEvent.click(screen.getByLabelText("만 18세 이상이에요"));
    expect(go).toBeEnabled();
    film.my = null;
  });

  it("18세 미만은 보호자와 함께 쓰는 동의서로", () => {
    film.my = { on: false, block: "보호자 동의 없음", quick: false, need_adult: false };
    renderSheet({ ...base, my_block: "보호자 동의 없음" });
    expect(screen.getByText(/보호자와 함께 동의서를 쓰면/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /미트 찍기/ })).toBeNull();
    film.my = null;
  });

  it("스파링 상대 — 카드 단추 하나로 동의와 확인을 같이 한다", async () => {
    film.my = { on: false, block: "동의서 없음", quick: true, need_adult: false };
    film.set.mockClear();
    mocks.selfRespond.mockResolvedValueOnce({ ok: true, status: "done" });
    const t = Date.now();
    renderSheet({
      ...base,
      my_block: "동의서 없음",
      incoming: [{ id: "r9", from_name: "김복싱", kind: "sparring", mode: "after", origin: "live", start_at: new Date(t - 600_000).toISOString(), end_at: new Date(t - 60_000).toISOString(), rounds: 1, round_sec: 540, rest_sec: 0, created_at: new Date(t).toISOString(), expires_at: new Date(t + 86_400_000).toISOString() }],
    } as never);
    fireEvent.click(screen.getByRole("button", { name: "동의하고 같이 받기" }));
    await waitFor(() => expect(film.set).toHaveBeenCalledWith(true, false));
    await waitFor(() => expect(mocks.selfRespond).toHaveBeenCalledWith("r9", true));
    film.my = null;
  });

  it("링 카메라가 꺼져 있으면 사람을 고르기 전에 「휴대폰으로 찍기」", () => {
    const phone = vi.fn();
    renderSheet(base, { ringReady: false, onPhone: phone });
    expect(screen.getByText("지금은 링 카메라가 꺼져 있어요")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /미트 찍기|스파링 찍기/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "휴대폰으로 찍기" }));
    expect(phone).toHaveBeenCalledTimes(1);
  });

  it("「깜빡하고 못 찍었어요」 → 끝나고 받기 · 뒤로 오면 다시 찍기", () => {
    renderSheet(base);
    fireEvent.click(screen.getByRole("button", { name: /깜빡하고 못 찍었어요/ }));
    expect(picked()).toHaveTextContent("10분");
    fireEvent.click(screen.getByRole("button", { name: "뒤로" }));
    expect(screen.getByRole("button", { name: /미트 찍기/ })).toBeInTheDocument();
  });

  it("코치님 — 출석 없이 · 회원 이름을 누르면 그 회원 미트(동의 전 회원은 못 고름) · 나도 된다", async () => {
    mocks.liveStart.mockResolvedValue({ ok: true, status: "live", id: "k3", started_at: new Date().toISOString() });
    renderSheet(coach);
    fireEvent.click(screen.getByRole("button", { name: /미트 찍기/ }));
    expect(mocks.liveStart).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /이서준/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /김지온/ }));
    await waitFor(() => expect(mocks.liveStart).toHaveBeenCalledWith("mitt", { member: "p2" }));
    fireEvent.click(await screen.findByRole("button", { name: /미트 찍기/ }));
    fireEvent.click(screen.getByRole("button", { name: /나 · 내 미트/ }));
    await waitFor(() => expect(mocks.liveStart).toHaveBeenLastCalledWith("mitt", { member: null }));
  });

  it("옛 앱 스파링 요청 기다림 카드는 그대로 · 취소", async () => {
    mocks.selfCancel.mockResolvedValue({ ok: true });
    renderSheet({
      ...base,
      outgoing: { id: "q1", partner_name: "김지온", status: "pending", created_at: "", expires_at: new Date(Date.now() + 150_000).toISOString(), match_id: null },
    });
    expect(screen.getByText(/김지온 님 수락을 기다려요/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /미트 찍기/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "요청 취소" }));
    await waitFor(() => expect(mocks.selfCancel).toHaveBeenCalledWith("q1"));
  });

  it("지금 찍기 — 출석 전 회원은 안내만 · 시작 단추 없음", () => {
    renderSheet({ ...base, checked_in: false }, { initialMode: "live" });
    expect(screen.getByText("오늘 출석 체크를 먼저 해 주세요")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /미트 찍기|스파링 찍기/ })).toBeNull();
  });

  it("지금 찍기 촬영 중(표시) — 지난 시간 · 끝 → 상대 확인 기다림 카드", async () => {
    mocks.liveEnd.mockResolvedValue({ ok: true, status: "pending", kind: "sparring", request_id: "r2", partner_name: "김지온", when: "오늘" });
    renderSheet({
      ...base,
      live: {
        id: "k2", source: "mark", match_code: null, kind: "sparring", started_at: new Date(Date.now() - 125_000).toISOString(),
        rounds: 6, round_sec: 300, rest_sec: 0, ends_at_est: "", a_name: "이용희", b_name: "김지온", film_ok: true,
        started_via: "member", can_end: true, audio: true, holder_name: null,
      },
    });
    expect(screen.getByText("찍는 중")).toBeInTheDocument();
    // 지난 시간 큰 숫자만 — 「지금 끝내면 22:07~」 같은 시각 글(22시 · 12시 · 2시 0x분)과 겹치지 않게 처음부터 끝까지 맞춘다
    expect(screen.getByText(/^2:0[5-9]$/)).toBeInTheDocument();
    expect(screen.getByText(/끝을 누를 때까지 · 최대 30분/)).toBeInTheDocument();
    expect(screen.getByText(/지금 끝내면/)).toHaveTextContent(/\d{2}:\d{2}~\d{2}:\d{2}쯤 「내 영상」에서 봐요/);
    snap("live-recording");
    fireEvent.click(screen.getByRole("button", { name: "끝 · 영상 만들기" }));
    await waitFor(() => expect(mocks.liveEnd).toHaveBeenCalledWith("k2", false));
    expect(await screen.findByText(/김지온 님이 확인하면 몇 분 뒤 두 분 「내 영상」에 들어와요/)).toBeInTheDocument();
    expect(screen.queryByText(/볼 수 있어요/)).toBeNull();
    snap("live-ended-pending");
  });

  it("지금 찍기 미트 끝 → 「21:45~21:49쯤 볼 수 있어요」처럼 볼 수 있는 시각을 크게", async () => {
    mocks.liveEnd.mockResolvedValue({ ok: true, status: "done", kind: "mitt", match: { id: "m9", film_ok: true }, when: "오늘" });
    renderSheet({
      ...base,
      live: {
        id: "k5", source: "mark", match_code: null, kind: "mitt", started_at: new Date(Date.now() - 6 * 60_000).toISOString(),
        rounds: 6, round_sec: 300, rest_sec: 0, ends_at_est: "", a_name: "이용희", b_name: null, film_ok: true,
        started_via: "member", can_end: true, audio: false, holder_name: null,
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "끝 · 영상 만들기" }));
    await waitFor(() => expect(mocks.liveEnd).toHaveBeenCalledWith("k5", false));
    expect(await screen.findByText("수고했어요!")).toBeInTheDocument();
    expect(screen.getByText(/볼 수 있어요/)).toHaveTextContent(/^\d{2}:\d{2}~\d{2}:\d{2}쯤 볼 수 있어요$/);
    expect(screen.getByText(/「훈련 영상 › 내 영상」에 들어와요 · 다 되면 알림이 가요/)).toBeInTheDocument();
    snap("live-ended");
  });

  it("「사용법」 — 처음엔 접혀 있고, 누르면 3단계 · 끝나고 받기 · 알아 두기", () => {
    renderSheet(base, { initialMode: "live" });
    expect(screen.queryByText("폰은 내려놓고 운동하기")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /사용법/ }));
    expect(screen.getByText("「미트 찍기」 · 「스파링 찍기」 누르기")).toBeInTheDocument();
    expect(screen.getByText("폰은 내려놓고 운동하기")).toBeInTheDocument();
    expect(screen.getByText("다 하면 「끝」")).toBeInTheDocument();
    expect(screen.getByText(/운동 중에 폰을 안 꺼냈다면/)).toBeInTheDocument();
    snap("live-guide");
    fireEvent.click(screen.getByRole("button", { name: "사용법 닫기" }));
    expect(screen.queryByText("폰은 내려놓고 운동하기")).toBeNull();
  });

  it("코치님이 기록 중인 경기는 지난 시간 · 끝은 코치님", () => {
    renderSheet({
      ...base,
      live: {
        id: "m1", source: "match", match_code: "sunreung-261203-01", kind: "sparring", started_at: new Date(Date.now() - 65_000).toISOString(),
        rounds: 3, round_sec: 600, rest_sec: 0, ends_at_est: "", a_name: "이용희", b_name: "함은미", film_ok: true,
        started_via: "coach", can_end: false, audio: false, holder_name: null,
      },
    });
    expect(screen.getByText("기록 중")).toBeInTheDocument();
    expect(screen.getByText(/^1:0[5-9]$/)).toBeInTheDocument();
    expect(screen.getByText(/끝은 코치님이 눌러요/)).toBeInTheDocument();
  });
});

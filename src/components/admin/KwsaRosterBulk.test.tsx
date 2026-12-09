import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 진흥회 명단 한 번에 넣기 (12/09) — 지어낸 이름 · 번호만 쓴다
const checkM = vi.fn(async (phones: string[]) =>
  phones.map((phone) => ({
    phone,
    in_roster: phone === "01033334444",
    member: phone === "01022223333" ? { branch: "선릉역점", status: "expired" } : null,
    app: false,
  })),
);
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/services/kwsaRosterService", () => ({ useKwsaCheck: () => ({ isPending: false, mutateAsync: checkM }) }));

import KwsaRosterBulk from "./KwsaRosterBulk";

const PASTE = [
  "안녕하세요 대표님 :) 금일 신청자 명단 공유드립니다!",
  "홍길동 010-1111-2222 서초구 남성 19세 이상",
  "성춘향 010-2222-3333 송파구 여성 19세 이상",
  "이몽룡 010-3333-4444 강남구 남성 19세 이상",
  "변학도 010-4444-5555 강남구 19세 이상",
  "[12월 23일 운동 시작]",
].join("\n");

const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement;
const setup = (onAddMany = vi.fn(), onDone = vi.fn()) => {
  render(<KwsaRosterBulk today="2026-12-09" starts="2026-12-07" ends="2026-12-31" left={11} busy={false} onAddMany={onAddMany} onDone={onDone} />);
  fireEvent.change(screen.getByLabelText("진흥회 명단 붙여 넣기"), { target: { value: PASTE } });
  return { onAddMany, onDone };
};

describe("KwsaRosterBulk", () => {
  beforeEach(() => {
    checkM.mockClear();
  });

  it("붙여 넣으면 사람마다 신규 · 기존 회원 · 이미 명단을 보여 주고, 신규만 골라 둔다", async () => {
    setup();
    await waitFor(() => expect(checkM).toHaveBeenCalledWith(["01011112222", "01022223333", "01033334444", "01044445555"]));
    await waitFor(() => expect(within(row("홍길동")).getByText("신규")).toBeInTheDocument());
    expect(screen.getAllByRole("listitem")).toHaveLength(4); // 인사말 · 안내 줄은 빠진다
    expect(within(row("성춘향")).getByText("기존 회원 · 선릉역점 만료")).toBeInTheDocument();
    expect(within(row("이몽룡")).getByText("이미 명단에 있어요")).toBeInTheDocument();
    expect(screen.getByLabelText("홍길동 넣기")).toBeChecked();
    expect(screen.getByLabelText("성춘향 넣기")).not.toBeChecked(); // 기존 회원은 처음에 빼 둔다
    expect(screen.getByLabelText("이몽룡 넣기")).toBeDisabled();
    // 변학도는 성별이 없어 넣기 단추가 잠긴다
    expect(screen.getByText("성별을 골라 주세요 (1명)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /2명 명단에 넣기/ })).toBeDisabled();
  });

  it("성별을 고르면 신규만 한꺼번에 넣는다 — 메모 · 시작일 · 자동 보내기", async () => {
    const onAddMany = vi.fn(async () => ({
      ok: true,
      results: [
        { phone: "01011112222", name: "홍길동", ok: true, message: "넣었어요" },
        { phone: "01044445555", name: "변학도", ok: true, message: "넣었어요" },
      ],
    }));
    const { onDone } = setup(onAddMany);
    await waitFor(() => expect(within(row("홍길동")).getByText("신규")).toBeInTheDocument());
    fireEvent.click(within(row("변학도")).getByRole("radio", { name: "남" }));
    fireEvent.click(screen.getByRole("button", { name: /2명 명단에 넣기/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onAddMany).toHaveBeenCalledWith({
      action: "add_many",
      start_date: "2026-12-23",
      auto_send: true,
      items: [
        { name: "홍길동", phone: "01011112222", gender: "남성", birth_date: undefined, note: "진흥회 12/9 명단 · 서초구 19세 이상" },
        { name: "변학도", phone: "01044445555", gender: "남성", birth_date: undefined, note: "진흥회 12/9 명단 · 강남구 19세 이상" },
      ],
    });
  });

  it("못 넣은 사람이 있으면 사람마다 결과를 보여 주고 닫기", async () => {
    const onAddMany = vi.fn(async () => ({
      ok: true,
      results: [{ phone: "01011112222", name: "홍길동", ok: false, code: "FULL", message: "20명이 다 찼어요" }],
    }));
    const { onDone } = setup(onAddMany);
    await waitFor(() => expect(within(row("홍길동")).getByText("신규")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText("변학도 넣기")); // 변학도는 빼고 홍길동만
    fireEvent.click(screen.getByRole("button", { name: /1명 명단에 넣기/ }));
    await waitFor(() => expect(within(row("홍길동")).getByText("20명이 다 찼어요")).toBeInTheDocument());
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(onDone).toHaveBeenCalled();
  });
});

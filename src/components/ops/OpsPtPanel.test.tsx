import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// 화면 조각만 그린다 — 서버는 쓰지 않는다
const mutate = vi.fn();
vi.mock("@/services/opsService", () => ({ OPS_KEY: ["ops"], useOpsPtEventSet: () => ({ mutate, isPending: false }) }));
// 브로제이 로그(2026-12-11)가 서버 묶음을 들여온다 — 여기서는 부르지 않는다
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import { PtCheckItem } from "./OpsPtPanel";
import type { OpsPtEvent } from "@/lib/opsPt";

// 지어낸 차감(실제 회원 아님) — 2026-12-03 대표님 「또다시 이런일 발생하지않도록 하자」: 빼기는 까닭을 적어야 한다
const e: OpsPtEvent = {
  id: "e1", member_user_id: "m1", member_name: "가온", ticket_name: "퍼스널 트레이닝 20회권", before: 14, after: 13, used: 1,
  kind: "used", status: "check", coach_staff_id: "c1", work_date: "2026-11-11", detected_at: "2026-11-11T20:45:00+09:00",
  note: "브로제이 남은 횟수가 늘었어요",
};

beforeEach(() => mutate.mockClear());

describe("확인할 차감 — 빼기는 까닭부터", () => {
  it("빼기를 누르면 바로 빼지 않고 로그기록 안내 · 까닭 칸을 연다 · 까닭이 2자 미만이면 저장 못 함", () => {
    render(<PtCheckItem e={e} />);
    fireEvent.click(screen.getByRole("button", { name: "빼기" }));
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText(/로그기록에서 차감한 날짜와 시각을 확인/)).toBeTruthy();
    const save = screen.getAllByRole("button", { name: "빼기" }).at(-1) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("빼는 까닭"), { target: { value: "x" } });
    expect(save.disabled).toBe(true);
  });

  it("까닭을 고르면 서버에 status excluded + reason 으로 보낸다 · 수업으로 넣기는 그대로 한 번에", () => {
    render(<PtCheckItem e={e} />);
    fireEvent.click(screen.getByRole("button", { name: "빼기" }));
    fireEvent.click(screen.getByRole("button", { name: "브로제이에서 되돌린 차감" }));
    fireEvent.click(screen.getAllByRole("button", { name: "빼기" }).at(-1) as HTMLButtonElement);
    expect(mutate).toHaveBeenCalledWith({ id: "e1", status: "excluded", reason: "브로제이에서 되돌린 차감" }, expect.anything());

    mutate.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "돌아가기" }));
    fireEvent.click(screen.getByRole("button", { name: "수업 1회로" }));
    expect(mutate).toHaveBeenCalledWith({ id: "e1", status: "confirmed" }, expect.anything());
  });

  it("단체 PT 줄은 제목이 「단체 PT 수업 확인」", () => {
    render(<PtCheckItem e={{ ...e, member_user_id: null, member_name: "단체피티", ticket_name: "단체 PT 4인 10회 (수업당)", kind: "manual" }} />);
    expect(screen.getByText(/단체 PT 수업 확인/)).toBeTruthy();
  });
});

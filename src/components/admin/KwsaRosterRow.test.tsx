import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { KwsaPhoto, KwsaRow } from "../../../supabase/functions/_shared/kwsaLink.ts";

// 진흥회 명단 — 코치 확인 사진 (12/10) · 지어낸 이름 · 번호만 쓴다
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/services/kwsaRosterService", () => ({ KWSA_ROSTER_KEY: ["kwsa-roster"] }));
vi.mock("@/components/leader/LeaderPhotoSheet", () => ({
  default: ({ open, target }: { open: boolean; target: { name: string } }) => (open ? <div>사진 창 · {target.name}</div> : null),
}));

import KwsaRosterRow from "./KwsaRosterRow";

const photo = (p: Partial<KwsaPhoto> = {}): KwsaPhoto => ({ member: "u1", path: null, by: null, at: null, asked_at: null, ...p });
const row = (p: Partial<KwsaRow> = {}): KwsaRow => ({
  phone: "01000000000", name: "홍길동", start_date: "2026-12-23", note: null, created_at: "2026-12-08T01:00:00Z",
  auto_send: true, link_status: "sent", link_sched_at: null, link_sent_at: "2026-12-09T01:00:00Z", link_error: null, link_send_count: 1,
  gender: "남성", birth_date: null, reg: null, broj: "ok", membership_end: "2027-03-31", covered: true, joined: true, face: true, door: "none",
  photo: photo(), mou: [], ...p,
});
const setup = (r: KwsaRow, photoUrl: string | null = null, onAction = vi.fn()) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ul><KwsaRosterRow row={r} busy={false} onAction={onAction} photoUrl={photoUrl} /></ul>
    </QueryClientProvider>,
  );
  return onAction;
};

describe("KwsaRosterRow · 코치 확인 사진", () => {
  it("사진이 있으면 동그라미에 보이고, 누르면 크게", () => {
    setup(row({ photo: photo({ path: "u1/face.jpg", by: "self", at: "2026-12-10T08:00:00Z" }) }), "https://example.test/u1.jpg");
    expect(screen.getByText("사진 ✓")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("홍길동님 사진 크게 보기"));
    expect(screen.getByRole("dialog", { name: "홍길동님 사진" })).toBeTruthy();
    expect(screen.getByAltText("홍길동님 코치 확인 사진").getAttribute("src")).toBe("https://example.test/u1.jpg");
  });

  it("사진이 없으면 「사진 없음」 · 얼굴 출석만 한 분은 왜 없는지 말해 줘요", () => {
    setup(row());
    expect(screen.getByText("사진 없음")).toBeTruthy();
    fireEvent.click(screen.getByText("홍길동"));
    expect(screen.getByText(/얼굴 출석은 사진을 남기지 않아요/)).toBeTruthy();
  });

  it("펼치면 여기서 찍기 · 사진 부탁 보내기", () => {
    const onAction = setup(row());
    fireEvent.click(screen.getByText("홍길동"));
    fireEvent.click(screen.getByText("사진 부탁 보내기"));
    expect(onAction).toHaveBeenCalledWith({ action: "photo_ask", phone: "01000000000" });
    fireEvent.click(screen.getByText("여기서 찍기"));
    expect(screen.getByText("사진 창 · 홍길동")).toBeTruthy();
  });

  it("가입 전이면 부탁 단추가 없어요", () => {
    setup(row({ joined: false }));
    fireEvent.click(screen.getByText("홍길동"));
    expect(screen.queryByText("사진 부탁 보내기")).toBeNull();
    expect(screen.getByText(/앱에 가입하면 사진 부탁 알림도/)).toBeTruthy();
  });

  it("부탁한 지 20시간 안이면 다시 못 보내요", () => {
    setup(row({ photo: photo({ asked_at: new Date(Date.now() - 3600_000).toISOString() }) }));
    fireEvent.click(screen.getByText("홍길동"));
    expect(screen.queryByText(/부탁 보내기/)).toBeNull();
    expect(screen.getByText(/20시간 뒤 다시/)).toBeTruthy();
  });

  it("옛 서버 답(사진 칸 없음)이어도 깨지지 않아요", () => {
    const r = row();
    delete (r as Partial<KwsaRow>).photo;
    setup(r);
    expect(screen.getByText("사진 없음")).toBeTruthy();
  });
});

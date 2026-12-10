import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// 얼굴 등록 창 — 회원 확인 사진 한 칸 동의 (2026-12-10 대표님 「사진저장 해서 브로제이에 올려야되」 → 「한 칸 · 선택」)
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/useModalDismiss", () => ({ useModalDismiss: () => undefined }));
vi.mock("@/lib/faceApiLoader", () => ({ loadFaceApi: vi.fn() }));
vi.mock("@/services/faceEnrollService", () => ({ FACE_KEY: ["face"], enrollFace: vi.fn() }));
vi.mock("@/services/brojPhotoService", () => ({ BROJ_KEY: ["broj"], submitBrojPhoto: vi.fn() }));
vi.mock("@/services/leaderHomeService", () => ({ LEADER_KEY: ["leader"], saveMyCoachPhoto: vi.fn() }));

import FaceEnrollSheet from "./FaceEnrollSheet";

const setup = (p: Partial<Parameters<typeof FaceEnrollSheet>[0]> = {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FaceEnrollSheet branchName="선릉역점" onClose={() => undefined} {...p} />
    </QueryClientProvider>,
  );

describe("FaceEnrollSheet · 회원 확인 사진", () => {
  it("출입문 + 코치 둘 다 쓰는 회원은 칸 하나(추천 · 선택) · 처음엔 안 골라져 있어요", () => {
    setup({ broj: true, coachPhoto: true });
    expect(screen.getByText("회원 확인 사진")).toBeTruthy();
    expect(screen.getByText("추천")).toBeTruthy();
    const box = screen.getByLabelText("회원 확인 사진으로 저장해요 (출입문 · 지도진 확인)") as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(screen.queryByText("출입문(브로제이)에도 같은 사진을 등록해요")).toBeNull();
    expect(screen.queryByText("우리 지점 코치님 화면에도 이 사진을 둬요")).toBeNull();
  });

  it("「회원 확인 사진 남기기」로 열면 미리 골라 두고 제목도 그쪽으로", () => {
    setup({ broj: true, coachPhoto: true, photoFocus: true });
    expect(screen.getByText("회원 확인 사진 남기기")).toBeTruthy();
    expect((screen.getByLabelText("회원 확인 사진으로 저장해요 (출입문 · 지도진 확인)") as HTMLInputElement).checked).toBe(true);
  });

  it("한쪽만 쓰는 회원은 예전처럼 따로", () => {
    setup({ broj: true });
    expect(screen.getByText("출입문(브로제이)에도 같은 사진을 등록해요")).toBeTruthy();
    expect(screen.queryByText("회원 확인 사진")).toBeNull();
  });
});

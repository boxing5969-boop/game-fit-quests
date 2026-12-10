/**
 * 🚪 출입문(브로제이) 얼굴 사진 — 서버 부르기 · 훅 (2026-12-07 · 문서 80). 글 · 규칙은 lib/brojPhoto.
 *   · 내 상태: my_broj_photo_status() · 보내기: broj_photo_submit(사진 base64, 동의 판) · 취소: broj_photo_cancel()
 *   · 데스크 사진: broj_photo_submit_for(회원, 사진, 판) — 지점 지도진 · 본사만 (2026-12-10)
 *   · 사진 자체는 회원도 다시 못 읽는다(표 권한 없음) — 클로드가 열쇠 RPC 로만 꺼낸다.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { BROJ_PHOTO_CONSENT_VERSION, brojSubmitError, type BrojPhotoStatus } from "@/lib/brojPhoto";

export const BROJ_KEY = ["153broj"] as const;

// 생성 타입에 아직 없는 함수라 any 로 부른다 (다른 서비스와 같게)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function normalize(d: Record<string, unknown> | null | undefined): BrojPhotoStatus {
  return {
    eligible: d?.eligible === true,
    sent_at: typeof d?.sent_at === "string" ? d.sent_at : null,
    pending: d?.pending === true,
    uploaded_at: typeof d?.uploaded_at === "string" ? d.uploaded_at : null,
    withdraw_requested: d?.withdraw_requested === true,
  };
}

export function useBrojPhotoStatus(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...BROJ_KEY, "status", user?.id ?? "anon"],
    enabled: enabled && !!user,
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<BrojPhotoStatus | null> => {
      const { data, error } = await db.rpc("my_broj_photo_status");
      if (error) return null; // 함수가 아직 없거나 막히면 출입문 칸을 안 보인다
      return data ? normalize(data as Record<string, unknown>) : null;
    },
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = typeof r.result === "string" ? r.result : "";
      const i = s.indexOf(",");
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    r.onerror = () => reject(new Error("사진을 읽지 못했어요."));
    r.readAsDataURL(blob);
  });
}

/** version — 출입문만 동의(broj-photo-2026-12-07) · 회원 확인 사진 한 칸 동의(member-photo-2026-12-10 · lib/leaderHome MEMBER_PHOTO_VERSION) */
export async function submitBrojPhoto(photo: Blob, version: string = BROJ_PHOTO_CONSENT_VERSION): Promise<void> {
  const b64 = await blobToBase64(photo);
  const { error } = await db.rpc("broj_photo_submit", { p_photo_b64: b64, p_consent_version: version });
  if (error) throw new Error(brojSubmitError(error.message));
}

/**
 * 데스크 폰 「여기서 찍기」 사진을 출입문 대기열에도 (2026-12-10 · broj_photo_submit_for · 판 coach-photo-v2)
 *   출입문 자격이 없는 회원(선릉 밖 · 미성년)이면 조용히 건너뛴다(skipped). 그 밖의 실패는 글로 돌려준다.
 */
export async function submitBrojPhotoFor(member: string, photo: Blob, version: string): Promise<"sent" | "skipped"> {
  const b64 = await blobToBase64(photo);
  const { error } = await db.rpc("broj_photo_submit_for", { p_member: member, p_photo_b64: b64, p_consent_version: version });
  if (!error) return "sent";
  const m = String(error.message ?? "");
  if (m.includes("NOT_ELIGIBLE") || m.includes("NOT_MEMBER")) return "skipped";
  if (m.includes("NO_ACCESS")) throw new Error("그 지점 지도진만 출입문 사진을 보낼 수 있어요.");
  throw new Error(brojSubmitError(m));
}

export async function cancelBrojPhoto(): Promise<"none" | "deleted" | "withdraw_requested"> {
  const { data, error } = await db.rpc("broj_photo_cancel");
  if (error) throw new Error("처리하지 못했어요. 잠시 뒤에 다시 해 주세요.");
  const st = (data as { state?: unknown } | null)?.state;
  return st === "deleted" || st === "withdraw_requested" ? st : "none";
}

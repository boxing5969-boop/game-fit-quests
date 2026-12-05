/**
 * 📷 오류 신고 사진 (2026-12-05 대표님 「사진으로 업로드해서 제보할수있게하자」 — 봄 회원님 신고 「이미지 첨부가 안 됩니다」)
 *
 *   · 보관함 feedback-shots(비공개 · 5MB · jpg/png/webp) — '<내 id>/fb_<시각>_<번호>.jpg'
 *     올리기 = 내 폴더만 · 보기 = 내 폴더 + 전체관리자 · 관리자 (DB 20261205111442_app_feedback_images.sql)
 *   · app_feedback.image_paths — 최대 3장. DB 트리거가 본인 폴더 · 3장 · 겹침을 다시 검사한다(아래 FEEDBACK_SHOT_PATH_RE 와 같은 규칙).
 *   · 사진은 긴 변 1600px JPEG 로 줄여 올린다(화면 캡처 글씨가 읽히는 크기).
 *   · 보기: app_feedback 을 바로 읽는다(기존 SELECT 정책 = 본인 · 운영진) → 1시간짜리 주소.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/imageCompression";

export const FEEDBACK_SHOTS_BUCKET = "feedback-shots";
export const FEEDBACK_SHOTS_MAX = 3;
export const FEEDBACK_SHOTS_KEY = ["app-feedback-shots"] as const;
const MAX_BYTES = 5 * 1024 * 1024;

/** DB 트리거 app_feedback_images_guard 와 같은 경로 규칙 */
export const FEEDBACK_SHOT_PATH_RE = /^[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$/;

export const feedbackShotPath = (userId: string, index: number, now = Date.now()) => `${userId}/fb_${now}_${index + 1}.jpg`;

/** 고른 파일을 붙일 수 있는 만큼만 — 사진이 아닌 파일은 뺀다 */
export function pickFeedbackShots(current: File[], added: File[]): { files: File[]; skipped: number; notImage: number } {
  const images = added.filter((f) => f.type.startsWith("image/"));
  const room = Math.max(0, FEEDBACK_SHOTS_MAX - current.length);
  return {
    files: [...current, ...images.slice(0, room)],
    skipped: Math.max(0, images.length - room),
    notImage: added.length - images.length,
  };
}

/** 사진을 줄여서 내 폴더에 올리고 경로를 돌려준다 — 하나라도 못 올리면 멈춘다 */
export async function uploadFeedbackShots(userId: string, files: File[]): Promise<string[]> {
  const now = Date.now();
  const paths: string[] = [];
  for (const [i, file] of files.slice(0, FEEDBACK_SHOTS_MAX).entries()) {
    let blob: Blob = file;
    try {
      blob = await compressImage(file, 1600, 0.8);
    } catch {
      /* 줄이기에 실패하면 원본(5MB 까지) */
    }
    if (blob.size > MAX_BYTES) throw new Error("사진이 너무 커요 · 화면 캡처로 다시 붙여 주세요");
    const path = feedbackShotPath(userId, i, now);
    const contentType = blob === file && file.type ? file.type : "image/jpeg";
    const { error } = await supabase.storage.from(FEEDBACK_SHOTS_BUCKET).upload(path, blob, { contentType, upsert: false });
    if (error) throw new Error("사진을 올리지 못했어요 · 잠시 뒤 다시 보내 주세요");
    paths.push(path);
  }
  return paths;
}

export interface FeedbackShot {
  path: string;
  url: string;
}

/** 신고 id → 사진(1시간짜리 주소). 본인 · 운영진만 줄이 보인다(RLS) — 최근 100개 */
export function useFeedbackShots(enabled: boolean) {
  return useQuery({
    queryKey: FEEDBACK_SHOTS_KEY,
    enabled,
    staleTime: 30 * 60_000,
    gcTime: 50 * 60_000,
    retry: false,
    queryFn: async (): Promise<Map<string, FeedbackShot[]>> => {
      // app_feedback 은 생성 타입(types.ts)에 아직 없어 캐스팅으로 읽는다
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("app_feedback")
        .select("id, image_paths")
        .not("image_paths", "is", null)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      const rows = ((data ?? []) as { id: string; image_paths: string[] | null }[]).filter((r) => Array.isArray(r.image_paths) && r.image_paths.length > 0);
      const paths = rows.flatMap((r) => r.image_paths as string[]);
      const out = new Map<string, FeedbackShot[]>();
      if (paths.length === 0) return out;
      const { data: signed } = await supabase.storage.from(FEEDBACK_SHOTS_BUCKET).createSignedUrls(paths, 3600);
      const urlOf = new Map<string, string>();
      for (const s of signed ?? []) if (s.path && s.signedUrl) urlOf.set(s.path, s.signedUrl);
      for (const r of rows) {
        const shots = (r.image_paths as string[]).flatMap((p) => (urlOf.has(p) ? [{ path: p, url: urlOf.get(p)! }] : []));
        if (shots.length) out.set(r.id, shots);
      }
      return out;
    },
  });
}

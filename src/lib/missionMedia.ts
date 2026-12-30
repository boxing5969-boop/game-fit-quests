/**
 * 미션 영상 · 표지 올리기 — 미션 관리(MissionManager)와 훈련 화면(MissionsPage) 편집 창이 같이 쓴다.
 *   표지는 가장 긴 변 960px JPEG 로 줄여 올린다 — 원본(1.9MB) 한 장을 회원 휴대폰마다 받고 있었다 (2026-12-30 · 문서 96 7단계)
 */
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/imageCompression";

const BUCKET = "mission-videos";

/** 올리고 나서 화면에 쓸 주소를 돌려준다 */
export async function uploadMissionMedia(file: File, type: "video" | "poster"): Promise<string> {
  const body: Blob = type === "poster"
    ? await compressImage(file, 960, 0.8).catch(() => { throw new Error("그림을 열지 못했어요. JPG · PNG 로 올려 주세요."); })
    : file;
  const ext = type === "poster" ? "jpg" : file.name.split(".").pop() || "mp4";
  const path = `${type}s/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, {
    contentType: body.type || undefined,
    cacheControl: "31536000", // 올릴 때마다 새 주소라 휴대폰에 오래 보관해도 된다
  });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn(async () => ({ error: null as { message: string } | null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ upload, getPublicUrl: (p: string) => ({ data: { publicUrl: `https://x/${p}` } }) }) } },
}));
const compressImage = vi.fn(async () => new Blob(["small"], { type: "image/jpeg" }));
vi.mock("@/lib/imageCompression", () => ({ compressImage: (...a: unknown[]) => (compressImage as (...x: unknown[]) => Promise<Blob>)(...a) }));

import { uploadMissionMedia } from "./missionMedia";

describe("미션 영상 · 표지 올리기", () => {
  beforeEach(() => { upload.mockClear(); compressImage.mockClear(); });

  it("표지는 960px 로 줄여 jpg 로 올린다", async () => {
    const f = new File(["큰 그림"], "표지.png", { type: "image/png" });
    const url = await uploadMissionMedia(f, "poster");
    expect(compressImage).toHaveBeenCalledWith(f, 960, 0.8);
    const [path, body, opt] = upload.mock.calls[0] as unknown as [string, Blob, { contentType: string; cacheControl: string }];
    expect(path).toMatch(/^posters\/\d+_[a-z0-9]+\.jpg$/);
    expect(body).not.toBe(f);
    expect(opt).toEqual({ contentType: "image/jpeg", cacheControl: "31536000" });
    expect(url).toBe(`https://x/${path}`);
  });

  it("영상은 원본 그대로", async () => {
    const f = new File(["영상"], "스텝.mov", { type: "video/quicktime" });
    await uploadMissionMedia(f, "video");
    expect(compressImage).not.toHaveBeenCalled();
    const [path, body, opt] = upload.mock.calls[0] as unknown as [string, Blob, { contentType: string }];
    expect(path).toMatch(/^videos\/.+\.mov$/);
    expect(body).toBe(f);
    expect(opt.contentType).toBe("video/quicktime");
  });

  it("그림을 못 열면 쉬운 말로 · 서버 오류는 그대로 알린다", async () => {
    compressImage.mockRejectedValueOnce(new Error("Failed to load image"));
    await expect(uploadMissionMedia(new File(["x"], "a.heic"), "poster")).rejects.toThrow("그림을 열지 못했어요");
    upload.mockResolvedValueOnce({ error: { message: "권한 없음" } });
    await expect(uploadMissionMedia(new File(["x"], "a.png"), "poster")).rejects.toMatchObject({ message: "권한 없음" });
  });
});

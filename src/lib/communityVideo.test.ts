import { describe, expect, it } from "vitest";
import {
  DOWNLOAD_HINT,
  PUBLIC_REASON,
  PUBLIC_WARN,
  RIGHT_LABEL,
  SHARE_HINT,
  VIDEO_DOWNLOAD_FROM,
  VIDEO_RIGHTS,
  durationText,
  publicShareText,
  publicWatchLink,
  shareText,
  videoDownloadOpen,
  videoFileName,
} from "./communityVideo";

describe("커뮤니티 영상 — 권한 글 · 파일 이름 (2026-12-02)", () => {
  it("세 가지 권한 이름과 설명", () => {
    expect(VIDEO_RIGHTS.map((r) => RIGHT_LABEL[r])).toEqual(["누구나", "짝꿍만", "나만"]);
    for (const r of VIDEO_RIGHTS) {
      expect(DOWNLOAD_HINT[r].length).toBeGreaterThan(5);
      expect(SHARE_HINT[r].length).toBeGreaterThan(5);
    }
    expect(SHARE_HINT.anyone).toContain("우리 지점 회원만");
  });

  it("다운로드 버튼은 12/9 부터 회원에게 · 전체관리자는 그 전에도", () => {
    const before = Date.parse(VIDEO_DOWNLOAD_FROM) - 1000;
    const after = Date.parse(VIDEO_DOWNLOAD_FROM) + 1000;
    expect(videoDownloadOpen(false, before)).toBe(false);
    expect(videoDownloadOpen(true, before)).toBe(true);
    expect(videoDownloadOpen(false, after)).toBe(true);
  });

  it("파일 이름에는 사람 이름 없이 종류 · 한국 날짜", () => {
    expect(videoFileName({ kind: "mitt", recordedAt: "2026-12-02T15:30:00Z" })).toBe("153복싱짐-미트-2026-12-03.mp4");
    expect(videoFileName({ kind: "sparring", recordedAt: "2026-12-02T03:00:00Z" })).toBe("153복싱짐-스파링-2026-12-02.mp4");
    expect(videoFileName({ kind: "other", recordedAt: "2026-12-02T03:00:00Z" })).toBe("153복싱짐-훈련-2026-12-02.mp4");
  });

  it("공유 글 · 길이 글", () => {
    expect(shareText("이용희 · 미트", "mitt")).toBe("이용희 · 미트 영상 · 마이복서153 커뮤니티");
    expect(shareText("이용희 vs 함은미", "sparring")).toBe("이용희 vs 함은미 · 스파링 영상 · 마이복서153 커뮤니티");
    expect(shareText(null, "sparring")).toBe("스파링 영상 · 마이복서153 커뮤니티");
    expect(durationText(65)).toBe("1:05");
    expect(durationText(0)).toBe("");
    expect(durationText(null)).toBe("");
  });
});

describe("앱 밖 공개 링크 — 주소 · 글 (2026-12-03)", () => {
  it("주소는 /watch/<token>", () => {
    expect(publicWatchLink("AbC123_-xyz")).toBe("https://myboxer153.com/watch/AbC123_-xyz");
    expect(publicWatchLink("t0k3n00000", "http://localhost:8080")).toBe("http://localhost:8080/watch/t0k3n00000");
  });

  it("열 수 없는 까닭은 서버 reason 마다 한 줄 · 경고는 세 줄", () => {
    for (const r of ["minor", "blocked", "expired", "not_storage", "hidden", "gone"]) expect(PUBLIC_REASON[r]).toBeTruthy();
    expect(PUBLIC_REASON.minor).toContain("18세");
    expect(PUBLIC_WARN).toHaveLength(3);
    expect(PUBLIC_WARN.join(" ")).toContain("회원이 아니어도");
  });

  it("공유 글에 사람 이름은 없다", () => {
    expect(publicShareText("mitt")).toBe("153복싱짐에서 찍은 제 미트 영상이에요");
    expect(publicShareText("sparring")).toContain("스파링");
    expect(publicShareText(null)).toContain("훈련");
  });
});

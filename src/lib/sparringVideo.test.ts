import { describe, expect, it } from "vitest";
import {
  MATCH_CODE_RE,
  SPARRING_CAMERA_ON,
  extOf,
  kindLabel,
  uploadPathOf,
  clockOf,
  filmBadge,
  filmBlockLine,
  matchLengthSec,
  seqLabel,
  thumbOf,
  youtubeIdOf,
  isMittMatch,
  uploadState,
} from "./sparringVideo";

describe("youtubeIdOf — DB sparvid_attach_video 와 같은 규칙", () => {
  it("여러 모양의 주소에서 11자 id", () => {
    expect(youtubeIdOf("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeIdOf("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3s")).toBe("dQw4w9WgXcQ");
    expect(youtubeIdOf("https://youtube.com/shorts/dQw4w9WgXcQ?feature=share")).toBe("dQw4w9WgXcQ");
    expect(youtubeIdOf("https://studio.youtube.com/video/dQw4w9WgXcQ/edit")).toBe("dQw4w9WgXcQ");
    expect(youtubeIdOf("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youtubeIdOf("  dQw4w9WgXcQ ")).toBe("dQw4w9WgXcQ");
  });
  it("못 읽으면 null", () => {
    expect(youtubeIdOf("")).toBeNull();
    expect(youtubeIdOf(null)).toBeNull();
    expect(youtubeIdOf("https://example.com/abc")).toBeNull();
    expect(youtubeIdOf("short")).toBeNull();
  });
});

describe("경기 번호 · 시각 · 길이", () => {
  it("경기 번호 모양 = 노트북 파일 이름", () => {
    expect(MATCH_CODE_RE.test("sunreung-261125-07")).toBe(true);
    expect(MATCH_CODE_RE.test("b1a2b3c-261125-123")).toBe(true);
    expect(MATCH_CODE_RE.test("선릉-261125-07")).toBe(false);
    expect(MATCH_CODE_RE.test("sunreung-2611-07")).toBe(false);
  });
  it("영상 시각", () => {
    expect(clockOf(83.5)).toBe("1:23");
    expect(clockOf(5)).toBe("0:05");
    expect(clockOf(3725)).toBe("1:02:05");
    expect(clockOf(null)).toBe("");
    expect(clockOf(-1)).toBe("");
  });
  it("경기 길이 = 라운드 × 시간 + 사이 쉬는 시간", () => {
    expect(matchLengthSec(3, 120, 60)).toBe(480);
    expect(matchLengthSec(1, 180, 60)).toBe(180);
    expect(matchLengthSec(0, 180, 60)).toBe(0);
  });
  it("번호 표시", () => {
    expect(seqLabel(7)).toBe("#07");
    expect(seqLabel(12)).toBe("#12");
    expect(seqLabel(null)).toBe("");
  });
});

describe("회원 직접 올리기", () => {
  it("저장 경로 = 내 id 폴더 + 서버가 받는 글자만", () => {
    const p = uploadPathOf("021879a2-782d-49d6-807b-ecd10fbb119a", "mp4", new Date("2026-11-26T00:10:05.123Z"), 0.5);
    expect(p).toMatch(/^021879a2-782d-49d6-807b-ecd10fbb119a\/[A-Za-z0-9_.-]+$/);
    expect(p.endsWith(".mp4")).toBe(true);
    expect(uploadPathOf("u", "../x", new Date(0), 0.1).endsWith(".mp4")).toBe(true);
  });
  it("확장자", () => {
    expect(extOf("video/quicktime")).toBe("mov");
    expect(extOf("", "a.MOV")).toBe("mov");
    expect(extOf("video/webm")).toBe("webm");
    expect(extOf("video/mp4")).toBe("mp4");
  });
  it("종류 이름", () => {
    expect(kindLabel("mitt")).toBe("미트");
    expect(kindLabel("sparring")).toBe("스파링");
    expect(kindLabel(null)).toBe("훈련");
  });
  it("링 카메라 · 노트북이 준비돼 카메라 기능을 켰다 (2026-12-01)", () => {
    expect(SPARRING_CAMERA_ON).toBe(true);
  });
});

describe("촬영 표시", () => {
  it("까닭 한 줄", () => {
    expect(filmBlockLine({ a: null, b: "영상 동의 없음" }, "김", "이")).toBe("이 영상 동의 없음");
    expect(filmBlockLine({ a: "동의서 없음", b: "14세 미만" }, "김", "이")).toBe("김 동의서 없음 · 이 14세 미만");
    expect(filmBlockLine(null, "김", "이")).toBe("");
  });
  it("배지", () => {
    expect(filmBadge(null)).toEqual({ label: "🎥 촬영 가능", ok: true });
    expect(filmBadge("영상 동의 없음")).toEqual({ label: "영상 동의 없음", ok: false });
  });
  it("썸네일은 유튜브만", () => {
    expect(thumbOf("youtube", "dQw4w9WgXcQ")).toBe("https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg");
    expect(thumbOf("r2", "a/b.mp4")).toBeNull();
  });
});

describe("미트 기록 · 노트북 자동 올리기 (2026-12-01 ③)", () => {
  const now = Date.parse("2026-12-01T10:00:00Z");
  const base = { film_ok: true, status: "done", video_id: null, ended_at: "2026-12-01T09:55:00Z", ends_at_est: null };
  it("상대가 없으면 미트", () => {
    expect(isMittMatch({ b_id: null })).toBe(true);
    expect(isMittMatch({ b_id: "u2" })).toBe(false);
  });
  it("촬영 · 끝남 · 영상 없음일 때만 올리는 중 한 줄 · 40분 넘으면 노트북 확인", () => {
    expect(uploadState(base, now)).toEqual({ text: "노트북이 영상을 잘라서 올리는 중이에요 · 끝나고 5분쯤 걸려요", late: false });
    expect(uploadState({ ...base, ended_at: "2026-12-01T09:10:00Z" }, now)?.late).toBe(true);
    expect(uploadState({ ...base, video_id: "v1" }, now)).toBeNull();
    expect(uploadState({ ...base, film_ok: false }, now)).toBeNull();
    expect(uploadState({ ...base, status: "live" }, now)).toBeNull();
    expect(uploadState({ ...base, status: "cancelled" }, now)).toBeNull();
  });
});


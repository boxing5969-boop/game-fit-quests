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
  UPLOAD_WAIT_TEXT,
  MITT_AUDIO_POINTS,
  mittAudioPreview,
  SELF_DEFAULTS,
  SELF_LIVE_MAX_MIN,
  SELF_LIVE_ROUNDS,
  SELF_LIVE_ROUND_SEC,
  SELF_REQUEST_SEC,
  SELF_ROUNDS,
  SELF_ROUND_SECS,
  consentFixable,
  readyAtText,
  readyWindow,
  selfIsContinuous,
  myVideoTitle,
  secondsLeft,
  selfLivePhase,
  selfPairLabel,
  selfRoundsLine,
  YT_KEEP_POINTS,
  ytKeepOpen,
  ytLinkLine,
  ytResultText,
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
    expect(uploadState(base, now)).toEqual({ text: `노트북이 영상을 잘라서 올리는 중이에요 · ${UPLOAD_WAIT_TEXT}`, late: false });
    expect(UPLOAD_WAIT_TEXT).toContain("7분");
    expect(uploadState({ ...base, ended_at: "2026-12-01T09:10:00Z" }, now)?.late).toBe(true);
    expect(uploadState({ ...base, video_id: "v1" }, now)).toBeNull();
    expect(uploadState({ ...base, film_ok: false }, now)).toBeNull();
    expect(uploadState({ ...base, status: "live" }, now)).toBeNull();
    expect(uploadState({ ...base, status: "cancelled" }, now)).toBeNull();
  });
});

describe("회원 셀프 촬영 (2026-12-02)", () => {
  const start = "2026-12-02T11:00:00Z";
  const at = (sec: number) => Date.parse(start) + sec * 1000;
  const live = { started_at: start, rounds: 3, round_sec: 120, rest_sec: 60 };

  it("고르는 값은 서버 범위 안 · 가장 긴 촬영도 15분 안", () => {
    expect(Math.max(...SELF_ROUNDS)).toBeLessThanOrEqual(12);
    expect(Math.min(...SELF_ROUND_SECS)).toBeGreaterThanOrEqual(30);
    expect(matchLengthSec(Math.max(...SELF_ROUNDS), Math.max(...SELF_ROUND_SECS), 60)).toBeLessThanOrEqual(15 * 60);
    expect(SELF_DEFAULTS.sparring).toEqual({ rounds: 3, roundSec: 120, restSec: 60 });
    expect(SELF_REQUEST_SEC).toBe(180);
  });

  it("남은 초 — 올림 · 지났으면 0 · 모르는 시각은 0", () => {
    expect(secondsLeft("2026-12-02T11:03:00Z", at(0))).toBe(180);
    expect(secondsLeft("2026-12-02T11:03:00Z", at(179.2))).toBe(1);
    expect(secondsLeft("2026-12-02T11:03:00Z", at(200))).toBe(0);
    expect(secondsLeft(null, at(0))).toBe(0);
  });

  it("촬영 중 구간 — 라운드 · 쉬기 · 끝 · 넘긴 시간", () => {
    expect(selfLivePhase(live, at(0))).toMatchObject({ kind: "round", round: 1, remainingSec: 120 });
    expect(selfLivePhase(live, at(119))).toMatchObject({ kind: "round", round: 1, remainingSec: 1 });
    expect(selfLivePhase(live, at(120))).toMatchObject({ kind: "rest", round: 2, remainingSec: 60 });
    expect(selfLivePhase(live, at(185))).toMatchObject({ kind: "round", round: 2, remainingSec: 115 });
    expect(selfLivePhase(live, at(479))).toMatchObject({ kind: "round", round: 3, remainingSec: 1 });
    expect(selfLivePhase(live, at(480))).toMatchObject({ kind: "over", round: 3, remainingSec: 0, totalSec: 480, overSec: 0 });
    expect(selfLivePhase(live, at(540)).overSec).toBe(60);
    // 시작 전 시각(휴대폰 시계가 조금 느림)은 0초로 본다 · 쉬기 0초도 된다
    expect(selfLivePhase(live, at(-5))).toMatchObject({ kind: "round", round: 1, remainingSec: 120 });
    expect(selfLivePhase({ ...live, rest_sec: 0 }, at(130))).toMatchObject({ kind: "round", round: 2, remainingSec: 110 });
  });

  it("이름 한 줄 · 라운드 한 줄", () => {
    expect(selfPairLabel("이용희", "함은미")).toBe("이용희 vs 함은미");
    expect(selfPairLabel("이용희", null)).toBe("이용희 · 미트");
    expect(selfPairLabel(" ", "")).toBe("회원 · 미트");
    expect(selfRoundsLine(3, 120, 60)).toBe("3라운드 · 2분 · 쉬기 1분");
    expect(selfRoundsLine(2, 90, 30)).toBe("2라운드 · 1분 30초 · 쉬기 30초");
    expect(selfRoundsLine(1, 180, 60)).toBe("1라운드 · 3분");
  });

  it("지금 찍기 — 라운드 없이 6 × 300초 · 쉬기 0 = 최대 30분 · 옛 라운드 촬영은 그대로", () => {
    expect(SELF_LIVE_ROUNDS * SELF_LIVE_ROUND_SEC).toBe(30 * 60);
    expect(SELF_LIVE_ROUND_SEC).toBeLessThanOrEqual(300); // 서버 한 라운드 상한
    expect(SELF_LIVE_MAX_MIN).toBe(30);
    expect(selfIsContinuous({ rounds: SELF_LIVE_ROUNDS, round_sec: SELF_LIVE_ROUND_SEC, rest_sec: 0 })).toBe(true);
    expect(selfRoundsLine(SELF_LIVE_ROUNDS, SELF_LIVE_ROUND_SEC, 0)).toBe("끝을 누를 때까지 · 최대 30분");
    // 12-02 라운드 촬영(쉬기 있음) · 짧은 한 라운드는 라운드 글 그대로
    expect(selfIsContinuous({ rounds: 3, round_sec: 120, rest_sec: 60 })).toBe(false);
    expect(selfIsContinuous({ rounds: 1, round_sec: 300, rest_sec: 0 })).toBe(false);
    expect(selfRoundsLine(1, 300, 0)).toBe("1라운드 · 5분");
  });

  it("내 영상 제목 — 글 · 내가 올린 영상 · 노트북 스파링 · 노트북 미트", () => {
    expect(myVideoTitle({ caption: " 원투 연습 ", kind: "mitt" }, "이용희")).toBe("원투 연습");
    expect(myVideoTitle({ is_upload: true, kind: "mitt" }, "이용희")).toBe("미트 영상");
    expect(myVideoTitle({ kind: "sparring", opponent_name: "함은미" }, "이용희")).toBe("이용희 vs 함은미");
    expect(myVideoTitle({ kind: "sparring", opponent_name: "함은미" }, "")).toBe("vs 함은미");
    expect(myVideoTitle({ kind: "mitt", opponent_name: null }, "이용희")).toBe("이용희 · 미트");
    expect(myVideoTitle({ kind: "mitt", opponent_name: null }, null)).toBe("미트 영상");
  });

  it("동의서로 풀 수 있는 막힘", () => {
    expect(consentFixable("동의서 없음")).toBe(true);
    expect(consentFixable("영상 동의 없음")).toBe(true);
    expect(consentFixable("동의 철회")).toBe(true);
    expect(consentFixable("보호자 동의 없음")).toBe(true);
    expect(consentFixable("14세 미만")).toBe(false);
    expect(consentFixable(null)).toBe(false);
  });
});

describe("유튜브 자동 보관 (2026-12-02)", () => {
  it("국외 이전 알림 — 법이 묻는 여섯 가지 + 끄는 법", () => {
    const keys = YT_KEEP_POINTS.map((p) => p.k);
    expect(keys).toEqual(["무엇을", "어디로", "언제 · 어떻게", "왜 · 얼마나", "누가 보나", "안 하면", "끄려면"]);
    expect(YT_KEEP_POINTS.find((p) => p.k === "어디로")?.v).toContain("Google LLC");
    expect(YT_KEEP_POINTS.find((p) => p.k === "어디로")?.v).toContain("googlekrsupport@google.com");
    expect(YT_KEEP_POINTS.find((p) => p.k === "왜 · 얼마나")?.v).toContain("1년");
  });

  it("연결 상태 한 마디", () => {
    const now = Date.parse("2026-12-02T08:00:00Z");
    expect(ytLinkLine(null).tone).toBe("off");
    expect(ytLinkLine({ status: "off" }).text).toBe("연결 안 됨");
    expect(ytLinkLine({ status: "error" }, now)).toEqual({ text: "다시 연결해 주세요", tone: "warn" });
    expect(ytLinkLine({ status: "ok", channel_title: "153복싱" }, now)).toEqual({ text: "연결됨 · 153복싱", tone: "ok" });
    // 한도로 쉬는 중 — 태평양 자정 + 5분 = 서울 17:05
    expect(ytLinkLine({ status: "ok", paused_until: "2026-12-03T08:05:00Z" }, now)).toEqual({
      text: "오늘 올리기 한도 · 17:05부터 다시",
      tone: "warn",
    });
    expect(ytLinkLine({ status: "ok", paused_until: "2026-12-01T08:05:00Z" }, now).tone).toBe("ok");
  });

  it("회원이 고를 수 있는 날 — 방침 시행일(12/9 서울 0시)부터", () => {
    expect(ytKeepOpen(Date.parse("2026-12-08T14:59:59Z"))).toBe(false);
    expect(ytKeepOpen(Date.parse("2026-12-08T15:00:00Z"))).toBe(true);
  });

  it("구글에서 돌아온 결과", () => {
    expect(ytResultText(null)).toBeNull();
    expect(ytResultText("ok")).toEqual({ ok: true, text: "유튜브 채널이 연결됐어요" });
    expect(ytResultText("cancel")?.ok).toBe(false);
    expect(ytResultText("이상한값")?.text).toBe("연결하지 못했어요 · 다시 눌러 주세요");
  });
});

describe("미트 소리 (2026-12-02 · 회원 + 잡아 주는 코치님 동의)", () => {
  it("내 동의가 없으면 소리 없음", () => {
    expect(mittAudioPreview(false, null).on).toBe(false);
    expect(mittAudioPreview(undefined, { name: "박성현", audio_ok: true }).on).toBe(false);
  });
  it("잡아 주는 코치님이 동의 전이면 소리 없음 · 이름을 말해 준다", () => {
    const r = mittAudioPreview(true, { name: "박성현", audio_ok: false });
    expect(r.on).toBe(false);
    expect(r.text).toContain("박성현 코치님");
  });
  it("나만 동의(코치님 안 고름) · 둘 다 동의면 소리 담김", () => {
    expect(mittAudioPreview(true, null)).toEqual({ on: true, text: "🔊 미트 소리도 담겨요" });
    expect(mittAudioPreview(true, { name: "박성현", audio_ok: true }).on).toBe(true);
  });
  it("동의 알림 — 미트 · 스파링 모두 동의할 때만 · 유튜브 · 원본 7일 · 끄는 법 (12-03 sa2)", () => {
    const all = MITT_AUDIO_POINTS.map((p) => p.v).join(" ");
    expect(all).toContain("스파링");
    expect(all).toContain("모두 켰을 때만");
    expect(all).toContain("유튜브");
    expect(all).toContain("7일");
    expect(all).not.toContain("스파링 영상에는 소리를 넣지 않아요");
    expect(MITT_AUDIO_POINTS.some((p) => p.k === "끄려면")).toBe(true);
  });
});

// 언제 볼 수 있나 (2026-12-03 밤 대표님 「촬영끝누르면 언제 확인할수있는지 안내해줘」) — 12-02 실제: 4분 미트 3분 · 13분 미트 6분 반
describe("영상이 「내 영상」에 오는 때", () => {
  const min = (w: { from: number; to: number }) => [w.from / 60_000, w.to / 60_000];
  it("짧으면 2~4분 · 4분 미트 2~5분 · 13분 미트 5~8분 · 30분 12~15분", () => {
    expect(min(readyWindow(0, 120))).toEqual([2, 4]);
    expect(min(readyWindow(0, 240))).toEqual([2, 5]);
    expect(min(readyWindow(0, 780))).toEqual([5, 8]);
    expect(min(readyWindow(0, 1800))).toEqual([12, 15]);
  });
  it("「21:47~21:50쯤」 — 한국 시각", () => {
    // 2026-12-03 21:45 KST = 12:45Z
    expect(readyAtText(Date.parse("2026-12-03T12:45:00Z"), 240)).toBe("21:47~21:50쯤");
  });
});

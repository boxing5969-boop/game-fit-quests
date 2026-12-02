/**
 * 커뮤니티 영상 글 · 공유 · 저장 · 다운로드 권한 — 순수 함수 (2026-12-02 대표님 「공개하면 커뮤니티에서도 볼수있게 …
 * 인스타그램처럼 댓글도 달고 공유도하고 저장도 … 누구나 · 파트너만 · 본인만」 · DB 20261202220311_community_video_posts.sql)
 *
 *   · 권한은 영상에 나온 사람마다 「누구나 · 짝꿍만 · 나만」 — 서버(_sparvid_right_ok)가 가장 좁은 쪽으로 정한다.
 *     기본 = 다운로드 나만 · 공유 누구나(공유 = 앱 회원만 열리는 링크).
 *   · 다운로드 버튼은 처리방침 새 판 시행일(12/9 · YT_KEEP_FROM 과 같은 날)부터 회원에게 · 전체관리자는 그 전에도(확인용).
 *   · 「저장」 = 앱 안 저장함(북마크) · 「다운로드」 = 휴대폰에 파일.
 */
import { YT_KEEP_FROM } from "@/lib/sparringVideo";

export type VideoRight = "anyone" | "partners" | "self";
export const VIDEO_RIGHTS: readonly VideoRight[] = ["anyone", "partners", "self"];

export const RIGHT_LABEL: Record<VideoRight, string> = {
  anyone: "누구나",
  partners: "짝꿍만",
  self: "나만",
};

/** 고를 때 한 줄 — 다운로드 */
export const DOWNLOAD_HINT: Record<VideoRight, string> = {
  anyone: "이 영상을 볼 수 있는 회원 누구나 휴대폰에 저장할 수 있어요",
  partners: "운동 짝꿍(서로 응원한 동료)만 휴대폰에 저장할 수 있어요",
  self: "나만 휴대폰에 저장할 수 있어요",
};

/** 고를 때 한 줄 — 공유(앱 링크) */
export const SHARE_HINT: Record<VideoRight, string> = {
  anyone: "누구나 이 글 링크를 보낼 수 있어요 · 링크는 우리 지점 회원만 열려요",
  partners: "운동 짝꿍만 링크를 보낼 수 있어요",
  self: "나만 링크를 보낼 수 있어요",
};

/** 같이 나온 사람이 있으면 — 가장 좁은 쪽을 따른다 */
export const RIGHTS_RULE = "같이 나온 사람이 더 좁게 정하면 좁은 쪽을 따라요 · 만 18세 미만이 나온 영상은 다운로드가 없어요";

/** 다운로드 버튼을 회원에게 보이는 날 — 개인정보처리방침 새 판(12/9) 시행일과 같게 */
export const VIDEO_DOWNLOAD_FROM = YT_KEEP_FROM;
export const videoDownloadOpen = (isHq: boolean, now: number = Date.now()): boolean =>
  isHq || now >= Date.parse(VIDEO_DOWNLOAD_FROM);

const KIND_WORD: Record<string, string> = { mitt: "미트", sparring: "스파링" };

/** 휴대폰에 저장될 파일 이름 — 「153복싱짐-미트-2026-12-02.mp4」(사람 이름은 넣지 않는다) */
export function videoFileName(v: { kind?: string | null; recordedAt?: string | null }): string {
  const t = v.recordedAt ? new Date(v.recordedAt) : new Date();
  const kst = new Date(t.getTime() + 9 * 3_600_000);
  const day = Number.isFinite(kst.getTime()) ? kst.toISOString().slice(0, 10) : "영상";
  return `153복싱짐-${KIND_WORD[v.kind ?? ""] ?? "훈련"}-${day}.mp4`;
}

/** 공유 창 글 — 「○○ · 미트 영상 · 마이복서153 커뮤니티」 */
export function shareText(names: string | null | undefined, kind: string | null | undefined): string {
  const word = KIND_WORD[kind ?? ""] ?? "훈련";
  const n = (names ?? "").trim();
  const head = !n ? `${word} 영상` : n.includes(word) ? `${n} 영상` : `${n} · ${word} 영상`;
  return `${head} · 마이복서153 커뮤니티`;
}

/** 초 → 「1:05」 */
export function durationText(sec: number | null | undefined): string {
  if (!sec || sec <= 0) return "";
  const t = Math.round(sec); // 먼저 반올림 — 59.5초가 「0:60」으로 나오던 것 (2026-12-03 검수)
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// ── 앱 밖 공개 링크 (2026-12-03 대표님 「2단계 진행하자!」 · DB 20261203005422_video_public_links.sql) ──
//   대표님이 고른 것: 올린 회원만 연다(나온 다른 사람은 막기만) · 닉네임만 · 영상이 있는 동안(30일) · 체험 문의 단추

/** 앱 밖 링크 주소 — 정적 페이지 public/watch/index.html */
export const publicWatchLink = (token: string, origin = "https://myboxer153.com"): string => `${origin}/watch/${token}`;

/** 열 수 없을 때 한 줄 — 서버 _sparvid_public_state 의 reason */
export const PUBLIC_REASON: Record<string, string> = {
  minor: "만 18세 미만이 나온 영상은 앱 밖 링크를 열 수 없어요",
  blocked: "영상에 나온 분이 앱 밖 링크를 막아 두었어요",
  expired: "보관 기간(30일)이 끝난 영상이에요",
  not_storage: "앱에 올린 영상만 앱 밖 링크를 열 수 있어요",
  hidden: "가려진 영상은 앱 밖 링크를 열 수 없어요",
  gone: "지워진 영상이에요",
};

/** 열기 전에 꼭 보는 세 줄 */
export const PUBLIC_WARN: readonly string[] = [
  "링크를 받은 사람은 회원이 아니어도 볼 수 있어요",
  "링크는 다른 곳으로 퍼질 수 있어요 · 끄면 그 링크는 바로 닫혀요",
  "영상에 나온 다른 분도 언제든 막을 수 있어요 · 막으면 바로 닫혀요",
];

/** 공유 창 글 — 앱 밖 링크용(회원이 아닌 사람에게) */
export function publicShareText(kind: string | null | undefined): string {
  const word = KIND_WORD[kind ?? ""] ?? "훈련";
  return `153복싱짐에서 찍은 제 ${word} 영상이에요`;
}

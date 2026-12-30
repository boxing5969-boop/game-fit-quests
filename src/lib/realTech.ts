// 🥊 실전 기술 — 관장님이 선수 시절 시합 · 스파링에서 쓴 기술 영상 (2026-12-24 대표님 「복싱 기술 연습은 마이복서 153 실전 기술 메뉴 전체메뉴에 …
//   영상으로 배우기 실전기술 안에 넣어주고 최근 업로드하는 영상을 가장위로」 · 문서 98)
//   목록 정본은 data/realTech.ts(한 줄 넣으면 올린 날짜 순으로 맨 위) · 이 파일은 화면 없는 계산만 — 시험 realTech.test.ts
import type { LearnExtra } from "@/lib/learnExtras";

export interface RealTechRow {
  id: string;
  kind: "video" | "book";
  slug: string;
  title: string;
  opponent: string | null;
  badge: string;
  steps: string[] | null;
  practice_title: string | null;
  practice: string[] | null;
  video_url: string;
  poster_url: string | null;
  page_url: string | null;
  uploaded_at: string;
  /** 원본 스파링을 자르지 않은 긴 영상(가로 · 10분 넘음) — 앱에서만 튼다 · 36초씩 도는 TV 차례에는 넣지 않는다 */
  full?: boolean;
  /** 36초보다 긴 편이 TV 2번에서 차지하는 시간(밀리초) — 영상 길이보다 1~3초 길게 */
  tv_ms?: number;
  /** TV 에만 트는 편(앱 목록에 없다) */
  tv_only?: boolean;
}

/** 칸 이름 · 주소 — 전체 메뉴 · 공지 · TV QR 이 같이 쓴다 */
export const REAL_TECH_NAME = "실전 기술";
export const REAL_TECH_PATH = "/missions?learn=1&shelf=real";
/** 앱용 영상 비율(가로 ÷ 세로) — 릴스 판에서 위아래 빈 곳을 자른 1080×1230 */
export const REAL_TECH_ASPECT = 1080 / 1230;
/** 스파링 풀영상 비율 — 옛 캠코더 원본에서 위아래 검은 띠를 뺀 640×424 */
export const REAL_TECH_FULL_ASPECT = 640 / 424;

const newestFirst = (a: RealTechRow, b: RealTechRow) => b.uploaded_at.localeCompare(a.uploaded_at) || b.slug.localeCompare(a.slug);

/** 보일 영상 — 최근에 올린 것이 맨 앞 */
export const realTechVideos = (rows: readonly RealTechRow[]): RealTechRow[] =>
  rows.filter((r) => r.kind === "video" && !!r.video_url).sort(newestFirst);

/** 「복싱 실전 기술 모음집」 PDF — 가장 최근 판 하나 */
export const realTechBook = (rows: readonly RealTechRow[]): RealTechRow | null =>
  rows.filter((r) => r.kind === "book" && !!r.video_url).sort(newestFirst)[0] ?? null;

/** 영상으로 배우기 칸에 놓을 모양 — 레벨 1(모두에게 · 다음 리그로 접히지 않게) · 순서는 넣은 그대로(최근 먼저) */
export const realTechExtras = (rows: readonly RealTechRow[]): LearnExtra[] =>
  realTechVideos(rows).map((r) => ({
    id: r.id,
    kind: "real",
    title: r.title,
    poster: r.poster_url,
    level: 1,
    shelf: "real",
    topic: "skill",
    reel: false,
    sceneText: r.title,
    badge: r.opponent ? `vs ${r.opponent}` : r.badge,
    videoUrl: r.video_url,
    description: [r.practice_title, ...(r.practice ?? []).map((p, i) => `${i + 1}. ${p}`)].filter(Boolean).join("\n"),
    points: r.steps ?? [],
    page: r.page_url,
    aspect: r.full ? REAL_TECH_FULL_ASPECT : REAL_TECH_ASPECT,
  }));

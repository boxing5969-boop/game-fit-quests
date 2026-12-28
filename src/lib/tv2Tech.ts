// 📺 TV 2번 「실전 기술」 탭의 시계 — 공지 1분 → 마이복서153 1분 → 기술 분석 영상 두 편(36초씩) 을 되풀이 (2026-12-25 대표님 · 문서 98)
//   가장 긴 영상이 33초라 36초면 끝까지 나온다(시험 tv2Tech.test.ts). 시계 기준이라 TV 를 껐다 켜도 같은 차례.
import { NOTICE_MAX, NOTICE_TAB_MS } from "@/lib/gymNotices";
import { realTechVideos, type RealTechRow } from "@/lib/realTech";

export const TECH_VIDEO_MS = 36_000;
export const TECH_PER_TURN = 2;
export const TV2_CYCLE_MS = NOTICE_TAB_MS * 2 + TECH_VIDEO_MS * TECH_PER_TURN;

/** 영상 탭을 켠 지점 — 앱의 「실전 기술」 칸과 같은 목록을 튼다 */
const TECH_BRANCHES: readonly string[] = ["153복싱짐 선릉역점"];

/** 이 지점 TV 에 틀 영상(최근 것부터 · 10분 넘는 스파링 풀영상은 빼고) — 켜지 않은 지점은 빈 목록 */
export const tvTechVideosFor = (branch: string | null | undefined, rows: readonly RealTechRow[]): RealTechRow[] =>
  TECH_BRANCHES.includes((branch ?? "").trim()) ? realTechVideos(rows).filter((r) => !r.full) : [];

export type Tv2TechTurn =
  | { tab: "notice"; index: number; slot: number; perTab: number; startedAt: number; ms: number }
  | { tab: "value"; round: number; startedAt: number; ms: number }
  | { tab: "tech"; index: number; startedAt: number; ms: number };

export function tv2TechTurnAt(nowMs: number, notices: number, videos: number): Tv2TechTurn {
  const t = Math.max(0, nowMs);
  const round = Math.floor(t / TV2_CYCLE_MS);
  const base = round * TV2_CYCLE_MS;
  const at = t - base;
  if (at < NOTICE_TAB_MS && notices > 0) {
    const perTab = Math.min(notices, NOTICE_MAX);
    const ms = NOTICE_TAB_MS / perTab;
    const slot = Math.min(perTab - 1, Math.floor(at / ms));
    return { tab: "notice", index: (round * perTab + slot) % notices, slot, perTab, startedAt: base + slot * ms, ms };
  }
  const techAt = at - NOTICE_TAB_MS * 2;
  if (techAt >= 0 && videos > 0) {
    const slot = Math.min(TECH_PER_TURN - 1, Math.floor(techAt / TECH_VIDEO_MS));
    return {
      tab: "tech",
      index: (round * TECH_PER_TURN + slot) % videos,
      startedAt: base + NOTICE_TAB_MS * 2 + slot * TECH_VIDEO_MS,
      ms: TECH_VIDEO_MS,
    };
  }
  // 오늘 돌릴 공지가 없으면 그 1분도 마이복서153 이 이어서
  const from = notices > 0 ? NOTICE_TAB_MS : 0;
  return { tab: "value", round, startedAt: base + from, ms: NOTICE_TAB_MS * 2 - from };
}

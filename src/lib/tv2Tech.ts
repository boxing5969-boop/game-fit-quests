// 📺 TV 2번 「실전 기술」 탭의 시계 — 공지 1분 → 마이복서153 1분 → 기술 분석 영상 을 되풀이 (2026-12-25 대표님 · 문서 98)
//   영상 차례 = 짧은 편 두 편(36초씩) 또는 긴 편 하나(tv_ms — 스파링 시리즈 58초 · 1라운드 풀영상 3분 11초 · 2026-12-30 대표님).
//   긴 편은 짧은 편 사이에 하나씩 · 한 바퀴에 두 번 나온다. 시계 기준이라 TV 를 껐다 켜도 같은 차례.
import { NOTICE_MAX, NOTICE_TAB_MS } from "@/lib/gymNotices";
import { realTechVideos, type RealTechRow } from "@/lib/realTech";

export const TECH_VIDEO_MS = 36_000;
export const TECH_PER_TURN = 2;

/** 영상 탭을 켠 지점 — 앱의 「실전 기술」 칸과 같은 목록에 TV 에만 트는 편을 더한다 */
const TECH_BRANCHES: readonly string[] = ["153복싱짐 선릉역점"];

/** 이 지점 TV 에 틀 영상(최근 것부터 · 10분 넘는 원본 스파링은 빼고) — 켜지 않은 지점은 빈 목록 */
export const tvTechVideosFor = (branch: string | null | undefined, rows: readonly RealTechRow[]): RealTechRow[] =>
  TECH_BRANCHES.includes((branch ?? "").trim()) ? realTechVideos(rows).filter((r) => !r.full) : [];

/** 영상 차례 하나 = 이어서 트는 편들 */
export type TechBlock = readonly { index: number; ms: number }[];

/** 한 바퀴의 영상 차례 — 긴 편은 하나씩, 짧은 편은 두 편씩 묶어 번갈아 */
export function techPlan(videos: readonly RealTechRow[]): TechBlock[] {
  const all = videos.map((r, index) => ({ index, ms: r.tv_ms ?? TECH_VIDEO_MS, long: !!r.tv_ms }));
  const long = all.filter((v) => v.long).map((v): TechBlock => [v]);
  const short = all.filter((v) => !v.long);
  const pairs: TechBlock[] = [];
  for (let i = 0; i < short.length; i += TECH_PER_TURN) pairs.push(short.slice(i, i + TECH_PER_TURN));
  if (!long.length) return pairs;
  const half = Math.ceil(pairs.length / 2);
  const mix = (part: TechBlock[]) => {
    const out: TechBlock[] = [];
    for (let i = 0; i < Math.max(long.length, part.length); i += 1) {
      if (long[i]) out.push(long[i]);
      if (part[i]) out.push(part[i]);
    }
    return out;
  };
  return pairs.length < 2 ? mix(pairs) : [...mix(pairs.slice(0, half)), ...mix(pairs.slice(half))];
}

const blockMs = (b: TechBlock) => b.reduce((sum, v) => sum + v.ms, 0);
/** 영상 차례를 한 번씩 다 도는 시간 */
export const planMs = (plan: readonly TechBlock[]): number => plan.reduce((sum, b) => sum + NOTICE_TAB_MS * 2 + blockMs(b), 0);

export type Tv2TechTurn =
  | { tab: "notice"; index: number; slot: number; perTab: number; startedAt: number; ms: number }
  | { tab: "value"; round: number; startedAt: number; ms: number }
  | { tab: "tech"; index: number; startedAt: number; ms: number };

/** plan 은 비어 있지 않아야 한다(영상을 켠 지점만 부른다) */
export function tv2TechTurnAt(nowMs: number, notices: number, plan: readonly TechBlock[]): Tv2TechTurn {
  const t = Math.max(0, nowMs);
  const loopMs = planMs(plan);
  const loop = Math.floor(t / loopMs);
  let base = loop * loopMs;
  let k = 0;
  while (k < plan.length - 1 && t >= base + NOTICE_TAB_MS * 2 + blockMs(plan[k])) {
    base += NOTICE_TAB_MS * 2 + blockMs(plan[k]);
    k += 1;
  }
  const round = loop * plan.length + k;
  const at = t - base;
  if (at < NOTICE_TAB_MS && notices > 0) {
    const perTab = Math.min(notices, NOTICE_MAX);
    const ms = NOTICE_TAB_MS / perTab;
    const slot = Math.min(perTab - 1, Math.floor(at / ms));
    return { tab: "notice", index: (round * perTab + slot) % notices, slot, perTab, startedAt: base + slot * ms, ms };
  }
  if (at >= NOTICE_TAB_MS * 2) {
    let startedAt = base + NOTICE_TAB_MS * 2;
    const block = plan[k];
    let i = 0;
    while (i < block.length - 1 && t >= startedAt + block[i].ms) {
      startedAt += block[i].ms;
      i += 1;
    }
    return { tab: "tech", index: block[i].index, startedAt, ms: block[i].ms };
  }
  // 오늘 돌릴 공지가 없으면 그 1분도 마이복서153 이 이어서
  const from = notices > 0 ? NOTICE_TAB_MS : 0;
  return { tab: "value", round, startedAt: base + from, ms: NOTICE_TAB_MS * 2 - from };
}

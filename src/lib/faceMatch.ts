/**
 * 얼굴 출석 키오스크 — 누구인지 고르기 (2026-12-29 대표님 「고쳐서 성공률 100% 만들어」 · 문서 63)
 *   앱 등록이 「다른 회원 얼굴과 비슷해요」로 모두 막히던 것을 풀면서, 가려내는 일은 여기서 한다.
 *   예전: 가장 가까운 얼굴이 0.5 안이면 바로 그 사람(둘째와 거의 같아도) → 이제 둘째와의 차이까지 본다.
 *     sure  = 가깝고 둘째와 뚜렷이 다름 → 지금처럼 바로 카드 · 10초 뒤 자동 출석
 *     check = 애매함(몇 장면 평균을 내도) → 「맞으세요?」 카드, [출석]을 눌러야만 기록. 「제가 아니에요」면 다음 후보
 *     none  = 등록된 얼굴이 아님
 */
import { averageDescriptor, descriptorDistance } from "./faceEnroll";

/** 이보다 멀면 등록된 얼굴이 아니다 */
export const FACE_MATCH_MAX = 0.5;
/** 자동 출석까지 가도 되는 거리 · 둘째와의 차이 */
export const FACE_SURE_MAX = 0.42;
export const FACE_SURE_GAP = 0.08;
/** 애매하면 이만큼 장면을 모아 평균으로 다시 본다 */
export const FACE_VOTE_FRAMES = 5;
/** 모으는 동안 이보다 멀어지면 다른 사람이 선 것 */
export const FACE_SAME_STAND_MAX = 0.45;
/** 「제가 아니에요」 뒤에 이어서 물어볼 후보 수(첫 후보 포함) */
export const FACE_CHECK_MAX = 3;

export interface FaceEntry<P extends { user_id: string }> {
  p: P;
  f32: ArrayLike<number>;
}
export interface FaceNear<P> {
  p: P;
  d: number;
}
export interface FaceVerdict<P> {
  kind: "none" | "sure" | "check";
  /** 가까운 순 · 사람마다 하나(여러 장 등록은 가장 가까운 장) */
  near: FaceNear<P>[];
}

export function nearestPeople<P extends { user_id: string }>(d: ArrayLike<number>, list: readonly FaceEntry<P>[]): FaceNear<P>[] {
  const best = new Map<string, FaceNear<P>>();
  for (const { p, f32 } of list) {
    const x = descriptorDistance(d, f32);
    const cur = best.get(p.user_id);
    if (!cur || x < cur.d) best.set(p.user_id, { p, d: x });
  }
  return [...best.values()].filter((n) => Number.isFinite(n.d)).sort((a, b) => a.d - b.d);
}

export function judgeFace<P extends { user_id: string }>(d: ArrayLike<number>, list: readonly FaceEntry<P>[]): FaceVerdict<P> {
  const all = nearestPeople(d, list);
  const first = all[0];
  if (!first || first.d >= FACE_MATCH_MAX) return { kind: "none", near: [] };
  const gap = all[1] ? all[1].d - first.d : Number.POSITIVE_INFINITY;
  const near = all.filter((n) => n.d < FACE_MATCH_MAX).slice(0, FACE_CHECK_MAX);
  return { kind: first.d < FACE_SURE_MAX && gap >= FACE_SURE_GAP ? "sure" : "check", near };
}

/** 장면마다 넣는다 — 확실하면 바로, 애매하면 다섯 장면 평균 뒤에. 아직이면 null */
export function createFaceVoter<P extends { user_id: string }>() {
  let frames: number[][] = [];
  return {
    reset() {
      frames = [];
    },
    push(d: ArrayLike<number>, list: readonly FaceEntry<P>[]): FaceVerdict<P> | null {
      const now = judgeFace(d, list);
      if (now.kind === "none") {
        frames = [];
        return null;
      }
      if (now.kind === "sure") {
        frames = [];
        return now;
      }
      const avg = averageDescriptor(frames);
      if (avg && descriptorDistance(avg, d) >= FACE_SAME_STAND_MAX) frames = [];
      frames.push(Array.from(d));
      if (frames.length < FACE_VOTE_FRAMES) return null;
      const v = judgeFace(averageDescriptor(frames) as number[], list);
      frames = [];
      return v.kind === "none" ? null : v;
    },
  };
}

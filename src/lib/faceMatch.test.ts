import { describe, expect, it } from "vitest";
import { FACE_VOTE_FRAMES, createFaceVoter, judgeFace, nearestPeople } from "./faceMatch";

// 축 하나만 쓰는 특징값 — 두 값의 차이가 곧 거리
const v = (x: number, y = 0) => [x, y, ...new Array<number>(126).fill(0)];
const who = (id: string, x: number, y = 0) => ({ p: { user_id: id }, f32: Float32Array.from(v(x, y)) });
const ids = (n: { p: { user_id: string } }[]) => n.map((x) => x.p.user_id);

describe("키오스크 — 누구인지 고르기", () => {
  it("가깝고 둘째와 뚜렷이 다르면 바로", () => {
    expect(judgeFace(v(0), [who("a", 0.3), who("b", 0.45)]).kind).toBe("sure");
    expect(judgeFace(v(0), [who("a", 0.3)]).kind).toBe("sure");
  });
  it("비슷한 두 분은 자동으로 정하지 않는다 — 예전엔 가까운 쪽으로 바로 출석됐다", () => {
    const r = judgeFace(v(0), [who("b", 0.35), who("a", 0.3)]);
    expect(r.kind).toBe("check");
    expect(ids(r.near)).toEqual(["a", "b"]);
  });
  it("등록 안 한 분이 어중간하게 비슷하면 자동 출석하지 않는다", () => expect(judgeFace(v(0), [who("a", 0.46)]).kind).toBe("check"));
  it("0.5 이상이면 모르는 얼굴", () => {
    expect(judgeFace(v(0), [who("a", 0.5)])).toEqual({ kind: "none", near: [] });
    expect(judgeFace(v(0), []).kind).toBe("none");
  });
  it("한 분이 여러 장이면 가장 가까운 장 하나 · 자기 다른 장을 둘째로 보지 않는다", () => {
    const l = [who("a", 0.3), who("a", 0.32), who("b", 0.6)];
    expect(ids(nearestPeople(v(0), l))).toEqual(["a", "b"]);
    expect(judgeFace(v(0), l).kind).toBe("sure");
  });
  it("애매하면 다섯 장면을 모아서 · 그 전에는 말하지 않는다", () => {
    const t = createFaceVoter<{ user_id: string }>();
    const l = [who("a", 0.3), who("b", 0.34)];
    for (let i = 1; i < FACE_VOTE_FRAMES; i++) expect(t.push(v(0), l)).toBeNull();
    expect(t.push(v(0), l)?.kind).toBe("check");
    expect(t.push(v(0), l)).toBeNull(); // 다시 처음부터
  });
  it("모으다가 확실한 장면이 나오면 바로 · 모르는 얼굴이면 비운다", () => {
    const t = createFaceVoter<{ user_id: string }>();
    const l = [who("a", 0.3), who("b", -0.34)];
    expect(t.push(v(0), l)).toBeNull();
    expect(t.push(v(0.1), l)?.kind).toBe("sure");
    for (let i = 0; i < 3; i++) t.push(v(0), l);
    t.push(v(5), l);
    expect(t.push(v(0), l)).toBeNull();
    expect(t.push(v(0), l)).toBeNull();
  });
});

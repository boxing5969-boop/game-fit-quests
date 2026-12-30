/**
 * 오삼이 그림 — 표정 10가지가 화면용 두 크기(_s · _m)로 다 있고 가벼운지 (2026-12-30 · 문서 96 「7단계」)
 *   그림이 없으면 화면은 조용히 비워 버려서(onError) 눈에 잘 안 띈다 → 여기서 잡는다
 */
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = resolve(__dirname, "../../../public/assets/mascot");
const FACES = ["default", "wink", "happy", "determined", "shy", "sad", "surprised", "confused", "victory", "smile"];

describe("오삼이 화면용 그림", () => {
  it.each(FACES)("%s — 작은 것 25KB · 큰 것 80KB 아래", (face) => {
    expect(statSync(`${DIR}/osami_${face}_s.webp`).size).toBeLessThan(25 * 1024);
    expect(statSync(`${DIR}/osami_${face}_m.webp`).size).toBeLessThan(80 * 1024);
  });
});

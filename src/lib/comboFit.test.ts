import { describe, expect, it } from "vitest";
import { ROW_H, WORD_GAP, fitWords } from "@/lib/comboFit";

const unit = (t: string) => [...t].length * 0.96;

describe("콤보 큰 글자", () => {
  it("칸을 넘지 않고, 낱말 차례가 그대로다", () => {
    const cases = [["잽"], ["원", "투"], ["원", "투", "훅"], ["원", "투", "훅", "더킹", "훅", "투"], ["투", "원", "투", "훅", "더킹", "더킹"], ["앞으로", "원", "투"], ["빽", "카운터"]];
    for (const words of cases)
      for (const [w, h] of [
        [320, 200],
        [350, 320],
        [700, 260],
        [900, 420],
      ]) {
        const f = fitWords(words, w, h, 220);
        expect(f.rows.flat()).toEqual(words.map((_, i) => i));
        expect(f.size).toBeGreaterThan(30);
        expect(f.rows.length * f.size * ROW_H).toBeLessThanOrEqual(h + 1);
        for (const r of f.rows) expect(f.size * (r.reduce((a, i) => a + unit(words[i]), 0) + WORD_GAP * (r.length - 1))).toBeLessThanOrEqual(w + 1);
      }
  });
  it("긴 콤보는 두 줄로 — 한 줄보다 크게", () => {
    const f = fitWords(["원", "투", "훅", "더킹", "훅", "투"], 340, 300, 220);
    expect(f.rows.length).toBeGreaterThan(1);
    expect(f.size).toBeGreaterThan(60);
  });
  it("빈 칸이면 아무것도", () => {
    expect(fitWords([], 300, 300, 200)).toEqual({ size: 0, rows: [] });
    expect(fitWords(["잽"], 0, 0, 200)).toEqual({ size: 0, rows: [] });
  });
});

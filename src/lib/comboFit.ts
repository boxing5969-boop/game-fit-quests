/** 콤보 구령 큰 글자 — 화면 칸에 들어가는 가장 큰 크기와 줄 나누기 (멀리 세워 둔 휴대폰에서도 보이게) */

/** 낱말 사이 빈칸(글자 크기의 몇 배) */
export const WORD_GAP = 0.32;
/** 줄 높이(글자 크기의 몇 배) */
export const ROW_H = 1.16;

const wide = (t: string) => [...t].reduce((a, c) => a + (/[ -~]/.test(c) ? 0.58 : 0.96), 0);

/** words 를 rows 줄로 — 가장 긴 줄이 가장 짧아지게 */
function split(units: readonly number[], rows: number): { cut: number[]; max: number } {
  let best = { cut: [] as number[], max: Infinity };
  const go = (from: number, left: number, cut: number[], max: number) => {
    if (max >= best.max) return;
    if (left === 1) {
      const u = units.slice(from);
      const m = Math.max(max, u.reduce((a, b) => a + b, 0) + WORD_GAP * (u.length - 1));
      if (m < best.max) best = { cut: [...cut, units.length], max: m };
      return;
    }
    let sum = 0;
    for (let i = from; i <= units.length - left; i++) {
      sum += units[i] + (i > from ? WORD_GAP : 0);
      go(i + 1, left - 1, [...cut, i + 1], Math.max(max, sum));
    }
  };
  go(0, rows, [], 0);
  return best;
}

export function fitWords(words: readonly string[], w: number, h: number, max: number): { size: number; rows: number[][] } {
  if (!words.length || w <= 0 || h <= 0) return { size: 0, rows: [] };
  const units = words.map(wide);
  let out = { size: 0, rows: [] as number[][] };
  for (let r = 1; r <= Math.min(3, words.length); r++) {
    const s = split(units, r);
    const size = Math.floor(Math.min(max, w / s.max, h / (r * ROW_H)));
    /* 같은 크기면 줄이 적은 쪽 */
    if (size > out.size) {
      let from = 0;
      out = {
        size,
        rows: s.cut.map((to) => {
          const row = Array.from({ length: to - from }, (_, i) => from + i);
          from = to;
          return row;
        }),
      };
    }
  }
  return out;
}

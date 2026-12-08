import { describe, expect, it } from "vitest";
import {
  T64_AXES, T64_ITEMS, T64_LETTERS, T64_PAIRS, cleanT64, scoreT64, t64Missing, t64PctLine,
} from "../../supabase/functions/_shared/type64.ts";
import {
  ALL_SCALE_ITEMS, ALL_SCALE_ITEMS_V2, BIG5_ITEMS_V2, PREF_ITEMS, STYLE_ITEM_COUNT_V2, buildCardUser, cleanStyleAnswers,
  isStyleV2, missingItems, scoreStyle,
} from "../../supabase/functions/_shared/memberStyle.ts";

/** 축마다 앞 글자 쪽으로 강하게(7) · 거꾸로 문항은 1 */
const lean = (pick: Partial<Record<string, 1 | -1>>, strength = 3) => {
  const a: Record<string, number> = {};
  for (const it of T64_ITEMS) {
    const side = pick[it.axis] ?? 1;
    a[it.id] = 4 + strength * side * it.dir;
  }
  return a;
};

describe("64유형 문항 (12/08)", () => {
  it("64문항 · 네 축 12 · A/T · C/S 8 · 축마다 절반은 거꾸로 · id 겹침 없음", () => {
    expect(T64_ITEMS.length).toBe(64);
    const ids = T64_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(64);
    for (const ax of T64_AXES) {
      const items = T64_ITEMS.filter((i) => i.axis === ax);
      expect(items.length).toBe(ax === "AT" || ax === "CS" ? 8 : 12);
      expect(items.filter((i) => i.dir === 1).length).toBe(items.length / 2);
    }
    for (const it of T64_ITEMS) {
      expect(it.id).toMatch(/^[a-z][a-z0-9_]{0,15}$/); // DB member_style_save 키 모양
      expect(it.text.length).toBeLessThanOrEqual(40);
      expect(it.text).not.toMatch(/MBTI|[EI][SN][TF][JP]/);
    }
    expect(new Set(T64_ITEMS.map((i) => i.text)).size).toBe(64);
  });

  it("순서 — 같은 축이 연달아 나오지 않는다(앞 48문항) · 같은 뜻 반대 짝은 멀리", () => {
    for (let k = 1; k < 48; k++) expect(T64_ITEMS[k].axis).not.toBe(T64_ITEMS[k - 1].axis);
    const pos = new Map(T64_ITEMS.map((it, k) => [it.id, k]));
    for (const [x, y] of T64_PAIRS) {
      const a = T64_ITEMS.find((i) => i.id === x)!;
      const b = T64_ITEMS.find((i) => i.id === y)!;
      expect(a.axis).toBe(b.axis);
      expect(a.dir).toBe(-b.dir);
      expect(Math.abs((pos.get(x) ?? 0) - (pos.get(y) ?? 0))).toBeGreaterThanOrEqual(30);
    }
  });

  it("채점 — 쏠린 답은 그 글자 · 64유형 모양 · %", () => {
    const r = scoreT64(lean({ EI: 1, SN: -1, TF: 1, JP: -1, AT: 1, CS: -1 }));
    expect(r.type16).toBe("ENTP");
    expect(r.type64).toBe("ENTP-A-S");
    expect(r.ext).toBe("AS");
    expect(r.pct.EI).toBe(100);
    expect(r.pct.SN).toBe(0);
    expect(r.borderline).toEqual([]);
    expect(t64PctLine(r, "EI")).toBe("E 100% · I 0%");
    const soft = scoreT64(lean({ EI: -1 }, 1));
    expect(soft.type16[0]).toBe("I");
    expect(soft.pct.EI).toBe(34);
  });

  it("반반 — 45~55% 는 두 글자 다(글자는 앞 글자로) · 답 믿음 표시", () => {
    const mid: Record<string, number> = {};
    for (const it of T64_ITEMS) mid[it.id] = 4;
    const r = scoreT64(mid);
    expect(r.borderline.length).toBe(6);
    expect(r.type16).toBe("ESTJ");
    expect(r.flags).toContain("flat"); // 전부 같은 칸
    const all7: Record<string, number> = {};
    for (const it of T64_ITEMS) all7[it.id] = 7;
    const f = scoreT64(all7, { seconds: 60 });
    expect(f.flags).toEqual(expect.arrayContaining(["mismatch", "flat", "fast"]));
    const ok = scoreT64(lean({ EI: 1 }, 2), { seconds: 400 });
    expect(ok.flags).toEqual([]);
  });

  it("다듬기 — 1~7 만 · 모르는 키는 버린다 · 빠진 문항", () => {
    const c = cleanT64({ ei1: 7, ei2: 8, junk: 3, sn1: 0 });
    expect(c).toEqual({ ei1: 7 });
    expect(t64Missing(c).length).toBe(63);
    for (const ax of T64_AXES) expect(T64_LETTERS[ax][0]).not.toBe(T64_LETTERS[ax][1]);
  });
});

describe("회원 성향 검사 판 2 — 84문항 · 7칸 (12/08)", () => {
  const fullV2 = (side: 1 | -1 = 1) => {
    const a: Record<string, number | string> = { ...lean({ EI: side, SN: side, TF: side, JP: side, AT: side, CS: side }) };
    for (const i of BIG5_ITEMS_V2) a[i.id] = 6;
    for (const p of PREF_ITEMS) a[p.id] = p.options[0].v;
    return a;
  };

  it("문항 수 = 84 · 판 1 과 id 가 겹치지 않는다", () => {
    expect(STYLE_ITEM_COUNT_V2).toBe(84);
    const v1 = new Set(ALL_SCALE_ITEMS.map((i) => i.id));
    for (const i of ALL_SCALE_ITEMS_V2) expect(v1.has(i.id)).toBe(false);
  });

  it("판 가르기 · 다듬기(7칸 · 답 믿음 글자) · 빠진 문항 없음", () => {
    const a = cleanStyleAnswers({ ...fullV2(), zq: "fast,junk", zs: "300", xx: 1 });
    expect(isStyleV2(a)).toBe(true);
    expect(a.zq).toBe("fast");
    expect(a.zs).toBe("300");
    expect(a.xx).toBeUndefined();
    expect(missingItems(a)).toEqual([]);
    expect(Object.keys(a).length).toBeLessThanOrEqual(100); // DB 답 수 한도
  });

  it("채점 — 64유형 · 여섯 축 · 다섯 가지 성격 0~100 · 저장된 답 믿음 표시를 읽는다", () => {
    const s = scoreStyle(cleanStyleAnswers({ ...fullV2(-1), zq: "mismatch" }));
    expect(s.version).toBe(2);
    expect(s.type16).toBe("INFP");
    expect(s.type64).toBe("INFP-T-S");
    expect(s.axes.EI).toBe(-100);
    expect(s.flags).toContain("mismatch");
    for (const n of Object.values(s.big5)) { expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(100); }
  });

  it("옛 판(36문항 · 5점) 답도 그대로 채점", () => {
    const a: Record<string, number | string> = {};
    for (const i of ALL_SCALE_ITEMS) a[i.id] = 5;
    for (const p of PREF_ITEMS) a[p.id] = p.options[0].v;
    const c = cleanStyleAnswers(a);
    expect(isStyleV2(c)).toBe(false);
    expect(missingItems(c)).toEqual([]);
    const s = scoreStyle(c);
    expect(s.version).toBe(1);
    expect(s.type64).toBeUndefined();
  });

  it("오삼코치 입력 — 64유형 두 축 · 반반 · 답 믿음", () => {
    const s = scoreStyle(cleanStyleAnswers({ ...fullV2(), zq: "fast" }));
    const u = buildCardUser({
      nickname: "회원", scores: s,
      behavior: { visits8w: 5, weekdays: "월 · 수", usualHour: 19, longestGapDays: 6, daysSinceFirst: 40, league: "화이트", level: 3, pt: false },
    });
    expect(u).toContain("[64유형 두 축");
    expect(u).toContain("A/T A 쪽");
    expect(u).toContain("[답 믿음 정도] 아주 빨리 끝났어요");
  });
});

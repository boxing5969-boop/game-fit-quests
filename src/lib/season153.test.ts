import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { CUSTOMIZATION_CATEGORIES, EFFECT_EMOJIS, FRAME_STYLES, SOUND_ICONS, TITLE_LABELS } from "@/data/characterCustomizationData";
import {
  RAID_BOSSES,
  SEASON_DEMO,
  bossDefeated,
  bossHpPct,
  bossLeft,
  bossOfWeek,
  findItem,
  formatMd,
  normalizeSeasonState,
  seasonErrorText,
  seasonProgress,
  seasonWhenText,
} from "@/lib/season153";

const SQL = readFileSync("supabase/migrations/20261206125714_character_step2.sql", "utf8");

describe("서버 마이그레이션과 앱 아이템 키가 같다", () => {
  it("시즌 1 칸 보상 10개 — 앱에 있고 시즌 보상(earnOnly season)이다", () => {
    const rows = [...SQL.matchAll(/\('s1',\s*(\d+),\s*(\d+),\s*'(\w+)',\s*'(\w+)'\)/g)];
    expect(rows).toHaveLength(10);
    for (const [, , , cat, key] of rows) {
      const item = findItem(cat, key);
      expect(item, `${cat}:${key}`).toBeTruthy();
      expect(item?.earnOnly).toBe("season");
    }
  });

  it("시즌 상점 4개 — 앱 가격과 서버 가격이 같고 시즌 상점 표시가 있다", () => {
    const rows = [...SQL.matchAll(/\('s1',\s*'(\w+)',\s*'(s1_shop_\w+)',\s*(\d+)\)/g)];
    expect(rows).toHaveLength(4);
    for (const [, cat, key, price] of rows) {
      const item = findItem(cat, key);
      expect(item?.seasonShop).toBe("s1");
      expect(item?.price).toBe(Number(price));
    }
  });

  it("주간 보스 8종 — 서버 목록과 순서 · 키 · 칭호가 같고 칭호는 보스 보상이다", () => {
    const rows = [...SQL.matchAll(/\((\d), '(\w+)',\s*'([^']+)',\s*'([^']+)',\s*'(raid_\w+)',\s*'([^']+)'\)/g)];
    expect(rows).toHaveLength(8);
    rows.forEach(([, idx, key, name, emoji, titleKey, titleLabel]) => {
      const b = RAID_BOSSES[Number(idx)];
      expect(b.key).toBe(key);
      expect(b.name).toBe(name);
      expect(b.emoji).toBe(emoji);
      expect(b.titleKey).toBe(titleKey);
      expect(b.titleLabel).toBe(titleLabel);
      const item = findItem("title", titleKey);
      expect(item?.earnOnly).toBe("raid");
      expect(item?.label).toBe(titleLabel);
    });
  });

  it("기념 칭호 3개 · 입장음 6개 가격", () => {
    for (const key of ["anniv_birthday", "anniv_day100", "anniv_first_spar"]) {
      expect(SQL).toContain(`'${key}'`);
      expect(findItem("title", key)?.earnOnly).toBe("anniv");
    }
    const sounds = [...SQL.matchAll(/\('sound',\s*'(sound_\w+)',\s*(\d+)\)/g)];
    expect(sounds).toHaveLength(6);
    for (const [, key, price] of sounds) {
      expect(findItem("sound", key)?.price).toBe(Number(price));
      expect(SOUND_ICONS[key]).toBeTruthy();
    }
  });

  it("새 칭호 · 이펙트 · 프레임은 그림 정보가 빠짐없이 있다", () => {
    const all = CUSTOMIZATION_CATEGORIES.flatMap((c) => c.options.map((o) => ({ cat: c.code, o })));
    for (const { cat, o } of all.filter((x) => x.o.earnOnly || x.o.seasonShop)) {
      if (cat === "title") expect(TITLE_LABELS[o.key], o.key).toBeTruthy();
      if (cat === "effect") expect(EFFECT_EMOJIS[o.key], o.key).toBeTruthy();
      if (cat === "frame") expect(FRAME_STYLES[o.key], o.key).toBeTruthy();
      // 기록으로만 받는 것 · 시즌 상점 것은 꾸미기 칸 가격표(customization_prices)에 넣지 않는다 — 다른 길로 사지 못하게
      expect(SQL).not.toMatch(new RegExp(`customization_prices[^;]*'${o.key}'`));
    }
  });

  it("회원 글에 금지 낱말이 없다", () => {
    const texts = CUSTOMIZATION_CATEGORIES.flatMap((c) => c.options)
      .filter((o) => o.earnOnly || o.seasonShop || o.key.startsWith("sound_"))
      .map((o) => `${o.label} ${o.description ?? ""}`)
      .join(" ");
    for (const w of ["국가대표", "도장", "경험치", "벨트", "계급"]) expect(texts).not.toContain(w);
  });
});

describe("시즌 진행", () => {
  const tiers = SEASON_DEMO.season!.tiers;

  it("받을 수 있는 칸 · 다음 칸 · 남은 점수", () => {
    const p = seasonProgress(9, tiers);
    expect(p.claimable).toEqual([3, 4]);
    expect(p.next?.tier).toBe(5);
    expect(p.toNext).toBe(2);
    expect(p.pct).toBe(30);
    expect(p.done).toBe(false);
  });

  it("마지막 칸까지", () => {
    const p = seasonProgress(40, tiers.map((t) => ({ ...t, claimed: true })));
    expect(p.claimable).toEqual([]);
    expect(p.next).toBeNull();
    expect(p.done).toBe(true);
    expect(p.pct).toBe(100);
  });

  it("점수 0 · 칸 없음", () => {
    expect(seasonProgress(0, tiers).claimable).toEqual([]);
    expect(seasonProgress(0, []).pct).toBe(0);
  });
});

describe("응답 다듬기", () => {
  it("모르는 값은 안전하게", () => {
    const s = normalizeSeasonState(null);
    expect(s.season).toBeNull();
    expect(s.boss).toBeNull();
    expect(s.newTitles).toEqual([]);
  });

  it("서버 응답 모양", () => {
    const s = normalizeSeasonState({
      ok: true,
      free: true,
      season: { id: "s1", name: "153 시즌 1", phase: "soon", days_left: "56", points: 0, tiers: [{ tier: 2, need: 3, category: "effect", item_key: "s1_snowpunch" }, { tier: 1, need: 1, category: "title", item_key: "s1_rookie", claimed: true }] },
      boss: { id: "x", hp: 190, hit: 200, status: "completed", boss_name: "아이언 샌드백" },
      new_titles: [{ kind: "birthday", item_key: "anniv_birthday" }],
    });
    expect(s.free).toBe(true);
    expect(s.season?.phase).toBe("soon");
    expect(s.season?.daysLeft).toBe(56);
    expect(s.season?.tiers.map((t) => t.tier)).toEqual([1, 2]);
    expect(s.boss && bossDefeated(s.boss)).toBe(true);
    expect(s.boss && bossLeft(s.boss)).toBe(0);
    expect(s.newTitles[0].itemKey).toBe("anniv_birthday");
  });
});

describe("보스", () => {
  it("2026-12-07 주는 아이언 샌드백 · 8주 뒤 다시", () => {
    expect(bossOfWeek("2026-12-07").key).toBe("iron_bag");
    expect(bossOfWeek("2026-12-14").key).toBe("speed_ball");
    expect(bossOfWeek("2027-02-01").key).toBe("iron_bag");
  });

  it("남은 체력 %", () => {
    expect(bossHpPct({ hp: 200, hit: 50 })).toBe(75);
    expect(bossHpPct({ hp: 200, hit: 260 })).toBe(0);
  });
});

describe("글", () => {
  it("오류 · 날짜", () => {
    expect(seasonErrorText("insufficient_gems")).toBe("챔피언 머니가 모자라요");
    expect(seasonErrorText("뭔가")).toBe("잠시 뒤 다시 해 주세요");
    expect(formatMd("2027-01-31")).toBe("1/31");
    expect(seasonWhenText({ phase: "on", startsOn: "2026-12-07", endsOn: "2027-01-31", daysLeft: 3 })).toBe("1/31까지 · D-3");
    expect(seasonWhenText({ phase: "soon", startsOn: "2026-12-07", endsOn: "2027-01-31", daysLeft: 56 })).toBe("12/7 시작");
    expect(seasonWhenText({ phase: "ended", startsOn: "2026-12-07", endsOn: "2027-01-31", daysLeft: 0 })).toBe("시즌 끝 · 보상은 2/7까지 받아요");
  });
});

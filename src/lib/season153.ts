/**
 * ❄️ 153 시즌 패스 · 주간 보스 · 기념 칭호 — 앱 쪽 순수 계산 (2026-12-06 대표님 「다음단계도가자」 · 캐릭터 업그레이드 2단계)
 *   서버 정본: supabase/migrations/20261206125714_character_step2.sql (season_pass_state 하나가 시즌 · 이번 주 보스 · 새 기념 칭호를 준다)
 *   · 시즌 점수 = 시즌 동안 체육관에 온 날(하루 1점) + 한 주에 3번 이상 온 주마다 1점 더 (_season_points)
 *   · 칸 보상 = 그 시즌에만 받는 아이템(earnOnly "season") · 받기는 시즌이 끝나고 7일까지
 *   · 시즌 상점 = 시즌 동안만 챔피언 머니로 사는 한정 아이템(seasonShop) — season_shop_buy
 *   · 주간 보스 = 지점 목표(boxing_gym_raids) 'attendance' — 체력 = 지난 4주 평균 회원 출석의 85% · 이기면 그 주에 온 회원 모두 칭호
 *   키 목록이 서버와 같은지는 season153.test.ts 가 마이그레이션 파일과 맞춰 본다.
 */
import { CUSTOMIZATION_CATEGORIES, type CustomizationOption } from "@/data/characterCustomizationData";

export const SEASON_RULE = "체육관에 온 날 1점 · 한 주에 3번 오면 1점 더";
/** 시즌이 끝나고도 칸 보상을 받을 수 있는 날 수 (season_pass_claim 과 같음) */
export const SEASON_CLAIM_GRACE_DAYS = 7;

export interface SeasonTier {
  tier: number;
  need: number;
  category: string;
  itemKey: string;
  claimed: boolean;
}

export interface SeasonShopItem {
  category: string;
  itemKey: string;
  price: number;
  owned: boolean;
}

export type SeasonPhase = "soon" | "on" | "ended";

export interface SeasonInfo {
  id: string;
  name: string;
  theme: string | null;
  startsOn: string;
  endsOn: string;
  phase: SeasonPhase;
  daysLeft: number;
  points: number;
  days: number;
  bonus: number;
  thisWeek: number;
  tiers: SeasonTier[];
  shop: SeasonShopItem[];
}

export interface WeeklyBoss {
  id: string;
  boss: string;
  bossName: string;
  bossEmoji: string;
  rewardTitle: string;
  rewardTitleLabel: string;
  hp: number;
  hit: number;
  status: string;
  endDate: string | null;
  myHits: number;
}

export interface NewTitle {
  kind: string;
  itemKey: string;
}

export interface SeasonPassState {
  free: boolean;
  today: string | null;
  season: SeasonInfo | null;
  boss: WeeklyBoss | null;
  newTitles: NewTitle[];
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const num = (v: unknown, d = 0): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : d;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** season_pass_state 응답 → 화면에서 쓰는 모양 (모르는 값은 안전한 기본값) */
export function normalizeSeasonState(raw: unknown): SeasonPassState {
  const o = obj(raw);
  const s = o.season && typeof o.season === "object" ? obj(o.season) : null;
  const phase = s?.phase === "soon" || s?.phase === "ended" ? (s.phase as SeasonPhase) : "on";
  const season: SeasonInfo | null =
    s && str(s.id)
      ? {
          id: String(s.id),
          name: str(s.name) ?? "153 시즌",
          theme: str(s.theme),
          startsOn: str(s.starts_on) ?? "",
          endsOn: str(s.ends_on) ?? "",
          phase,
          daysLeft: Math.max(0, Math.floor(num(s.days_left))),
          points: Math.max(0, Math.floor(num(s.points))),
          days: Math.max(0, Math.floor(num(s.days))),
          bonus: Math.max(0, Math.floor(num(s.bonus))),
          thisWeek: Math.max(0, Math.floor(num(s.this_week))),
          tiers: arr(s.tiers)
            .map((t) => obj(t))
            .filter((t) => str(t.item_key) && str(t.category))
            .map((t) => ({
              tier: Math.floor(num(t.tier)),
              need: Math.max(1, Math.floor(num(t.need, 1))),
              category: String(t.category),
              itemKey: String(t.item_key),
              claimed: t.claimed === true,
            }))
            .sort((a, b) => a.tier - b.tier),
          shop: arr(s.shop)
            .map((t) => obj(t))
            .filter((t) => str(t.item_key) && str(t.category))
            .map((t) => ({
              category: String(t.category),
              itemKey: String(t.item_key),
              price: Math.max(0, Math.floor(num(t.price))),
              owned: t.owned === true,
            })),
        }
      : null;
  const b = o.boss && typeof o.boss === "object" ? obj(o.boss) : null;
  const boss: WeeklyBoss | null =
    b && str(b.id)
      ? {
          id: String(b.id),
          boss: str(b.boss) ?? "",
          bossName: str(b.boss_name) ?? "이번 주 보스",
          bossEmoji: str(b.boss_emoji) ?? "🥊",
          rewardTitle: str(b.reward_title) ?? "",
          rewardTitleLabel: str(b.reward_title_label) ?? "보스 칭호",
          hp: Math.max(1, Math.floor(num(b.hp, 1))),
          hit: Math.max(0, Math.floor(num(b.hit))),
          status: str(b.status) ?? "active",
          endDate: str(b.end_date),
          myHits: Math.max(0, Math.floor(num(b.my_hits))),
        }
      : null;
  return {
    free: o.free === true,
    today: str(o.today),
    season,
    boss,
    newTitles: arr(o.new_titles)
      .map((t) => obj(t))
      .filter((t) => str(t.item_key))
      .map((t) => ({ kind: String(t.kind ?? ""), itemKey: String(t.item_key) })),
  };
}

export interface SeasonProgress {
  /** 지금 받을 수 있는 칸 */
  claimable: number[];
  /** 아직 못 연 다음 칸 */
  next: SeasonTier | null;
  /** 다음 칸까지 남은 점수 */
  toNext: number;
  /** 마지막 칸 기준 진행 % */
  pct: number;
  /** 마지막 칸까지 다 열었는가 */
  done: boolean;
}

export function seasonProgress(points: number, tiers: SeasonTier[]): SeasonProgress {
  const sorted = [...tiers].sort((a, b) => a.tier - b.tier);
  const p = Math.max(0, Math.floor(points || 0));
  const claimable = sorted.filter((t) => !t.claimed && t.need <= p).map((t) => t.tier);
  const next = sorted.find((t) => t.need > p) ?? null;
  const last = sorted[sorted.length - 1];
  const max = last?.need ?? 0;
  return {
    claimable,
    next,
    toNext: next ? next.need - p : 0,
    pct: max > 0 ? Math.min(100, Math.round((p / max) * 100)) : 0,
    done: !!last && p >= last.need,
  };
}

/** 칸 보상 · 상점 아이템 찾기 (꾸미기 데이터 정본) */
export function findItem(category: string, key: string): CustomizationOption | undefined {
  return CUSTOMIZATION_CATEGORIES.find((c) => c.code === category)?.options.find((o) => o.key === key);
}

const CAT_KO: Record<string, string> = { title: "칭호", effect: "이펙트", frame: "프레임", aura: "오라", sound: "입장음" };
export const categoryKo = (category: string): string => CAT_KO[category] ?? "아이템";

export function itemLabel(category: string, key: string): string {
  return findItem(category, key)?.label ?? key;
}

// ─── 주간 보스 ───────────────────────────────────────────────────────────────
/** 서버 _raid_boss_catalog 와 같은 순서 · 키 (2026-12-07 주가 0번, 8주마다 돈다) */
export const RAID_BOSSES = [
  { key: "iron_bag", name: "아이언 샌드백", emoji: "🥊", titleKey: "raid_bag", titleLabel: "샌드백 브레이커" },
  { key: "speed_ball", name: "스피드볼 폭풍", emoji: "⚡", titleKey: "raid_speed", titleLabel: "스피드볼 헌터" },
  { key: "steel_mitt", name: "강철 미트", emoji: "🛡️", titleKey: "raid_mitt", titleLabel: "미트 크래셔" },
  { key: "rope_twister", name: "줄넘기 회오리", emoji: "🌪️", titleKey: "raid_rope", titleLabel: "줄넘기 토네이도" },
  { key: "tire_golem", name: "타이어 골렘", emoji: "🛞", titleKey: "raid_tire", titleLabel: "타이어 헌터" },
  { key: "burpee_dragon", name: "버피 드래곤", emoji: "🐉", titleKey: "raid_burpee", titleLabel: "버피 슬레이어" },
  { key: "round_bell", name: "3분 종소리 마왕", emoji: "🔔", titleKey: "raid_round", titleLabel: "라운드 정복자" },
  { key: "shadow_boxer", name: "그림자 복서", emoji: "👤", titleKey: "raid_shadow", titleLabel: "그림자 KO" },
] as const;

export const BOSS_ORIGIN = "2026-12-07";

/** 그 주(월요일 날짜 "YYYY-MM-DD")의 보스 */
export function bossOfWeek(mondayIso: string): (typeof RAID_BOSSES)[number] {
  const a = Date.parse(`${BOSS_ORIGIN}T00:00:00Z`);
  const b = Date.parse(`${mondayIso}T00:00:00Z`);
  const weeks = Number.isFinite(b) ? Math.floor((b - a) / (7 * 86_400_000)) : 0;
  return RAID_BOSSES[((weeks % 8) + 8) % 8];
}

export const bossLeft = (b: Pick<WeeklyBoss, "hp" | "hit">): number => Math.max(0, b.hp - b.hit);
/** 남은 체력 % (0 ~ 100) */
export const bossHpPct = (b: Pick<WeeklyBoss, "hp" | "hit">): number =>
  b.hp > 0 ? Math.max(0, Math.min(100, Math.round((bossLeft(b) / b.hp) * 100))) : 0;
export const bossDefeated = (b: Pick<WeeklyBoss, "hp" | "hit" | "status">): boolean =>
  b.status === "completed" || b.hit >= b.hp;

// ─── 안내 글 ─────────────────────────────────────────────────────────────────
export type EarnKind = "season" | "raid" | "anniv";

export const EARN_LABEL: Record<EarnKind, string> = {
  season: "❄️ 시즌 보상",
  raid: "🥊 보스 보상",
  anniv: "🎉 기념 칭호",
};

export const EARN_HINT: Record<EarnKind, string> = {
  season: "시즌 패스 칸 보상이에요 · 「시즌」 탭에서 받아요",
  raid: "주간 보스를 지점이 함께 쓰러뜨리면 그 주에 온 회원 모두 받아요",
  anniv: "기념일에 저절로 생겨요 · 생일 · 첫 출석 100일 · 첫 스파링",
};

export const ANNIV_KO: Record<string, string> = {
  birthday: "생일",
  day100: "첫 출석 100일",
  first_spar: "첫 스파링",
};

export function seasonErrorText(code: string | null | undefined): string {
  switch (code) {
    case "not_enough":
      return "아직 점수가 모자라요";
    case "already_claimed":
      return "이미 받은 칸이에요";
    case "no_season":
      return "지금은 시즌 기간이 아니에요";
    case "season_closed":
      return "시즌 상점이 닫혔어요";
    case "insufficient_gems":
      return "챔피언 머니가 모자라요";
    case "unknown_item":
      return "지금 파는 아이템이 아니에요";
    case "not_member":
      return "승인된 회원만 쓸 수 있어요";
    case "not_authenticated":
      return "로그인이 필요해요";
    default:
      return "잠시 뒤 다시 해 주세요";
  }
}

/** "2026-12-07" → "12/7" */
export function formatMd(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${Number(m[2])}/${Number(m[3])}` : "";
}

/** 시즌 머리 한 줄 — "1/31까지 · D-56" · "12/7 시작" · "끝 · 보상은 2/7까지 받아요" */
export function seasonWhenText(s: Pick<SeasonInfo, "phase" | "startsOn" | "endsOn" | "daysLeft">): string {
  if (s.phase === "soon") return `${formatMd(s.startsOn)} 시작`;
  if (s.phase === "ended") {
    const end = Date.parse(`${s.endsOn}T00:00:00Z`);
    const until = Number.isFinite(end) ? new Date(end + SEASON_CLAIM_GRACE_DAYS * 86_400_000).toISOString().slice(0, 10) : "";
    return `시즌 끝 · 보상은 ${formatMd(until)}까지 받아요`;
  }
  return s.daysLeft === 0 ? `오늘이 마지막 날` : `${formatMd(s.endsOn)}까지 · D-${s.daysLeft}`;
}

// ─── 미리보기 예시 (?demo=season · 화면 확인용) ───────────────────────────────
export const SEASON_DEMO: SeasonPassState = normalizeSeasonState({
  free: false,
  today: "2026-12-16",
  season: {
    id: "s1",
    name: "153 시즌 1",
    theme: "윈터 링",
    starts_on: "2026-12-07",
    ends_on: "2027-01-31",
    phase: "on",
    days_left: 46,
    points: 9,
    days: 7,
    bonus: 2,
    this_week: 2,
    tiers: [
      { tier: 1, need: 1, category: "title", item_key: "s1_rookie", claimed: true },
      { tier: 2, need: 3, category: "effect", item_key: "s1_snowpunch", claimed: true },
      { tier: 3, need: 5, category: "frame", item_key: "s1_frost", claimed: false },
      { tier: 4, need: 8, category: "title", item_key: "s1_firstsweat", claimed: false },
      { tier: 5, need: 11, category: "effect", item_key: "s1_snowfirework", claimed: false },
      { tier: 6, need: 14, category: "frame", item_key: "s1_ribbon", claimed: false },
      { tier: 7, need: 18, category: "title", item_key: "s1_steady", claimed: false },
      { tier: 8, need: 22, category: "effect", item_key: "s1_icespark", claimed: false },
      { tier: 9, need: 26, category: "frame", item_key: "s1_champion", claimed: false },
      { tier: 10, need: 30, category: "title", item_key: "s1_finisher", claimed: false },
    ],
    shop: [
      { category: "title", item_key: "s1_shop_xmas", price: 2000, owned: false },
      { category: "title", item_key: "s1_shop_winter", price: 3000, owned: false },
      { category: "frame", item_key: "s1_shop_xmasring", price: 4000, owned: true },
      { category: "effect", item_key: "s1_shop_blizzard", price: 6000, owned: false },
    ],
  },
  boss: {
    id: "demo-boss",
    boss: "speed_ball",
    boss_name: "스피드볼 폭풍",
    boss_emoji: "⚡",
    reward_title: "raid_speed",
    reward_title_label: "스피드볼 헌터",
    hp: 190,
    hit: 118,
    status: "active",
    end_date: "2026-12-20",
    my_hits: 2,
  },
  new_titles: [{ kind: "day100", item_key: "anniv_day100" }],
});

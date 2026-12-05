/**
 * 🌅 153 확언 — 예씨(Yessi)처럼 (2026-12-05 대표님 「예씨처럼 … 마이복서 153에 예씨의 모든 기능 삽입하자」 → 1단계 전부 · 알림 하루 3번 기본 꺼짐)
 *
 *   예씨 = 잠금화면 확언 앱. 마이복서153 은 웹 앱이라 잠금화면을 직접 바꿀 수 없어서 같은 효과를 이렇게 낸다.
 *     · 153마인드셋 「확언」 칸(components/mindset/AffirmSection) — 오늘의 확언 · 카테고리 · 즐겨찾기 · 숨기기 · 나만의 확언
 *     · 확언 알림 — 고른 시간(30분 단위 · 6:00~21:30 · 5개까지 · 기본 7:30 · 12:30 · 21:00)에 휴대폰 알림 → 잠금화면에 뜬다(DB 크론 affirm_push_tick)
 *     · 잠금화면 배경 만들기(lib/affirmWallpaper) · 1분 미니 명상(아래 affirmMindSession) · 홈 「오늘의 확언」 한 줄
 *   2026-12-06 대표님 「Craft Anything 방식으로 예씨 마이복서153 버전 복제」 — 공개 스토어 화면(겉모습)만 보고 빈 칸을 채움:
 *     잠금화면처럼 보기(AffirmFullscreen · 시계 · 날짜 · 밀어서 다음 · 테마) · 카테고리 카드 · 알림 시간 고르기 · 나만의 문구 종류(확언 · 목표 · 감사).
 *     예씨의 글 · 그림 · 테마 이름은 쓰지 않는다(153 글 · 153 색).
 *   글(확언 100개 + 격언 20개 — 예씨의 '명언' 자리는 누구 말인지 틀릴 일이 없는 속담 · 사자성어로)은 DB affirm_items 가 정본 — 화면 · 알림이 같은 글을 쓴다. 오늘의 확언도 서버가 고른다(_affirm_pick · 아침 알림과 같은 글).
 *   DB: supabase/migrations/20261206005628_affirm153.sql
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { MindSession } from "@/features/myboxer-visualization/visualizationContent";

export type AffirmCat = "confidence" | "steady" | "diet" | "mental" | "thanks" | "proverb";
export const AFFIRM_CATS: readonly AffirmCat[] = ["confidence", "steady", "diet", "mental", "thanks", "proverb"];
export const AFFIRM_CAT_LABEL: Record<AffirmCat | "mine", string> = {
  confidence: "자신감",
  steady: "꾸준함",
  diet: "다이어트",
  mental: "멘탈",
  thanks: "감사",
  proverb: "격언",
  mine: "나만의 확언",
};

/** 알림 시간 — 하루 0시부터 분 (DB affirm_save_settings 와 같은 규칙: 30분 단위 · 6:00~21:30 · 5개까지) */
export const AFFIRM_DEFAULT_TIMES: readonly number[] = [450, 750, 1260];
export const AFFIRM_TIME_MAX = 5;
export const AFFIRM_TIME_OPTIONS: readonly number[] = Array.from({ length: (1290 - 360) / 30 + 1 }, (_, i) => 360 + i * 30);

/** 450 → "아침 7:30" · 750 → "점심 12:30" · 1260 → "밤 9:00" */
export function affirmTimeLabel(min: number): string {
  const h = Math.floor(min / 60);
  const m = String(min % 60).padStart(2, "0");
  const part = h < 11 ? "아침" : h < 14 ? "점심" : h < 18 ? "오후" : h < 21 ? "저녁" : "밤";
  const h12 = h > 12 ? h - 12 : h;
  return `${part} ${h12}:${m}`;
}

/** 나만의 문구 종류 (예씨: 나만의 확언 · 나의 목표 · 감사일기 …) */
export type AffirmMineKind = "affirm" | "goal" | "thanks";
export const AFFIRM_MINE_KINDS: readonly { kind: AffirmMineKind; label: string; hint: string }[] = [
  { kind: "affirm", label: "확언", hint: "예) 나는 오늘도 한 라운드 더 간다" },
  { kind: "goal", label: "목표", hint: "예) 올해 안에 블루리그 가기" },
  { kind: "thanks", label: "감사", hint: "예) 함께 땀 흘리는 동료가 있어 고맙다" },
];
export const affirmMineKindLabel = (k: AffirmMineKind) => AFFIRM_MINE_KINDS.find((x) => x.kind === k)?.label ?? "확언";

/**
 * 잠금화면처럼 보기 · 배경 테마 (예씨: 디자인 테마 · 내 사진) — 153 색으로. 고른 테마는 이 기기에만(localStorage).
 *   배경 이미지(lib/affirmWallpaper)도 같은 키를 쓴다.
 */
export type AffirmTheme = "night" | "dawn" | "mint" | "lavender" | "sky" | "white";
export const AFFIRM_THEMES: readonly { key: AffirmTheme; label: string; css: string; light: boolean }[] = [
  { key: "night", label: "밤하늘", css: "linear-gradient(180deg,#070b1a 0%,#111a38 55%,#1e2a55 100%)", light: false },
  { key: "dawn", label: "새벽", css: "linear-gradient(180deg,#f97316 0%,#db2777 50%,#4c1d95 100%)", light: false },
  { key: "mint", label: "153 민트", css: "linear-gradient(180deg,#29C39C 0%,#0f4c5c 100%)", light: false },
  { key: "lavender", label: "라벤더", css: "linear-gradient(180deg,#ede9fe 0%,#c4b5fd 55%,#a78bfa 100%)", light: true },
  { key: "sky", label: "하늘", css: "linear-gradient(180deg,#e0f2fe 0%,#bae6fd 55%,#7dd3fc 100%)", light: true },
  { key: "white", label: "화이트", css: "linear-gradient(180deg,#ffffff 0%,#eef1f4 100%)", light: true },
];
const THEME_KEY = "mb153.affirm.theme";
export function readAffirmTheme(): AffirmTheme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return AFFIRM_THEMES.some((t) => t.key === v) ? (v as AffirmTheme) : "night";
  } catch {
    return "night";
  }
}
export function saveAffirmTheme(t: AffirmTheme): void {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* 저장이 막힌 기기 — 이번에만 */
  }
}

/** 알림 제목 — 알림함 목록에서는 이 제목을 뺀다(hooks/useNotifications · 하루 세 번 쌓이지 않게) */
export const AFFIRM_PUSH_TITLE = "오늘의 확언";
export const AFFIRM_KEY = ["affirm153"] as const;
export const AFFIRM_MINE_MAX = 20;
export const AFFIRM_MINE_LEN = 60;

export interface AffirmItem {
  id: string;
  cat: AffirmCat | "mine";
  text: string;
  /** 나만의 문구 종류 */
  kind?: AffirmMineKind;
}

export interface AffirmState {
  day: string;
  items: AffirmItem[];
  settings: { push_on: boolean; times: number[]; cats: AffirmCat[] };
  favs: string[];
  hidden: string[];
  mine: { id: string; text: string; kind: AffirmMineKind }[];
  today: AffirmItem | null;
}

const asCat = (c: unknown): AffirmCat | "mine" => (AFFIRM_CATS.includes(c as AffirmCat) ? (c as AffirmCat) : "mine");
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** 서버 응답 → 화면 모양 (모르는 값은 버린다) */
export function parseAffirmState(raw: unknown): AffirmState {
  const o = (raw ?? {}) as Record<string, unknown>;
  const s = (o.settings ?? {}) as Record<string, unknown>;
  const items = (Array.isArray(o.items) ? o.items : [])
    .map((x) => x as Record<string, unknown>)
    .filter((x) => typeof x.id === "string" && typeof x.text === "string")
    .map((x) => ({ id: x.id as string, cat: asCat(x.cat), text: x.text as string }));
  const mine = (Array.isArray(o.mine) ? o.mine : [])
    .map((x) => x as Record<string, unknown>)
    .filter((x) => typeof x.id === "string" && typeof x.text === "string")
    .map((x) => ({
      id: x.id as string,
      text: x.text as string,
      kind: (["affirm", "goal", "thanks"].includes(x.kind as string) ? x.kind : "affirm") as AffirmMineKind,
    }));
  const t = o.today as Record<string, unknown> | null | undefined;
  const cats = strList(s.cats).filter((c): c is AffirmCat => AFFIRM_CATS.includes(c as AffirmCat));
  return {
    day: typeof o.day === "string" ? o.day : "",
    items,
    settings: {
      push_on: s.push_on === true,
      times: (Array.isArray(s.times) ? s.times : [])
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 360 && n <= 1290 && n % 30 === 0)
        .sort((a, b) => a - b),
      cats: cats.length ? cats : [...AFFIRM_CATS],
    },
    favs: strList(o.favs),
    hidden: strList(o.hidden),
    mine,
    today: t && typeof t.id === "string" && typeof t.text === "string" ? { id: t.id, cat: asCat(t.cat), text: t.text } : null,
  };
}

/** 지금 보여 줄 수 있는 확언 — 고른 카테고리(숨긴 것 빼고) + 나만의 확언. 오늘의 확언이 맨 앞 */
export function affirmCandidates(st: AffirmState): AffirmItem[] {
  const hidden = new Set(st.hidden);
  const cats = new Set<string>(st.settings.cats);
  const list: AffirmItem[] = [
    ...st.items.filter((i) => cats.has(i.cat) && !hidden.has(i.id)),
    ...st.mine.map((m) => ({ id: m.id, cat: "mine" as const, text: m.text, kind: m.kind })),
  ];
  const t = st.today;
  if (!t) return list;
  return [t, ...list.filter((i) => i.id !== t.id)];
}

/** 카테고리 카드를 눌렀을 때 넘겨 볼 목록 — 그 카테고리(숨긴 것 빼고) · 즐겨찾기 · 나만의 문구 */
export function affirmListOf(st: AffirmState, pick: AffirmCat | "favs" | "mine"): AffirmItem[] {
  if (pick === "mine") return st.mine.map((m) => ({ id: m.id, cat: "mine" as const, text: m.text, kind: m.kind }));
  if (pick === "favs") return st.favs.map((id) => st.items.find((i) => i.id === id)).filter((i): i is AffirmItem => !!i);
  const hidden = new Set(st.hidden);
  return st.items.filter((i) => i.cat === pick && !hidden.has(i.id));
}

/** 「다른 확언」 — 지금 것 다음 (끝이면 처음) */
export function nextAffirm(list: AffirmItem[], currentId: string | null, step = 1): AffirmItem | null {
  if (!list.length) return null;
  const i = Math.max(0, list.findIndex((x) => x.id === currentId));
  return list[(((i + step) % list.length) + list.length) % list.length];
}

const err = (e: unknown, fallback: string) => {
  const m = (e as { message?: string } | null)?.message ?? "";
  return new Error(/[가-힣]/.test(m) ? m : fallback);
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (name: string, args?: Record<string, unknown>) => (supabase as any).rpc(name, args);

export function useAffirmState(enabled = true) {
  return useQuery({
    queryKey: AFFIRM_KEY,
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async (): Promise<AffirmState> => {
      const { data, error } = await rpc("affirm_state");
      if (error) throw err(error, "확언을 불러오지 못했어요");
      return parseAffirmState(data);
    },
  });
}

type AffirmAction =
  | { kind: "settings"; push_on: boolean; times: number[]; cats: AffirmCat[] }
  | { kind: "mark"; item: string; mark: "fav" | "hide" | "none" }
  | { kind: "mineAdd"; text: string; mineKind: AffirmMineKind }
  | { kind: "mineRemove"; id: string };

/** 바꾸기 — 모든 함수가 새 상태를 돌려준다 */
export function useAffirmAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: AffirmAction): Promise<AffirmState> => {
      const call =
        a.kind === "settings"
          ? rpc("affirm_save_settings", { p_push_on: a.push_on, p_times: a.times, p_cats: a.cats })
          : a.kind === "mark"
            ? rpc("affirm_mark", { p_item: a.item, p_kind: a.mark })
            : a.kind === "mineAdd"
              ? rpc("affirm_mine_add", { p_text: a.text, p_kind: a.mineKind })
              : rpc("affirm_mine_remove", { p_id: a.id });
      const { data, error } = await call;
      if (error) throw err(error, "저장하지 못했어요 · 잠시 뒤 다시 해 주세요");
      return parseAffirmState(data);
    },
    onSuccess: (st) => qc.setQueryData(AFFIRM_KEY, st),
  });
}

/** 1분 미니 명상 — 숨 고르기 → 확언 세 번(듣고 · 따라 말하고 · 새기기). 153마인드셋 재생기를 그대로 쓴다 */
export function affirmMindSession(text: string): MindSession {
  const t = text.replace(/[{}]/g, "").trim();
  return {
    id: "affirm-1m",
    title: "확언 1분",
    tagline: "숨을 고르고 오늘의 확언을 세 번 새긴다",
    category: "breath",
    when: "아침 · 운동 전 · 잠들기 전",
    minutes: 1,
    intro: "편하게 앉아 눈을 감아요.\n숨을 고른 뒤 확언을 세 번 듣고 따라 말해요.",
    tips: ["소리 내어 따라 말하면 더 오래 남아요", "숨은 코로 마시고 입으로 길게", "끝나면 오늘 한 번 더 떠올려요"],
    why: "짧은 긍정 문장을 되뇌면 긴장이 줄고, 해야 할 일에 마음을 모으기 쉬워집니다.",
    soundscape: "rain",
    tint: ["#fbbf24", "#b45309"],
    closing: t,
    cues: [
      { k: "chapter", title: "숨 고르기" },
      { k: "say", text: "확언 1분입니다. 편하게 앉아 눈을 감습니다.", gap: 1 },
      { k: "breath", pattern: "calm", cycles: 2 },
      { k: "chapter", title: "오늘의 확언" },
      { k: "say", text: t, gap: 1.5 },
      { k: "quiet", sec: 4, caption: t },
      { k: "say", text: "이번엔 마음속으로 따라 말해 봅니다.", gap: 0.6 },
      { k: "say", text: t, gap: 1.5 },
      { k: "quiet", sec: 5, caption: "천천히 따라 말해요" },
      { k: "breath", pattern: "calm", cycles: 1 },
      { k: "say", text: "마지막으로 한 번 더. 이 말이 오늘의 나입니다.", gap: 0.6 },
      { k: "say", text: t, gap: 1.2 },
      { k: "bell", times: 1, caption: "1분 끝" },
      { k: "say", text: "천천히 눈을 뜹니다.", gap: 0.4 },
    ],
  };
}

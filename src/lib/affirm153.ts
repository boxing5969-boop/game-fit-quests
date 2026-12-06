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
 *   2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 「1→2→3 전부」 — 예씨 구글 플레이 공식 설명과 맞춰 빈 칸을 채움:
 *     카테고리 5개 더(사랑 · 행복 · 건강 · 성공 · 동기부여 · 모두 220개) · 나만의 문구 종류(확언 · 목표 · 명언 · 할 일 · 아이디어) ·
 *     감사 일기(하루 5줄 · 날짜별 · 이어 쓴 날 · 최근 20줄은 오늘의 확언 · 알림에 섞임) · 직접 그린 동물 배경 6종(lib/affirmAnimals) ·
 *     테마를 서버에도(위젯 · 안드로이드 잠금화면이 같은 테마) · 위젯 통로(affirm_widget_key → affirm_widget — 2 · 3단계 앱이 쓴다).
 *   DB: supabase/migrations/20261205175521_affirm153.sql · 20261205185719_affirm153_yessi_all.sql
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { MindSession } from "@/features/myboxer-visualization/visualizationContent";
import type { AnimalKind } from "@/lib/affirmAnimals";
import { reloadAffirmWidget } from "@/lib/affirmWidget";

/** 카테고리 — DB _affirm_all_cats() 와 같은 순서 (사랑 · 행복 · 건강 · 성공 · 동기부여 = 2026-12-06 예씨 카테고리 자리) */
export type AffirmCat = "confidence" | "love" | "happy" | "health" | "steady" | "diet" | "mental" | "thanks" | "success" | "motive" | "proverb";
export const AFFIRM_CATS: readonly AffirmCat[] = ["confidence", "love", "happy", "health", "steady", "diet", "mental", "thanks", "success", "motive", "proverb"];
export const AFFIRM_CAT_LABEL: Record<AffirmCat | "mine", string> = {
  confidence: "자신감",
  love: "사랑",
  happy: "행복",
  health: "건강",
  steady: "꾸준함",
  diet: "다이어트",
  mental: "멘탈",
  thanks: "감사",
  success: "성공",
  motive: "동기부여",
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

/**
 * 나만의 문구 종류 (예씨: 확언 · 명언 · 목표 · 할 일 · 아이디어 · 감사) — 감사(thanks)는 「감사 일기」 칸이 따로 쓴다.
 *   DB affirm_mine.kind 와 같은 값.
 */
export type AffirmMineKind = "affirm" | "goal" | "quote" | "todo" | "idea" | "thanks";
const MINE_KIND_SET: readonly AffirmMineKind[] = ["affirm", "goal", "quote", "todo", "idea", "thanks"];
export const AFFIRM_MINE_KINDS: readonly { kind: Exclude<AffirmMineKind, "thanks">; label: string; hint: string }[] = [
  { kind: "affirm", label: "확언", hint: "예) 나는 오늘도 한 라운드 더 간다" },
  { kind: "goal", label: "목표", hint: "예) 올해 안에 블루리그 가기" },
  { kind: "quote", label: "명언", hint: "예) 천 리 길도 한 걸음부터" },
  { kind: "todo", label: "할 일", hint: "예) 저녁에 스트레칭 10분" },
  { kind: "idea", label: "아이디어", hint: "예) 주말엔 친구랑 같이 운동 오기" },
];
export const affirmMineKindLabel = (k: AffirmMineKind) => (k === "thanks" ? "감사" : (AFFIRM_MINE_KINDS.find((x) => x.kind === k)?.label ?? "확언"));
/** 잠금화면 · 오늘의 확언 머리 이름 (DB _affirm_label 과 같음) */
export function affirmMineTitle(k: AffirmMineKind | undefined): string {
  switch (k) {
    case "goal":
      return "나의 목표";
    case "quote":
      return "나의 명언";
    case "todo":
      return "할 일";
    case "idea":
      return "아이디어";
    case "thanks":
      return "감사 일기";
    default:
      return "나만의 확언";
  }
}
/** 확언 하나의 머리 이름 — 카테고리 또는 나만의 문구 종류 */
export const affirmItemTitle = (i: { cat: AffirmCat | "mine"; kind?: AffirmMineKind }) => (i.cat === "mine" ? affirmMineTitle(i.kind) : AFFIRM_CAT_LABEL[i.cat]);

/**
 * 잠금화면처럼 보기 · 배경 테마 (예씨: 디자인 테마 · 내 사진) — 153 색으로. 고른 테마는 이 기기에만(localStorage).
 *   배경 이미지(lib/affirmWallpaper)도 같은 키를 쓴다.
 */
export type AffirmTheme = "night" | "dawn" | "mint" | "lavender" | "sky" | "white" | AnimalKind;
/** 동물 테마(2026-12-06) = 파스텔 바탕 + 직접 그린 동물(lib/affirmAnimals). DB _affirm_themes() 와 같은 키 */
export const AFFIRM_THEMES: readonly { key: AffirmTheme; label: string; css: string; light: boolean; animal?: AnimalKind }[] = [
  { key: "night", label: "밤하늘", css: "linear-gradient(180deg,#070b1a 0%,#111a38 55%,#1e2a55 100%)", light: false },
  { key: "dawn", label: "새벽", css: "linear-gradient(180deg,#f97316 0%,#db2777 50%,#4c1d95 100%)", light: false },
  { key: "mint", label: "153 민트", css: "linear-gradient(180deg,#29C39C 0%,#0f4c5c 100%)", light: false },
  { key: "lavender", label: "라벤더", css: "linear-gradient(180deg,#ede9fe 0%,#c4b5fd 55%,#a78bfa 100%)", light: true },
  { key: "sky", label: "하늘", css: "linear-gradient(180deg,#e0f2fe 0%,#bae6fd 55%,#7dd3fc 100%)", light: true },
  { key: "white", label: "화이트", css: "linear-gradient(180deg,#ffffff 0%,#eef1f4 100%)", light: true },
  { key: "puppy", label: "강아지", css: "linear-gradient(180deg,#FFEFE2 0%,#FFD9C2 100%)", light: true, animal: "puppy" },
  { key: "kitty", label: "고양이", css: "linear-gradient(180deg,#FDEBF3 0%,#F9CFE3 100%)", light: true, animal: "kitty" },
  { key: "bunny", label: "토끼", css: "linear-gradient(180deg,#E3FBEA 0%,#BFF2D0 100%)", light: true, animal: "bunny" },
  { key: "bear", label: "곰돌이", css: "linear-gradient(180deg,#FFF6D9 0%,#FCE3A6 100%)", light: true, animal: "bear" },
  { key: "panda", label: "판다", css: "linear-gradient(180deg,#F0FAE0 0%,#D4F0B0 100%)", light: true, animal: "panda" },
  { key: "chick", label: "병아리", css: "linear-gradient(180deg,#E6F5FE 0%,#BFE6FB 100%)", light: true, animal: "chick" },
];
const isTheme = (v: unknown): v is AffirmTheme => AFFIRM_THEMES.some((t) => t.key === v);
const THEME_KEY = "mb153.affirm.theme";
export function readAffirmTheme(): AffirmTheme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return isTheme(v) ? v : "night";
  } catch {
    return "night";
  }
}
/** 테마 저장 — 이 기기(localStorage) + 서버(위젯 · 안드로이드 잠금화면이 같은 테마를 쓴다 · 실패해도 화면은 그대로) */
export function saveAffirmTheme(t: AffirmTheme): void {
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* 저장이 막힌 기기 — 이번에만 */
  }
  try {
    void Promise.resolve(rpc("affirm_save_theme", { p_theme: t })).then(
      () => reloadAffirmWidget(),
      () => undefined,
    );
  } catch {
    /* 로그인 전 · 연결 없음 — 이 기기에만 */
  }
}
/** 새 기기 — 이 기기에 고른 테마가 없으면 서버 테마를 쓴다 */
export function adoptServerTheme(t: string | null | undefined): void {
  if (!isTheme(t)) return;
  try {
    if (!localStorage.getItem(THEME_KEY)) localStorage.setItem(THEME_KEY, t);
  } catch {
    /* 저장이 막힌 기기 */
  }
}

/** 알림 제목 — 알림함 목록에서는 이 제목을 뺀다(hooks/useNotifications · 하루 세 번 쌓이지 않게) */
export const AFFIRM_PUSH_TITLE = "오늘의 확언";
export const AFFIRM_KEY = ["affirm153"] as const;
export const AFFIRM_MINE_MAX = 20;
export const AFFIRM_MINE_LEN = 60;
/** 감사 일기 — 하루 5줄까지 (DB affirm_mine_add) · 오늘의 확언 · 알림에는 최근 20줄만 섞인다 */
export const AFFIRM_JOURNAL_DAY_MAX = 5;
export const AFFIRM_JOURNAL_MIX = 20;

export interface AffirmItem {
  id: string;
  cat: AffirmCat | "mine";
  text: string;
  /** 나만의 문구 종류 */
  kind?: AffirmMineKind;
}

export interface AffirmJournalEntry {
  id: string;
  text: string;
  /** 쓴 날(KST · YYYY-MM-DD) */
  day: string;
}

export interface AffirmState {
  day: string;
  items: AffirmItem[];
  settings: { push_on: boolean; times: number[]; cats: AffirmCat[] };
  favs: string[];
  hidden: string[];
  mine: { id: string; text: string; kind: AffirmMineKind }[];
  /** 감사 일기 — 최근 것부터(120줄까지) */
  journal: AffirmJournalEntry[];
  journalDays: number;
  journalStreak: number;
  /** 서버에 저장된 테마(위젯용) — 없으면 null */
  theme: AffirmTheme | null;
  today: AffirmItem | null;
}

const asCat = (c: unknown): AffirmCat | "mine" => (AFFIRM_CATS.includes(c as AffirmCat) ? (c as AffirmCat) : "mine");
const asKind = (k: unknown): AffirmMineKind => (MINE_KIND_SET.includes(k as AffirmMineKind) ? (k as AffirmMineKind) : "affirm");
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const nonNeg = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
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
    .map((x) => ({ id: x.id as string, text: x.text as string, kind: asKind(x.kind) }))
    .filter((m) => m.kind !== "thanks");
  const journal = (Array.isArray(o.journal) ? o.journal : [])
    .map((x) => x as Record<string, unknown>)
    .filter((x) => typeof x.id === "string" && typeof x.text === "string" && typeof x.day === "string" && DAY_RE.test(x.day))
    .map((x) => ({ id: x.id as string, text: x.text as string, day: x.day as string }));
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
    journal,
    journalDays: nonNeg(o.journal_days),
    journalStreak: nonNeg(o.journal_streak),
    theme: isTheme(o.theme) ? o.theme : null,
    today:
      t && typeof t.id === "string" && typeof t.text === "string"
        ? { id: t.id, cat: asCat(t.cat), text: t.text, ...(asCat(t.cat) === "mine" ? { kind: asKind(t.kind) } : {}) }
        : null,
  };
}

const journalItems = (st: AffirmState, max = Infinity): AffirmItem[] =>
  st.journal.slice(0, max).map((j) => ({ id: j.id, cat: "mine" as const, text: j.text, kind: "thanks" as const }));

/** 지금 보여 줄 수 있는 확언 — 고른 카테고리(숨긴 것 빼고) + 나만의 확언. 오늘의 확언이 맨 앞 */
export function affirmCandidates(st: AffirmState): AffirmItem[] {
  const hidden = new Set(st.hidden);
  const cats = new Set<string>(st.settings.cats);
  const list: AffirmItem[] = [
    ...st.items.filter((i) => cats.has(i.cat) && !hidden.has(i.id)),
    ...st.mine.map((m) => ({ id: m.id, cat: "mine" as const, text: m.text, kind: m.kind })),
    ...journalItems(st, AFFIRM_JOURNAL_MIX),
  ];
  const t = st.today;
  if (!t) return list;
  return [t, ...list.filter((i) => i.id !== t.id)];
}

/** 카테고리 카드를 눌렀을 때 넘겨 볼 목록 — 그 카테고리(숨긴 것 빼고) · 즐겨찾기 · 나만의 문구 · 감사 일기 */
export function affirmListOf(st: AffirmState, pick: AffirmCat | "favs" | "mine" | "journal"): AffirmItem[] {
  if (pick === "mine") return st.mine.map((m) => ({ id: m.id, cat: "mine" as const, text: m.text, kind: m.kind }));
  if (pick === "journal") return journalItems(st);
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

/** 감사 일기를 날짜별로 — 최근 날부터. 이름: 오늘 · 어제 · 12월 3일 (수) */
export function journalGroups(journal: AffirmJournalEntry[], today: string): { day: string; label: string; entries: AffirmJournalEntry[] }[] {
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
  const toUtc = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  const map = new Map<string, AffirmJournalEntry[]>();
  for (const j of journal) map.set(j.day, [...(map.get(j.day) ?? []), j]);
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([day, entries]) => {
      const diff = DAY_RE.test(today) ? Math.round((toUtc(today) - toUtc(day)) / 86_400_000) : -1;
      const dt = new Date(toUtc(day));
      const label = diff === 0 ? "오늘" : diff === 1 ? "어제" : `${dt.getUTCMonth() + 1}월 ${dt.getUTCDate()}일 (${WEEK[dt.getUTCDay()]})`;
      return { day, label, entries };
    });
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
    onSuccess: (st) => {
      qc.setQueryData(AFFIRM_KEY, st);
      reloadAffirmWidget(); // 아이폰 앱 위젯도 새로 (웹에서는 아무것도 안 함)
    },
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

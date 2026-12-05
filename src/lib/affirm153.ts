/**
 * 🌅 153 확언 — 예씨(Yessi)처럼 (2026-12-05 대표님 「예씨처럼 … 마이복서 153에 예씨의 모든 기능 삽입하자」 → 1단계 전부 · 알림 하루 3번 기본 꺼짐)
 *
 *   예씨 = 잠금화면 확언 앱. 마이복서153 은 웹 앱이라 잠금화면을 직접 바꿀 수 없어서 같은 효과를 이렇게 낸다.
 *     · 153마인드셋 「확언」 칸(components/mindset/AffirmSection) — 오늘의 확언 · 카테고리 · 즐겨찾기 · 숨기기 · 나만의 확언
 *     · 확언 알림 — 아침 7:30 · 점심 12:30 · 밤 9:00 휴대폰 알림 → 잠금화면에 뜬다(DB 크론 affirm_push_slot)
 *     · 잠금화면 배경 만들기(lib/affirmWallpaper) · 1분 미니 명상(아래 affirmMindSession) · 홈 「오늘의 확언」 한 줄
 *   글(100개)은 DB affirm_items 가 정본 — 화면 · 알림이 같은 글을 쓴다. 오늘의 확언도 서버가 고른다(_affirm_pick · 아침 알림과 같은 글).
 *   DB: supabase/migrations/20261206005628_affirm153.sql
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { MindSession } from "@/features/myboxer-visualization/visualizationContent";

export type AffirmCat = "confidence" | "steady" | "diet" | "mental" | "thanks";
export const AFFIRM_CATS: readonly AffirmCat[] = ["confidence", "steady", "diet", "mental", "thanks"];
export const AFFIRM_CAT_LABEL: Record<AffirmCat | "mine", string> = {
  confidence: "자신감",
  steady: "꾸준함",
  diet: "다이어트",
  mental: "멘탈",
  thanks: "감사",
  mine: "나만의 확언",
};

/** 알림 칸 — DB affirm_push_slot 크론과 같은 시간 (KST) */
export const AFFIRM_SLOTS: readonly { slot: 1 | 2 | 3; label: string; time: string }[] = [
  { slot: 1, label: "아침", time: "7:30" },
  { slot: 2, label: "점심", time: "12:30" },
  { slot: 3, label: "밤", time: "9:00" },
];

/** 알림 제목 — 알림함 목록에서는 이 제목을 뺀다(hooks/useNotifications · 하루 세 번 쌓이지 않게) */
export const AFFIRM_PUSH_TITLE = "오늘의 확언";
export const AFFIRM_KEY = ["affirm153"] as const;
export const AFFIRM_MINE_MAX = 20;
export const AFFIRM_MINE_LEN = 60;

export interface AffirmItem {
  id: string;
  cat: AffirmCat | "mine";
  text: string;
}

export interface AffirmState {
  day: string;
  items: AffirmItem[];
  settings: { push_on: boolean; slots: number[]; cats: AffirmCat[] };
  favs: string[];
  hidden: string[];
  mine: { id: string; text: string }[];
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
    .map((x) => ({ id: x.id as string, text: x.text as string }));
  const t = o.today as Record<string, unknown> | null | undefined;
  const cats = strList(s.cats).filter((c): c is AffirmCat => AFFIRM_CATS.includes(c as AffirmCat));
  return {
    day: typeof o.day === "string" ? o.day : "",
    items,
    settings: {
      push_on: s.push_on === true,
      slots: (Array.isArray(s.slots) ? s.slots : []).map(Number).filter((n) => n >= 1 && n <= 3),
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
    ...st.mine.map((m) => ({ id: m.id, cat: "mine" as const, text: m.text })),
  ];
  const t = st.today;
  if (!t) return list;
  return [t, ...list.filter((i) => i.id !== t.id)];
}

/** 「다른 확언」 — 지금 것 다음 (끝이면 처음) */
export function nextAffirm(list: AffirmItem[], currentId: string | null): AffirmItem | null {
  if (!list.length) return null;
  const i = list.findIndex((x) => x.id === currentId);
  return list[(i + 1) % list.length];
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
  | { kind: "settings"; push_on: boolean; slots: number[]; cats: AffirmCat[] }
  | { kind: "mark"; item: string; mark: "fav" | "hide" | "none" }
  | { kind: "mineAdd"; text: string }
  | { kind: "mineRemove"; id: string };

/** 바꾸기 — 모든 함수가 새 상태를 돌려준다 */
export function useAffirmAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: AffirmAction): Promise<AffirmState> => {
      const call =
        a.kind === "settings"
          ? rpc("affirm_save_settings", { p_push_on: a.push_on, p_slots: a.slots, p_cats: a.cats })
          : a.kind === "mark"
            ? rpc("affirm_mark", { p_item: a.item, p_kind: a.mark })
            : a.kind === "mineAdd"
              ? rpc("affirm_mine_add", { p_text: a.text })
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

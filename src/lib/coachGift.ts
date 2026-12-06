/**
 * 🎁 코치 칭찬 선물 — 화면 없는 계산 · 글 (2026-12-06 대표님 「추천대로 진행」 · 캐릭터 업그레이드 1단계)
 *
 * 수업 중 잘한 회원에게 코치님이 칭호를 선물하면 회원 앱에 알림이 간다.
 *   · 선물 = 살 수 없는 칭호 6개(characterCustomizationData COACH_GIFT_TITLES · 서버 _coach_gift_keys()와 같은 목록)
 *   · 코치님 1명 하루 5번 · 회원 1명은 하루 1번만 받는다(코치님 누구에게서든) · 오늘 그 지점에 온 회원만
 *   · 판정은 모두 서버(coach_gift_today · coach_gift_send) — 여기서는 모양 · 말 · 미리 보기 예시만.
 * 문서: docs/features/78-캐릭터-1단계.md
 */

/** 서버 _coach_gift_keys() 와 같은 순서 · 같은 키 */
export const COACH_GIFT_KEYS = ["gift_mvp", "gift_coach_pick", "gift_steady", "gift_form", "gift_grit", "gift_rocket"] as const;
export type CoachGiftKey = (typeof COACH_GIFT_KEYS)[number];

/** 코치님 1명이 하루에 줄 수 있는 선물 수 (서버 coach_gift_send 와 같은 값) */
export const COACH_GIFT_DAILY = 5;
/** 칭찬 한마디 최대 글자 */
export const COACH_GIFT_NOTE_MAX = 40;

export interface CoachGiftMember {
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** 오늘 이미 선물을 받았나 (누구에게서든) */
  giftedToday: boolean;
  /** 이미 가진 선물 칭호 키 */
  owned: string[];
  /** 오늘 들어온 시각 ISO */
  at: string | null;
}

export interface CoachGiftToday {
  ok: boolean;
  error: string | null;
  branch: string | null;
  limit: number;
  left: number;
  members: CoachGiftMember[];
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** coach_gift_today 결과 → 화면 모양 (모르는 값은 버린다) */
export function normalizeCoachGiftToday(raw: unknown): CoachGiftToday {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const ok = o.ok === true;
  const list = Array.isArray(o.members) ? o.members : [];
  const members: CoachGiftMember[] = [];
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    const r = m as Record<string, unknown>;
    const userId = str(r.user_id);
    if (!userId) continue;
    members.push({
      userId,
      name: str(r.name) ?? "회원",
      avatarUrl: str(r.avatar_url),
      giftedToday: r.gifted === true,
      owned: Array.isArray(r.owned) ? r.owned.filter((k): k is string => typeof k === "string") : [],
      at: str(r.at),
    });
  }
  const limit = num(o.limit, COACH_GIFT_DAILY);
  return {
    ok,
    error: ok ? null : str(o.error) ?? "unknown",
    branch: str(o.branch),
    limit,
    left: Math.max(0, Math.min(limit, num(o.left, 0))),
    members,
  };
}

/** 이 회원에게 아직 줄 수 있는 선물 키 */
export function giftableKeys(m: Pick<CoachGiftMember, "owned">): CoachGiftKey[] {
  const owned = new Set(m.owned);
  return COACH_GIFT_KEYS.filter((k) => !owned.has(k));
}

/** 회원 줄의 상태 한 줄 */
export function memberGiftState(m: CoachGiftMember): { can: boolean; text: string } {
  if (m.giftedToday) return { can: false, text: "오늘 칭찬 받았어요" };
  if (giftableKeys(m).length === 0) return { can: false, text: "선물 칭호를 모두 받았어요" };
  return { can: true, text: "칭찬 선물 주기" };
}

/** 서버 오류 → 코치님께 보일 말 */
export function coachGiftErrorText(code: string | null | undefined): string {
  switch (code) {
    case "not_staff":
      return "코치님 · 지점장님만 선물할 수 있어요";
    case "coach_limit":
      return `오늘 선물 ${COACH_GIFT_DAILY}번을 다 썼어요 · 내일 다시 줄 수 있어요`;
    case "member_today":
      return "이 회원님은 오늘 이미 칭찬 선물을 받았어요";
    case "already_owned":
      return "이미 가진 칭호예요 · 다른 칭호를 골라 주세요";
    case "not_here_today":
      return "오늘 이 지점에 온 회원님에게만 줄 수 있어요";
    case "staff_member":
      return "코치님 · 운영진에게는 선물할 수 없어요";
    case "unknown_item":
      return "선물 칭호를 다시 골라 주세요";
    case "no_branch":
      return "지점을 먼저 골라 주세요";
    default:
      return "선물을 보내지 못했어요 · 잠시 뒤 다시 해 주세요";
  }
}

/** 칭찬 한마디 정리 — 앞뒤 빈칸 · 줄바꿈을 지우고 최대 글자로 */
export function cleanGiftNote(note: string): string {
  return note.replace(/\s+/g, " ").trim().slice(0, COACH_GIFT_NOTE_MAX);
}

/** 미리 보기(?demo=1) 예시 — DB 와 무관 */
export const COACH_GIFT_DEMO: CoachGiftToday = {
  ok: true,
  error: null,
  branch: "153복싱짐 선릉역점",
  limit: COACH_GIFT_DAILY,
  left: 4,
  members: [
    { userId: "demo-1", name: "김하늘", avatarUrl: null, giftedToday: false, owned: [], at: null },
    { userId: "demo-2", name: "이준호", avatarUrl: null, giftedToday: true, owned: ["gift_mvp"], at: null },
    { userId: "demo-3", name: "박서연", avatarUrl: null, giftedToday: false, owned: ["gift_steady", "gift_form"], at: null },
    { userId: "demo-4", name: "최민재", avatarUrl: null, giftedToday: false, owned: [], at: null },
  ],
};

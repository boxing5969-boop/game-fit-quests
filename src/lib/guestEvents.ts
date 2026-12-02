/**
 * 🥊 하루 행사 안내 팝업 — 고르기 · 기억 칸 (2026-12-02 대표님 「서민재 선수 … 홍보 문자가 아닌 정보성 문자로 마이복서 153 팝업으로 만들고」)
 *   글은 data/guestEvents.ts · 그리기는 components/notices/GuestEventPopup.tsx. 서버 호출 없음(앱과 함께 배포).
 */
import { GUEST_EVENTS } from "@/data/guestEvents";
import { kstDateOf } from "@/lib/goodsPreorder";

export interface GuestEvent {
  /** 'YYYYMMDD-짧은-이름' — 한 번 정하면 바꾸지 않는다(오늘 하루 보지 않기 기준) */
  id: string;
  /** 보여 줄 지점(정식 이름) */
  branches: readonly string[];
  /** 이때부터 띄운다(ISO · 한국 시각 +09:00) */
  showFrom: string;
  /** 이때가 지나면 안 띄운다 = 행사가 끝나는 시각 */
  showUntil: string;
  chip: string;
  /** 머리 그림 — 선수 이름(큰 글자) · 사진(사용 허락받은 것만 · 없으면 메달 엠블럼) */
  heroName: string;
  heroLine: string;
  photo?: string;
  title: string;
  lead: string;
  /** 일시 · 장소 · 내용 */
  facts: readonly { label: string; value: string }[];
  /** 약력 — 기사로 확인한 것만 */
  profileTitle: string;
  profile: readonly string[];
  foot: string;
}

/** 지금 이 회원에게 띄울 행사(없으면 null) — 지점 · 시각이 맞는 첫 번째 */
export function guestEventFor(
  branch: string | null | undefined,
  now: Date | number = Date.now(),
  list: readonly GuestEvent[] = GUEST_EVENTS,
): GuestEvent | null {
  const name = branch?.trim();
  if (!name) return null;
  const t = typeof now === "number" ? now : now.getTime();
  return list.find((e) => e.branches.includes(name) && Date.parse(e.showFrom) <= t && t < Date.parse(e.showUntil)) ?? null;
}

export const guestEventTodayKey = (id: string, userId: string, now: Date | number = Date.now()): string =>
  `153event:popup:${id}:${userId}:${kstDateOf(now)}`;
export const guestEventSessionKey = (id: string, userId: string): string => `153event:popup:${id}:${userId}:closed`;

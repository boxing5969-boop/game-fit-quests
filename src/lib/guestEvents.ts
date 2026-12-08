/**
 * 🥊 하루 행사 안내 팝업 — 고르기 · 기억 칸 (2026-12-02 대표님 「서민재 선수 … 홍보 문자가 아닌 정보성 문자로 마이복서 153 팝업으로 만들고」)
 *   글은 data/guestEvents.ts · 그리기는 components/notices/GuestEventPopup.tsx. 서버 호출 없음(앱과 함께 배포).
 *   2026-12-08 대표님 「코치님들 계정과 모든 회원님들 계정에 팝업 뜨게 만들자」 — 대회 참가 신청(kind 'entry')도 같은 팝업으로.
 *   지금 맞는 행사가 여럿이면 차례로 뜬다(하나를 닫으면 다음 것 · guestEventsFor).
 */
import { GUEST_EVENTS } from "@/data/guestEvents";
import { kstDateOf } from "@/lib/goodsPreorder";

export interface GuestEvent {
  /** 'YYYYMMDD-짧은-이름' — 한 번 정하면 바꾸지 않는다(오늘 하루 보지 않기 기준) */
  id: string;
  /** 'guest'(선수 방문 · 기본) · 'entry'(대회 참가 신청 — 머리 띠에 대회 이름 · 신청 단추) */
  kind?: "guest" | "entry";
  /** entry — 신청 페이지 slug. 그 페이지에서 신청을 마친 기기는 다시 띄우지 않는다(eventAppliedKey) */
  slug?: string;
  /** entry — 신청 단추(같은 탭에서 정적 신청 페이지로 · leaveApp) */
  cta?: { label: string; href: string };
  /** 보여 줄 지점(정식 이름) */
  branches: readonly string[];
  /** 이때부터 띄운다(ISO · 한국 시각 +09:00) */
  showFrom: string;
  /** 이때가 지나면 안 띄운다 = 행사가 끝나는 시각 */
  showUntil: string;
  chip: string;
  /** 머리 그림 — 선수 이름(큰 글자) · 사진(사용 허락받은 것만 · 없으면 메달 엠블럼) · entry 는 대회 이름 · 한 줄 */
  heroName: string;
  heroLine: string;
  photo?: string;
  title: string;
  lead: string;
  /** 일시 · 장소 · 내용 */
  facts: readonly { label: string; value: string }[];
  /** 약력 — 기사로 확인한 것만 · entry 는 참가 제외 대상(요강 그대로) */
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

/** 지금 이 회원에게 띄울 행사 모두(목록 순서대로 · 하나씩 차례로 띄운다) */
export function guestEventsFor(
  branch: string | null | undefined,
  now: Date | number = Date.now(),
  list: readonly GuestEvent[] = GUEST_EVENTS,
): GuestEvent[] {
  const name = branch?.trim();
  if (!name) return [];
  const t = typeof now === "number" ? now : now.getTime();
  return list.filter((e) => e.branches.includes(name) && Date.parse(e.showFrom) <= t && t < Date.parse(e.showUntil));
}

/** 신청 페이지(public/events/<slug>/index.html)가 신청을 마치면 이 기기에 남기는 칸 — 같은 주소라 앱이 읽는다 */
export const eventAppliedKey = (slug: string): string => `153event:applied:${slug}`;

export const guestEventTodayKey = (id: string, userId: string, now: Date | number = Date.now()): string =>
  `153event:popup:${id}:${userId}:${kstDateOf(now)}`;
export const guestEventSessionKey = (id: string, userId: string): string => `153event:popup:${id}:${userId}:closed`;

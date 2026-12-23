/**
 * 라이브보드 TV 2번 「체육관 공지사항」 탭 — 시간표 · 고르기 (2026-11-26 대표님 「우리 런칭이벤트 했던 사이니지 모니터에 체육관 공지사항
 * 탭하나 만들자 … 샤워실 최신형 린나이 대용량보일러 업그레이드를 통해 온수 끊김 문제 해결 · 회원님들이 사용하면 좋을 마이복서 153 기능
 * 공지사항은 총 3개정도만 돌아가게 만들자」 · 작업판 `myboxer:tv`)
 *
 * TV 2번 왼쪽 큰 칸(런칭 이벤트가 끝난 뒤)은 두 탭을 1분씩 번갈아 보여 준다 — 시계 기준(TV 를 껐다 켜도 · 여러 대여도 같은 화면):
 *   짝수 분 = 「마이복서153」(가치 전달 장면 하나 · 장면은 두 분에 하나씩 넘어간다) · 홀수 분 = 「체육관 공지사항」.
 *   공지 탭 1분 안에서 공지가 차례로 넘어간다(5장이면 12초씩 · 4장이면 15초씩). 한 지점에 5장까지(그 뒤는 잘린다 · 11/26 BOXRAW 소식으로 4 → 5).
 *   그 지점 공지가 없으면(다른 지점 · 기간이 끝남) 예전 그대로 가치 전달만 1분마다.
 * 글은 src/data/gymNotices.ts 한 곳 — 이 파일은 고르기 · 시간 계산만.
 */
import { GYM_NOTICES } from "@/data/gymNotices";
import { APP_ORIGIN } from "@/lib/appValueReel";

/** 탭 한 번 = 1분 (가치 전달 장면 한 장과 같은 길이) */
export const NOTICE_TAB_MS = 60_000;
/** 공지 탭에 한 번에 도는 공지 수 상한 — 12초 아래로 줄지 않게(2026-11-26 BOXRAW 소식을 더해 4 → 5 · 사이니지 한 장 읽기 7~8초) */
export const NOTICE_MAX = 5;
/** 행사 말고 목록에 둘 공지 수 — 5장이 넘으면 분마다 이어서 돈다(tv2TurnAt round · 2026-12-24 실전 기술을 더해도 다른 공지가 빠지지 않게) */
export const NOTICE_LIST_MAX = 7;

/** 공지 안에서 나타나는 차례(공지 시작부터 ms) — 15초 공지라 3초 안에 다 보인다(나타날 때 페이드 한 번씩 · 그 뒤엔 그대로) */
export const NOTICE_BEATS = {
  answer: 500,
  visual: 800,
  proofs: [1_200, 1_600, 2_000] as const,
  ease: 2_500,
  qr: 2_900,
} as const;

/** 오른쪽 그림 — 공지마다 다른 틀(글은 데이터 파일에 · 그리기는 GymNoticeBoard) */
export type GymNoticeVisual =
  /** 샤워실 — 보일러 제품 사진(정적 파일 · 흰 판 위) + 알약 한 줄 (2026-12-02 대표님 「불모양 이모티콘 대신 린나이 보일러 이미지」) */
  | { kind: "shower"; status: string; photo: string; photoAlt: string; photoNote?: string }
  | { kind: "style"; title: string; bars: readonly { label: string; value: number }[]; foot: string }
  | { kind: "timer"; preset: string; clock: string; round: string; rounds: number; sub: string }
  /** 실전 기술 — 최근 영상 한 편을 소리 없이 튼다(data/realTech.ts · 2026-12-24) */
  | { kind: "tech"; badge: string }
  | { kind: "pass"; nowLabel: string; nowSub: string; nextLabel: string; nextSub: string }
  /** 제휴 브랜드 — 흰 칸 위 로고(정적 파일) + 알약 한 줄 + 제품 사진 두 장(photos · 2026-12-22 TV 2번 새 판) · sub = 지점 한 줄(예전 판) */
  | { kind: "brand"; logo: string; logoAlt: string; badge: string; sub: string; photos?: readonly string[] }
  /** 하루 행사(선수 방문 · 대회 · 휴무) — 알약 · 큰 날짜 · 시간 · 장소 한 줄 · 사진이 없으면 3D 아이콘(icon — 153 입체 아이콘 이름 · 없으면 메달)
   *  art "christmas" = 금박 「Merry Christmas」 + 백화점 트리(icon 은 트리 아래 선물) — 2026-12-23 대표님 「메리크리스마스 버전으로」 */
  | { kind: "event"; badge: string; date: string; time: string; sub: string; name: string; photo?: string; photoAlt?: string; icon?: string; art?: "christmas" };

/** TV 2번 포스터 오른쪽 칸 색 — 없으면 공지 종류로 정한다(행사 금 · 샤워실 크림 · 브랜드 흰 · 성향 민트 · 타이머 산호 · 수강권 파랑) */
export type GymNoticeTone = "gold" | "coral" | "mint" | "blue" | "white" | "cream";

export interface GymNotice {
  /** 'YYYYMMDD-짧은-이름' — 한 번 정하면 바꾸지 않는다 */
  id: string;
  /** 보여 줄 지점(정식 이름) */
  branches: readonly string[];
  /** 'YYYY-MM-DD' 부터 (없으면 바로) */
  from?: string;
  /** 'YYYY-MM-DD' 까지 (없으면 내릴 때까지) */
  until?: string;
  /** 머리 칩 — 짧게 */
  tag: string;
  /** 1줄: 언제 · 어떤 상황 */
  kicker: string;
  /** 2줄 제목 — 둘째 줄을 민트로 칠한다 */
  hook: readonly [string, string];
  /** 답 한 줄 */
  answer: string;
  /** 내용 세 줄 */
  proofs: readonly string[];
  /** 의심 해소 · 맺는 한 줄 */
  ease: string;
  visual: GymNoticeVisual;
  /** 칸 색을 따로 정할 때(예: 휴무 안내 = 산호 — 대회 카드 금색과 나란히 나오지 않게) */
  tone?: GymNoticeTone;
  /** 다른 공지 N개마다 한 번씩 다시 나오기(행사 공지 · 2026-12-02 대표님 「서민재 선수 공지를 광고 2개마다 1번씩」) — 한 지점에 하나만 */
  repeatEvery?: number;
  /** QR 하나 — 앱 화면 경로('/…') 또는 제휴 공식몰 주소('https://…' 그대로 · BOXRAW 전용 링크) · 체육관 소식(샤워실 등)은 없음 */
  qr?: { path: string; caption: readonly [string, string] };
}

/** 오늘 이 지점 TV 에 돌릴 공지 — 지점 · 기간이 맞는 것만, 적은 차례대로 7장까지(한 분에 5장씩 이어서).
 *  `repeatEvery` 공지(행사)가 있으면 상한은 나머지 공지에만 걸고, 순서는 [행사, 공지, 공지, 행사, 공지, 공지, …]
 *  (마지막 묶음이 모자라면 그대로 — 다음 바퀴가 이어서 돈다). 한 분에 5장씩 · 분이 바뀌어도 순서는 이어진다(tv2TurnAt). */
export function gymNoticesFor(
  branch: string | null | undefined,
  today: string,
  list: readonly GymNotice[] = GYM_NOTICES,
): GymNotice[] {
  const name = branch?.trim();
  if (!name) return [];
  const live = list.filter((n) => n.branches.includes(name) && (!n.from || n.from <= today) && (!n.until || today <= n.until));
  const feat = live.find((n) => (n.repeatEvery ?? 0) > 0);
  if (!feat) return live.slice(0, NOTICE_LIST_MAX);
  const rest = live.filter((n) => n !== feat).slice(0, NOTICE_LIST_MAX);
  if (rest.length === 0) return [feat];
  const every = Math.max(1, Math.floor(feat.repeatEvery!));
  const seq: GymNotice[] = [];
  for (let i = 0; i < rest.length; i += every) seq.push(feat, ...rest.slice(i, i + every));
  return seq;
}

/** 지금 TV 2번 왼쪽 칸이 보여 줄 것 */
export type Tv2Turn =
  | { tab: "value"; round: number }
  | { tab: "notice"; index: number; startedAt: number; ms: number };

export function tv2TurnAt(nowMs: number, count: number): Tv2Turn {
  const t = Math.max(0, nowMs);
  const minute = Math.floor(t / NOTICE_TAB_MS);
  if (count <= 0) return { tab: "value", round: minute };
  if (minute % 2 === 0) return { tab: "value", round: minute / 2 };
  const n = Math.min(count, NOTICE_MAX);
  const ms = NOTICE_TAB_MS / n;
  const offset = t % NOTICE_TAB_MS;
  const slot = Math.min(n - 1, Math.floor(offset / ms));
  // 공지가 5장보다 많으면(행사 공지가 끼어 순서가 길어짐) 분마다 이어서 — 지난 공지 분까지 본 장 수만큼 앞으로
  const round = (minute - 1) / 2;
  const index = (round * n + slot) % count;
  return { tab: "notice", index, startedAt: t - offset + slot * ms, ms };
}

/** 다음에 화면이 바뀔 때까지 남은 ms — 분이 바뀔 때 · 공지가 넘어갈 때 */
export function msToNextTurn(nowMs: number, count: number): number {
  const t = Math.max(0, nowMs);
  const toMinute = NOTICE_TAB_MS - (t % NOTICE_TAB_MS);
  const turn = tv2TurnAt(t, count);
  if (turn.tab === "value") return toMinute;
  return Math.max(1, Math.min(toMinute, turn.startedAt + turn.ms - t));
}

/** QR 주소 — 앱 화면은 어느 화면에서 왔는지 끝에 표시 · 바깥 주소(https://)는 글자 그대로(전용 링크의 추적 값을 건드리지 않는다) */
export const noticeQrUrl = (path: string): string =>
  path.startsWith("https://") ? path : `${APP_ORIGIN}${path}${path.includes("?") ? "&" : "?"}from=tv-notice`;

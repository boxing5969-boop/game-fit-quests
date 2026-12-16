/**
 * 🥊 153 × 복스로우 코치 지원 — 153운영본부 칸이 쓰는 순수 로직 (2026-12-16 · 문서 92)
 *
 *   대표님 「앞으로 복스로우 코치님들 협찬할때마다 이링크로 할수있도록 마이복서 153에 코치진들만 보이는 메뉴 하나 만들자. 운영본부 탭에」
 *   서버 boxraw_staff_entry() 의 답을 받아 칸에 무엇을 보일지 정한다(서버 · 화면 없이 시험한다 — boxrawCoach.test.ts).
 *   - 내 지점이 지금 회차에 있으면 「옷 고르기」 = 로그인 없는 코치 페이지 /boxraw/?b=<지점 키>
 *   - 대표님 · 관리자 · 그 지점 지점장은 「현황판」 = /boxraw/?admin=1 (같은 주소의 마이복서153 로그인으로 열린다)
 *   - 둘 다 없으면(회차에 없는 지점 · 코치진 아님) 칸을 그리지 않는다.
 *   회차가 바뀌어도 지점 링크는 그대로 — 다음 협찬 때 현황판 「새 회차 열기」만 누르면 이 칸이 새 회차로 바뀐다.
 */

export interface BoxrawRoundLite {
  slug: string;
  title: string;
  perCoach: number;
  closesAt: string | null;
}

export interface BoxrawStaffEntry {
  round: BoxrawRoundLite | null;
  /** 받는 중(열림 + 마감 전) */
  open: boolean;
  branch: string | null;
  hq: boolean;
  board: boolean;
  links: Array<{ branch: string; key: string }>;
}

export interface BoxrawEntryView {
  /** 내 지점 링크 — 「옷 고르기」 */
  coachPath: string | null;
  /** 현황판 */
  boardPath: string | null;
  title: string;
  sub: string;
  chip: "받는 중" | "마감";
}

export const BOXRAW_PAGE = "/boxraw/";
export const BOXRAW_BOARD_PATH = `${BOXRAW_PAGE}?admin=1&from=app`;

const KEY_RE = /^[a-z]{2}-[a-z0-9]{8,16}$/;

/** 「153복싱짐 선릉역점」 → 「선릉역점」 */
export const shortBranch = (b: string | null | undefined): string => String(b ?? "").replace(/^153복싱짐\s*/, "").trim();

/** 200000 → 「20만 원」 · 150000 → 「15만 원」 · 125000 → 「12만 5천 원」 */
export function boxrawManwon(n: number): string {
  const v = Math.max(0, Math.round(n || 0));
  const man = Math.floor(v / 10000);
  const rest = v % 10000;
  if (man === 0) return `${v.toLocaleString("ko-KR")}원`;
  if (rest === 0) return `${man.toLocaleString("ko-KR")}만 원`;
  if (rest % 1000 === 0) return `${man.toLocaleString("ko-KR")}만 ${rest / 1000}천 원`;
  return `${v.toLocaleString("ko-KR")}원`;
}

/** 「12월 31일까지」 — 한국 날짜 */
function kstUntil(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일까지`;
}

export const boxrawCoachPath = (key: string): string => `${BOXRAW_PAGE}?b=${encodeURIComponent(key)}&from=app`;

/** 서버 답 → 칸 자료. 모양이 맞지 않으면 null(칸을 그리지 않는다) */
export function parseBoxrawEntry(raw: unknown): BoxrawStaffEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  if (d.ok !== true) return null;
  const r = d.round && typeof d.round === "object" ? (d.round as Record<string, unknown>) : null;
  const round: BoxrawRoundLite | null =
    r && typeof r.slug === "string" && typeof r.title === "string"
      ? {
          slug: r.slug,
          title: r.title,
          perCoach: Number(r.per_coach) || 0,
          closesAt: typeof r.closes_at === "string" ? r.closes_at : null,
        }
      : null;
  const links = Array.isArray(d.links)
    ? d.links.flatMap((l) => {
        const x = (l ?? {}) as Record<string, unknown>;
        return typeof x.branch === "string" && typeof x.key === "string" && KEY_RE.test(x.key) ? [{ branch: x.branch, key: x.key }] : [];
      })
    : [];
  return {
    round,
    open: d.open === true && !!round,
    branch: typeof d.branch === "string" ? d.branch : null,
    hq: d.hq === true,
    board: d.board === true,
    links,
  };
}

/** 돈 · 날짜가 줄 끝에서 갈라지지 않게(「20만」 / 「원」) — 칸 안 띄어쓰기를 붙은 공백으로 */
const keep = (t: string): string => t.replace(/ /g, "\u00a0");

/** 칸에 무엇을 보일지 — 열 것이 없으면 null. 제목 = 회차 이름(대표님이 현황판에서 정한 그대로) */
export function boxrawEntryView(e: BoxrawStaffEntry | null): BoxrawEntryView | null {
  if (!e) return null;
  const own = e.branch ? e.links.find((l) => l.branch === e.branch) : undefined;
  const coachPath = own ? boxrawCoachPath(own.key) : null;
  const boardPath = e.board ? BOXRAW_BOARD_PATH : null;
  if (!coachPath && !boardPath) return null;
  if (!e.round) {
    return { coachPath: null, boardPath, title: "복스로우 코치 지원", sub: "받는 회차가 없어요 · 다음 협찬 때 현황판에서 새 회차를 열어요", chip: "마감" };
  }
  const bits: string[] = [];
  if (e.open) {
    if (e.round.perCoach > 0) bits.push(keep(`1인 ${boxrawManwon(e.round.perCoach)}`));
    if (e.round.closesAt) bits.push(keep(kstUntil(e.round.closesAt)));
    bits.push(coachPath ? "고르고 보내면 주문은 대표님이 해요" : "코치님 목록 · 장바구니 현황");
  } else {
    bits.push("받기 마감");
    bits.push(coachPath ? "보낸 목록은 볼 수 있어요" : "다음 협찬 때 현황판에서 새 회차를 열어요");
  }
  return { coachPath, boardPath, title: e.round.title, sub: bits.join(" · "), chip: e.open ? "받는 중" : "마감" };
}

/** 예시(?boxrawdemo=coach|manager|hq) — 서버를 부르지 않는 칸 확인용 */
export function boxrawDemoEntry(who: "coach" | "manager" | "hq"): BoxrawStaffEntry {
  const round: BoxrawRoundLite = { slug: "2026-12", title: "2026년 12월 코치 지원", perCoach: 200000, closesAt: null };
  const sl = { branch: "153복싱짐 선릉역점", key: "sl-00000000" };
  const ys = { branch: "153복싱짐 역삼점", key: "ys-00000000" };
  if (who === "hq") return { round, open: true, branch: "153본사", hq: true, board: true, links: [sl, ys] };
  return { round, open: true, branch: sl.branch, hq: false, board: who === "manager", links: [sl] };
}

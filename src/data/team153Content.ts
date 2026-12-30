/**
 * 🥊 153 대표선수단 — 준비물 · 일정 글 (2026-12-10 · 문서 86). 홈 카드도 읽는 가벼운 글만 여기 —
 * 필승 가이드 · 대회 안내처럼 긴 글은 data/team153Guide.ts(대표선수단 화면에서만 받는다).
 *   사실은 대회 공문(구글 문서 1KClphN6rzU3tea1b4OkwizKS5KJuRv-cwN7TFOCPbz8)과 153 결정만 쓴다.
 *   준비물 (14:08 대표님): 「복싱화는 구매하라고는 하지만 없으면 운동할때 신는 운동화도 가능」 ·
 *   「여성 가슴보호대도. 남성 낭심 보호캡도 공용으로 복싱짐이 준비」 · 「유니폼만 준비하는데 … 어디서 구매하면 되는지」 ·
 *   「153은 물품 구매를 통해 어떤 이익도 없음을 명시」 · 「체육관 도매가로 제공 153대표선수들에게는」.
 *   헤드기어 (16:36 대표님): 「헤드기어도 대회측이 준비도 해주고 개인용을 사용해도되는걸로알고있는데」 → 대회에서 줘요 · 내 것도 돼요.
 *   (공문은 헤드기어를 개인 지참 용품 줄에 적었다 — 다르면 이 칸 who · note 만 바꾼다.)
 */
import type { GearItemId, GearState } from "@/lib/team153";

export interface GearItem {
  id: GearItemId;
  name: string;
  /** me 내가 준비 · nice 있으면 좋아요 · gym 체육관 공용 · event 대회에서 줘요 */
  who: "me" | "nice" | "gym" | "event";
  note: string;
  /** 이 성별만 보인다(모르면 둘 다) */
  gender?: "m" | "f";
  link?: { to: string; label: string };
  /** 고를 수 있는 상태 — 없으면 체크 없이 안내만 */
  states?: readonly GearState[];
  /** 153에 맡길 때 메모 칸 안내 */
  noteHint?: string;
}

export const TEAM153_GEAR: readonly GearItem[] = [
  {
    id: "uniform",
    name: "유니폼",
    who: "me",
    note: "새로 준비할 건 이것 하나예요 · 민소매 상의와 트렁크",
    states: ["have", "market", "buy"],
    noteHint: "예) 상의 L · 트렁크 M",
  },
  {
    id: "mouthguard",
    name: "마우스피스",
    who: "me",
    note: "입에 넣는 거라 함께 쓸 수 없어요 · 내 것으로",
    states: ["have", "market", "buy"],
    noteHint: "예) 성인",
  },
  {
    id: "handwrap",
    name: "핸드랩",
    who: "me",
    note: "평소 쓰는 규격 붕대면 돼요",
    link: { to: "/handwrap", label: "감는 법" },
    states: ["have", "market", "buy"],
    noteHint: "예) 3.5m 검정",
  },
  {
    id: "idcard",
    name: "신분증",
    who: "me",
    note: "계체 때 꼭 필요해요 · 주민등록증 · 여권 · 운전면허증",
    states: ["have"],
  },
  {
    id: "shoes",
    name: "복싱화",
    who: "nice",
    note: "사서 신는 걸 권해요 · 없으면 운동할 때 신는 운동화도 괜찮아요",
    states: ["have", "skip", "market", "buy"],
    noteHint: "예) 270mm",
  },
  { id: "headgear", name: "헤드기어", who: "event", note: "내 것을 써도 돼요 · 얼굴이 열린 T자형이 좋아요" },
  { id: "groin", name: "낭심보호대", who: "gym", note: "체육관 공용을 써요", gender: "m" },
  { id: "chest", name: "가슴보호대", who: "gym", note: "체육관 공용을 써요", gender: "f" },
];

export const GEAR_STATE_LABEL: Readonly<Record<GearState, string>> = {
  have: "있어요",
  market: "153에 맡길래요",
  buy: "따로 살게요",
  skip: "운동화로 할게요",
};

/** 「대회에서 줘요」 칸의 글러브 줄 */
export const GEAR_GLOVE = { name: "글러브", note: "초등부 12온스 · 중등부 · 여성부 14온스 · 고등부 · 일반부 16온스" } as const;

/** 153은 용품으로 남기지 않는다 (14:08 대표님) */
export const TEAM153_NO_PROFIT = {
  title: "153은 용품으로 남기지 않아요",
  body: "대표선수 용품은 153이 체육관 도매가로 사서 그 값 그대로 드려요. 「153에 맡길래요」를 누르고 사이즈를 적으면 코치님이 모아서 주문하고, 받을 때 데스크에서 도매가만 내면 돼요.",
};

/** 유니폼은 어디서 사나요 */
export const UNIFORM_WHERE: readonly { title: string; body: string }[] = [
  { title: "153에 맡기기", body: "아래 유니폼 줄에서 「153에 맡길래요」를 누르고 사이즈를 적어 주세요. 체육관 도매가 그대로예요." },
  { title: "따로 사기", body: "인터넷 쇼핑몰에서 「복싱 유니폼」이나 「복싱 트렁크」로 찾으면 돼요. 민소매 상의와 트렁크를 맞춰 입으면 깔끔해요." },
  { title: "갖고 있던 것", body: "이미 있으면 그걸로 충분해요." },
];
export const UNIFORM_RULE = "대회 공문에는 유니폼 색 · 모양 규정이 따로 없어요.";

export interface ScheduleItem {
  /** YYYY-MM-DD (한국 날짜) */
  date: string;
  title: string;
  note: string;
}

/** NO KO NO WIN 일정 — 공문 + 153 팀 신청 마감(event_entry_events.closes_at) */
export const TEAM153_SCHEDULE: readonly ScheduleItem[] = [
  { date: "2027-01-03", title: "153 팀 신청 마감", note: "이날까지 신청해야 153 팀으로 함께 나가요" },
  { date: "2027-01-06", title: "대회 신청 · 환불 마감", note: "이날이 지나면 참가비를 돌려받을 수 없어요" },
  { date: "2027-01-16", title: "체급 바꾸기 마감", note: "체급은 코치님과 같이 정해요" },
  { date: "2027-01-17", title: "1차 대진표", note: "17~18일 감독자 회의에서 고쳐요" },
  { date: "2027-01-19", title: "최종 대진표", note: "이날부터 체급을 바꾸거나 취소하기 어려워요" },
  { date: "2027-01-23", title: "대회 날", note: "계체 오전 7~9시 · 경기 오전 9시부터 · 서울과학기술대학교 체육관" },
];

/** 장소 = 2026-12-11 대표님(설계서 「대표님께 받을 것」 답) · 날짜 · 시간은 코치님이 모임 공지로(2026-12-30) — 가이드(team153Guide saturday)와 같은 말 */
export const TEAM153_SATURDAY = {
  title: "토요일 특별 훈련",
  body: "출전 회원만 받는 훈련이에요. 장소는 153복싱짐 선릉역점 · 역삼점이에요. 날짜와 시간은 「우리 팀」 맨 위 모임 공지로 알려 드려요.",
};

/** 정적 신청 페이지(앱 밖 · 로그인 없이) · 달력 */
export const TEAM153_LINKS = {
  page: "/events/nokonowin",
  ics: "/events/nokonowin/nokonowin.ics",
  gcal:
    "https://calendar.google.com/calendar/render?action=TEMPLATE" +
    "&text=" +
    encodeURIComponent("NO KO NO WIN 대회 (153복싱짐)") +
    "&dates=20270122T220000Z/20270123T090000Z" +
    "&location=" +
    encodeURIComponent("서울과학기술대학교 체육관, 서울 노원구 공릉로 232") +
    "&details=" +
    encodeURIComponent(
      "계체 오전 7시~9시 · 신분증 꼭\n유니폼 · 마우스피스 · 핸드랩 · 복싱화(없으면 운동화)\n글러브 · 헤드기어는 대회에서 · 낭심 · 가슴 보호대는 체육관 공용\nhttps://myboxer153.com/team",
    ),
};

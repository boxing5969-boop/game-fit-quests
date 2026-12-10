/**
 * 🥊 153 대표선수단 2차 1단계 — 「기술」 탭 · 성장 여정 글 (2026-12-10 16:36 대표님 「1단계진행하자」 · 문서 86)
 *   출처: Claude Docs 「153 대표선수 성장 설계서」 — 시합 기술 7가지(마스터 로드 레드 리그 기술을 대회용으로 줄인 것) ·
 *   설계 원칙 「결과가 아니라 마음과 복싱 실력의 성장」 · 「상대는 지난번의 나」.
 *   사실은 대회 공문(1분 30초 2라운드 · 휴식 30초 · 헤드기어 판정)과 153 결정만. 겁주는 문구(상해보험 · 책임)는 쓰지 않는다.
 *   한글 AI 티 지우기(im-not-ai) 기준으로 썼다 — 줄표 · 이모지 · 「도장 · 결론적으로 · 벨트 · 계급」 없음(시험이 막는다).
 */

export interface MatchTechnique {
  id: string;
  name: string;
  /** 접힌 카드에 보이는 한 줄 */
  short: string;
  /** 생체에서 통하는 까닭 */
  why: string;
  /** 토요일 연습 */
  drill: string;
  /** 해냈다고 보는 기준(코치님이 눈으로 확인) */
  check: string;
}

export const TEAM153_TECH_LEAD = "1분 30초 2라운드에 맞춘 153 기술이에요. 토요일 특별 훈련에서 코치님과 하나씩 몸에 익혀요.";

export const TEAM153_TECHNIQUES: readonly MatchTechnique[] = [
  {
    id: "jab-jab-two",
    name: "잽-잽-투",
    short: "먼저, 자주 손을 내요",
    why: "경기가 1분 30초로 짧아서 먼저, 자주 손을 내는 쪽이 라운드를 가져가기 쉬워요.",
    drill: "미트 30초 × 4번",
    check: "30초에 8세트, 투 뒤 1초 안에 가드 복귀",
  },
  {
    id: "one-two-out",
    name: "원투 뒤 비켜 나기",
    short: "치고 옆으로 한 걸음",
    why: "치고 그 자리에 서 있으면 맞받아 맞아요. 옆으로 한 걸음이 첫 시합에서 가장 큰 무기예요.",
    drill: "원투 → 사이드 스텝 · 피벗 섀도 1분 × 3번",
    check: "10번 연속, 발이 꼬이지 않음",
  },
  {
    id: "guard-forward",
    name: "가드 올리고 전진",
    short: "단단한 가드로 겁 없이 들어가요",
    why: "생활체육 대회는 체력과 기세로 밀고 들어오는 쪽이 이기는 경우가 많아요. 가드가 단단하면 겁먹지 않고 들어가요.",
    drill: "약속 대련: 코치님 손을 가드로 받으며 세 걸음 전진",
    check: "30초 동안 턱이 들리지 않고 눈을 감지 않음",
  },
  {
    id: "block-return",
    name: "막고 바로 원투",
    short: "상대가 휘두른 직후 1초",
    why: "상대가 휘두른 직후 1초가 가장 비어 있어요.",
    drill: "약속 대련: 코치님 훅을 막고 바로 원투",
    check: "막은 뒤 1초 안에 원투, 10번 중 8번",
  },
  {
    id: "body-mix",
    name: "몸통 섞기",
    short: "얼굴 잽 다음 몸통 투",
    why: "헤드기어를 쓴 상대는 얼굴만 막기 쉬워요. 몸통을 맞히면 상대 가드가 내려와요.",
    drill: "미트 상하 콤비(얼굴 잽 → 몸통 투)",
    check: "허리 대신 무릎을 굽혀 낮추기, 10번 중 8번",
  },
  {
    id: "corner-out",
    name: "로프 · 코너에서 빠져나오기",
    short: "빠지는 길 하나를 몸에",
    why: "처음 나가면 몰렸을 때 몸이 굳어요. 빠지는 길 하나만 몸에 있으면 침착해져요.",
    drill: "코너 탈출: 가드 → 피벗 → 원투",
    check: "몰린 자리에서 3초 안에 링 가운데로",
  },
  {
    id: "rest-last20",
    name: "30초 휴식 · 마지막 20초",
    short: "숨 고르고, 끝까지 손을",
    why: "휴식엔 숨 고르기와 코치님 말 한마디면 충분해요. 끝까지 손을 내는 쪽이 기세를 가져가요.",
    drill: "1분 30초 × 2라운드 인터벌, 쉬는 동안 코치님 말 한마디 따라 말하기",
    check: "2라운드 마지막 20초에 연타 세 번 이상",
  },
];

export const TEAM153_TECH_NOTE =
  "헤드기어는 얼굴이 열린 T자형이 좋아요. 공문에 코보호형 · 포수형을 쓰면 판정에 일부 반영된다고 적혀 있어요.";

/** 우승자 인터뷰는 실제로 만난 사람의 말만, 본인 동의와 대표님 확인 뒤에 올린다(2단계) — 그전엔 예고 한 줄 */
export const TEAM153_INTERVIEW_SOON = {
  title: "먼저 다녀온 사람들",
  body: "생활체육 대회 입상자에게 잘 통한 기술과 첫 대회 이야기를 묻고 있어요. 인터뷰를 마치는 대로 여기에 올려요.",
};

// ── 성장 여정 ─────────────────────────────────────────────────

export const JOURNEY_COPY = {
  title: "성장 여정",
  lead: "상대는 지난번의 나예요. 대회 전에 출발선을 남겨 두면, 대회 뒤에 얼마나 컸는지 나란히 볼 수 있어요.",
  goalsTitle: "나의 목표 셋",
  goalsLead: "이기기 대신 링에서 내가 해낼 것 세 가지를 적어요",
  baseTitle: "출발선 마음 체크",
  baseLead: "지금 마음 그대로 골라요. 대회 뒤에 같은 질문을 다시 해요",
  videoTitle: "출발선 영상",
  videoLead: "첫 토요일(12/13)에 1분 30초 섀도를 찍어 두면 대회 뒤 영상과 나란히 봐요",
  pbTitle: "153 PB",
  pbLead: "기록이 있으면 그게 체력 출발선이에요. 없으면 토요일에 코치님과 한 번 재 봐요",
} as const;

/** 고를 수 있는 과정 목표 — 결과(이기기 · 입상)가 아니라 내가 해낼 것 */
export const GOAL_SUGGESTIONS: readonly string[] = [
  "2라운드 끝까지 손 내기",
  "가드 내리지 않기",
  "잽 먼저 내기",
  "코너 지시 한 번 해내기",
  "맞아도 눈 감지 않기",
  "끝나고 웃으며 인사하기",
];

export const GOAL_MAX = 3;
export const GOAL_LEN = 30;

/** 출발선 마음 체크 두 문항 — 1~5 */
export const BASE_QUESTIONS = [
  { key: "conf", label: "대회를 생각하면 자신감은", low: "낮아요", high: "높아요" },
  { key: "worry", label: "걱정은", low: "적어요", high: "많아요" },
] as const;

export const JOURNEY_LINKS = {
  video: "/missions?sparvid=mine",
  pb: "/halloffame?tab=test153",
} as const;

// ── 코치님 기술 ───────────────────────────────────────────────

export const COACH_TECH_COPY = {
  title: "코치님 기술",
  lead: "코치님마다 생체 때 쓸 기술을 하나씩 알려 줘요",
  empty: "코치님 기술이 곧 올라와요",
  formLead: "대표님이 확인하고 켜면 대표선수 모두에게 보여요. 한 사람 다섯 개까지 쓸 수 있어요.",
} as const;

export const COACH_TECH_LIMITS = { title: 30, why: 120, drill: 160, check: 120 } as const;

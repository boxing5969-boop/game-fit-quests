/**
 * 🧭 153 마음 지도 — 성향 검사 2부 (2026-12-04 대표님 「요즘 유행하는 안정형 불안형 등등 … 심리테스트 더 추가 하자」)
 *   회원(「나의 153 성향」 2부)과 코치님(성향 카드 2부)이 같은 문항을 쓴다. 문항 · 채점 · 지도 요령은 이 파일 한 곳.
 *   네 묶음 48문항(5점 척도):
 *     ① 관계 스타일(애착) 12 — 친밀감 걱정(불안) 6 · 거리 두기(회피) 6 → 안정형 · 불안형 · 회피형 · 혼란형
 *        (성인 애착 두 축 모형 Brennan · Clark · Shaver 1998 / ECR-R 를 바탕으로 운동 관계(코치 · 동료) 말로 새로 씀)
 *     ② 운동 동기 10 — 재미 · 성장 · 몸과 건강 · 사람 · 인정 (자기결정이론 Ryan & Deci · BREQ 를 바탕으로)
 *     ③ 힘들 때 반응 8 — 맞서기 · 피하기 · 멈추기 · 기대기
 *     ④ 에니어그램 18 — 9유형 × 2 (가장 높은 유형 + 옆 날개)
 *   진단이 아니다 — 지도 요령(말 거는 법 · 칭찬 · 교정 · 피할 말)으로만 쓴다. 글에 병명 · 진단 말을 쓰지 않는다.
 *   Deno(Edge Function)와 앱(src)이 같이 import 한다 — 외부 import 없음.
 */

export type PlusSection = "attach" | "motive" | "stress" | "ennea";

export interface PlusItem {
  id: string;
  sec: PlusSection;
  /** 묶음 안 갈래: attach = anx | avo, motive = fun|grow|body|people|praise, stress = fight|flight|freeze|lean, ennea = "1"~"9" */
  key: string;
  /** -1 이면 거꾸로 채점 */
  dir?: 1 | -1;
  text: string;
}

export const PLUS_SCALE = ["전혀 아니에요", "아닌 편", "반반", "그런 편", "정말 그래요"] as const;
export const PLUS_VERSION = 1;

export const PLUS_SECTIONS: { id: PlusSection; name: string; lead: string }[] = [
  { id: "attach", name: "관계 스타일", lead: "코치님 · 같이 운동하는 사람들과 지낼 때" },
  { id: "motive", name: "운동 동기", lead: "내가 운동을 계속하는 이유" },
  { id: "stress", name: "힘들 때 반응", lead: "라운드가 힘들거나 잘 안 될 때" },
  { id: "ennea", name: "나의 중심", lead: "평소의 나에 가까운 것" },
];

export const PLUS_ITEMS: PlusItem[] = [
  // ① 관계 스타일 — anx(친밀감 걱정) · avo(거리 두기)
  { id: "a1", sec: "attach", key: "anx", text: "코치님이 다른 사람을 더 챙기는 것 같으면 신경이 쓰여요" },
  { id: "a2", sec: "attach", key: "anx", text: "한동안 연락이 없으면 나를 잊은 건 아닌지 걱정돼요" },
  { id: "a3", sec: "attach", key: "anx", text: "칭찬을 못 들은 날은 내가 잘 못했나 하고 오래 생각해요" },
  { id: "a4", sec: "attach", key: "anx", text: "사람들이 나를 좋아하는지 자주 확인하고 싶어요" },
  { id: "a5", sec: "attach", key: "anx", dir: -1, text: "누가 조금 무심해도 크게 마음 쓰지 않아요" },
  { id: "a6", sec: "attach", key: "anx", text: "내가 빠지면 아무도 아쉬워하지 않을까 봐 걱정될 때가 있어요" },
  { id: "a7", sec: "attach", key: "avo", text: "가까워지는 게 부담스러워서 일부러 거리를 두는 편이에요" },
  { id: "a8", sec: "attach", key: "avo", text: "힘든 일은 남에게 말하지 않고 혼자 해결해요" },
  { id: "a9", sec: "attach", key: "avo", dir: -1, text: "도움이 필요하면 편하게 부탁하는 편이에요" },
  { id: "a10", sec: "attach", key: "avo", text: "사적인 이야기를 묻는 게 불편해요" },
  { id: "a11", sec: "attach", key: "avo", text: "누가 너무 챙겨 주면 오히려 물러서게 돼요" },
  { id: "a12", sec: "attach", key: "avo", dir: -1, text: "사람들과 가까워지는 게 편하고 좋아요" },
  // ② 운동 동기
  { id: "m1", sec: "motive", key: "fun", text: "운동하는 그 시간 자체가 즐거워서 와요" },
  { id: "m2", sec: "motive", key: "fun", text: "미트에 꽂히는 소리 · 땀나는 느낌이 좋아서 계속해요" },
  { id: "m3", sec: "motive", key: "grow", text: "어제보다 실력이 느는 걸 느낄 때 가장 신나요" },
  { id: "m4", sec: "motive", key: "grow", text: "레벨 · 기록 같은 목표가 있으면 더 열심히 해요" },
  { id: "m5", sec: "motive", key: "body", text: "살 빼기 · 체력 같은 몸의 변화가 가장 큰 이유예요" },
  { id: "m6", sec: "motive", key: "body", text: "건강을 지키려고 운동하는 거예요" },
  { id: "m7", sec: "motive", key: "people", text: "코치님 · 회원들과 같이 하는 분위기가 좋아서 와요" },
  { id: "m8", sec: "motive", key: "people", text: "아는 사람이 있으면 더 자주 오게 돼요" },
  { id: "m9", sec: "motive", key: "praise", text: "누가 알아봐 주고 칭찬해 주면 힘이 확 나요" },
  { id: "m10", sec: "motive", key: "praise", text: "달라진 모습을 남에게 보여 주고 싶어요" },
  // ③ 힘들 때 반응
  { id: "s1", sec: "stress", key: "fight", text: "힘들수록 오기가 생겨서 더 세게 해요" },
  { id: "s2", sec: "stress", key: "fight", text: "안 되는 동작은 될 때까지 붙잡고 해요" },
  { id: "s3", sec: "stress", key: "flight", text: "너무 힘들면 그날은 빨리 끝내고 싶어져요" },
  { id: "s4", sec: "stress", key: "flight", text: "잘 안 되는 운동은 슬쩍 피하게 돼요" },
  { id: "s5", sec: "stress", key: "freeze", text: "갑자기 어려운 걸 시키면 머리가 하얘져요" },
  { id: "s6", sec: "stress", key: "freeze", text: "실수하면 몸이 굳고 다음 동작이 안 나와요" },
  { id: "s7", sec: "stress", key: "lean", text: "힘들 때 옆에서 한마디 해 주면 다시 힘이 나요" },
  { id: "s8", sec: "stress", key: "lean", text: "같이 하는 사람이 있으면 힘든 것도 버틸 수 있어요" },
  // ④ 에니어그램 9유형 × 2
  { id: "e1a", sec: "ennea", key: "1", text: "동작은 정확하고 바르게 해야 마음이 편해요" },
  { id: "e1b", sec: "ennea", key: "1", text: "잘못된 건 고쳐야 직성이 풀려요" },
  { id: "e2a", sec: "ennea", key: "2", text: "다른 사람을 챙기고 도와줄 때 뿌듯해요" },
  { id: "e2b", sec: "ennea", key: "2", text: "내가 필요한 사람이라고 느낄 때 힘이 나요" },
  { id: "e3a", sec: "ennea", key: "3", text: "눈에 보이는 결과 · 성과를 내는 게 중요해요" },
  { id: "e3b", sec: "ennea", key: "3", text: "잘하는 모습으로 보이고 싶어요" },
  { id: "e4a", sec: "ennea", key: "4", text: "남들과 다른 나만의 스타일을 갖고 싶어요" },
  { id: "e4b", sec: "ennea", key: "4", text: "그날 기분 · 감정이 운동에 크게 영향을 줘요" },
  { id: "e5a", sec: "ennea", key: "5", text: "원리를 충분히 알고 나서 해 보고 싶어요" },
  { id: "e5b", sec: "ennea", key: "5", text: "혼자 관찰하고 생각하는 시간이 필요해요" },
  { id: "e6a", sec: "ennea", key: "6", text: "믿을 수 있는 코치 · 정해진 방법이 있어야 안심돼요" },
  { id: "e6b", sec: "ennea", key: "6", text: "다칠까 · 실수할까 미리 걱정하는 편이에요" },
  { id: "e7a", sec: "ennea", key: "7", text: "새롭고 재미있는 걸 계속 해 보고 싶어요" },
  { id: "e7b", sec: "ennea", key: "7", text: "같은 것만 반복하면 금방 지루해져요" },
  { id: "e8a", sec: "ennea", key: "8", text: "세게 부딪히고 도전하는 게 좋아요" },
  { id: "e8b", sec: "ennea", key: "8", text: "남에게 휘둘리지 않고 내가 정하고 싶어요" },
  { id: "e9a", sec: "ennea", key: "9", text: "편안하고 갈등 없는 분위기가 좋아요" },
  { id: "e9b", sec: "ennea", key: "9", text: "내 뜻을 세우기보다 흐름에 맞추는 편이에요" },
];

export type PlusAnswers = Record<string, number>;

export function cleanPlusAnswers(raw: unknown): PlusAnswers {
  const out: PlusAnswers = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  for (const it of PLUS_ITEMS) {
    const v = Number(r[it.id]);
    if (Number.isInteger(v) && v >= 1 && v <= 5) out[it.id] = v;
  }
  return out;
}

export const plusMissing = (a: PlusAnswers) => PLUS_ITEMS.filter((i) => a[i.id] === undefined).map((i) => i.id);

/* ───────────────────────── 채점 ───────────────────────── */

export type AttachType = "secure" | "anxious" | "avoidant" | "fearful";
export type MotiveKey = "fun" | "grow" | "body" | "people" | "praise";
export type StressKey = "fight" | "flight" | "freeze" | "lean";

export interface PlusScores {
  v: number;
  /** 0~100 */
  attach: { anx: number; avo: number; type: AttachType };
  motive: Record<MotiveKey, number>;
  motiveTop: MotiveKey[];
  stress: Record<StressKey, number>;
  stressTop: StressKey;
  ennea: Record<string, number>;
  enneaTop: string;
  enneaWing: string;
}

const val = (a: PlusAnswers, it: PlusItem) => (it.dir === -1 ? 6 - a[it.id] : a[it.id]);
const pct = (mean: number) => Math.round(((mean - 1) / 4) * 100);
function groupScore(a: PlusAnswers, sec: PlusSection, key: string): number {
  const items = PLUS_ITEMS.filter((i) => i.sec === sec && i.key === key && typeof a[i.id] === "number");
  if (!items.length) return 50;
  return pct(items.reduce((s, i) => s + val(a, i), 0) / items.length);
}
const topKeys = <K extends string>(rec: Record<K, number>, order: K[]): K[] =>
  [...order].sort((x, y) => rec[y] - rec[x] || order.indexOf(x) - order.indexOf(y));

export function scorePlus(a: PlusAnswers): PlusScores {
  const anx = groupScore(a, "attach", "anx");
  const avo = groupScore(a, "attach", "avo");
  // 두 축의 가운데(50) 기준 — 둘 다 낮으면 안정 · 걱정만 높으면 불안 · 거리만 높으면 회피 · 둘 다 높으면 혼란
  const type: AttachType = anx < 50 && avo < 50 ? "secure" : anx >= 50 && avo < 50 ? "anxious" : anx < 50 ? "avoidant" : "fearful";
  const mk: MotiveKey[] = ["fun", "grow", "body", "people", "praise"];
  const motive = Object.fromEntries(mk.map((k) => [k, groupScore(a, "motive", k)])) as Record<MotiveKey, number>;
  const sk: StressKey[] = ["fight", "flight", "freeze", "lean"];
  const stress = Object.fromEntries(sk.map((k) => [k, groupScore(a, "stress", k)])) as Record<StressKey, number>;
  const ek = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const ennea = Object.fromEntries(ek.map((k) => [k, groupScore(a, "ennea", k)])) as Record<string, number>;
  const enneaTop = topKeys(ennea, ek)[0];
  const n = Number(enneaTop);
  const left = String(n === 1 ? 9 : n - 1);
  const right = String(n === 9 ? 1 : n + 1);
  const enneaWing = ennea[left] >= ennea[right] ? left : right;
  return {
    v: PLUS_VERSION,
    attach: { anx, avo, type },
    motive,
    motiveTop: topKeys(motive, mk).slice(0, 2),
    stress,
    stressTop: topKeys(stress, sk)[0],
    ennea,
    enneaTop,
    enneaWing,
  };
}

/* ───────────────────────── 이름 · 지도 요령 (코치님이 바로 쓰는 말) ───────────────────────── */

export const ATTACH_INFO: Record<AttachType, { name: string; self: string; coach: string; avoid: string }> = {
  secure: {
    name: "안정형",
    self: "사람들과 편하게 가까워지고, 피드백도 담백하게 받아들이는 편이에요.",
    coach: "목표를 같이 정하고 솔직하게 교정해도 잘 받아요. 맡겨 주면 더 커요.",
    avoid: "늘 괜찮겠거니 하고 관심을 줄이는 것",
  },
  anxious: {
    name: "불안형",
    self: "관계에 마음을 많이 쓰고, 인정받을 때 힘이 크게 나는 편이에요.",
    coach: "자주 짧게 알아봐 주세요(이름 · 눈 맞춤 · 한마디). 교정은 칭찬 뒤에, 다음에 볼 약속으로 끝내요.",
    avoid: "말없이 지나치기 · 다른 회원과 비교하기",
  },
  avoidant: {
    name: "회피형",
    self: "혼자 해결하는 게 편하고, 내 공간과 속도를 지키고 싶은 편이에요.",
    coach: "거리를 존중하고 사적인 질문은 줄여요. 기술 · 숫자 중심으로 짧게, 스스로 고르게 해요.",
    avoid: "모두 앞에서 주목받게 하기 · 너무 자주 연락하기",
  },
  fearful: {
    name: "혼란형",
    self: "가까워지고 싶은 마음과 조심스러운 마음이 함께 있는 편이에요.",
    coach: "예측할 수 있게 같은 순서 · 같은 말투로. 약속은 작게 하고 꼭 지켜요. 믿음이 쌓이면 확 열려요.",
    avoid: "갑작스러운 지목 · 들쭉날쭉한 태도",
  },
};

export const MOTIVE_INFO: Record<MotiveKey, { name: string; coach: string }> = {
  fun: { name: "재미", coach: "설명은 짧게, 미트 · 게임 미션으로 바로 즐기게" },
  grow: { name: "성장", coach: "지난번보다 나아진 점을 숫자 · 단계로 보여 주기" },
  body: { name: "몸과 건강", coach: "땀 · 칼로리 · 체력 변화와 이어서 말해 주기" },
  people: { name: "사람", coach: "짝 운동 · 이름 불러 주기 · 동료 연결" },
  praise: { name: "인정", coach: "모두 앞에서 콕 집어 칭찬 · 변화 알아봐 주기" },
};

export const STRESS_INFO: Record<StressKey, { name: string; coach: string }> = {
  fight: { name: "맞서기", coach: "오기를 살리되 무리하지 않게 횟수 · 강도를 코치가 정해 줘요" },
  flight: { name: "피하기", coach: "힘든 구간은 짧게 쪼개고, 끝을 미리 알려 줘요(“마지막 10초!”)" },
  freeze: { name: "멈추기", coach: "새 동작은 한 단계씩, 실수하면 쉬운 동작으로 돌아가 성공부터" },
  lean: { name: "기대기", coach: "힘든 라운드 옆에서 함께 세어 주고 짝을 붙여 줘요" },
};

export const ENNEA_INFO: Record<string, { name: string; coach: string }> = {
  "1": { name: "1번 · 바른 사람", coach: "정확한 기준을 주고 바른 동작을 콕 집어 인정" },
  "2": { name: "2번 · 돕는 사람", coach: "고맙다는 말 · 다른 회원 도와주는 역할 주기" },
  "3": { name: "3번 · 이루는 사람", coach: "눈에 보이는 목표 · 성과 · 기록으로" },
  "4": { name: "4번 · 나다운 사람", coach: "그 사람만의 스타일을 살려 주고 감정 존중" },
  "5": { name: "5번 · 생각하는 사람", coach: "원리를 한 줄로 먼저, 혼자 해 볼 시간 주기" },
  "6": { name: "6번 · 믿음을 찾는 사람", coach: "정해진 순서 · 안전 먼저 · 일관된 코치" },
  "7": { name: "7번 · 즐기는 사람", coach: "새 콤보 · 변화 · 게임으로 지루하지 않게" },
  "8": { name: "8번 · 도전하는 사람", coach: "강도 높은 도전 · 직접 고르게 · 돌려 말하지 않기" },
  "9": { name: "9번 · 평화로운 사람", coach: "편한 분위기 · 작은 목표 · 등을 살짝 밀어 주기" },
};

/** 화면 · 오삼코치 입력에 쓰는 한 덩어리 요약(점수는 입력에 있는 것만) */
export function plusSummaryLines(s: PlusScores): string[] {
  const at = ATTACH_INFO[s.attach.type];
  return [
    `관계 스타일: ${at.name} (친밀감 걱정 ${s.attach.anx} · 거리 두기 ${s.attach.avo}) — ${at.coach} / 피할 것: ${at.avoid}`,
    `운동 동기: ${s.motiveTop.map((k) => `${MOTIVE_INFO[k].name} ${s.motive[k]}`).join(" · ")} — ${MOTIVE_INFO[s.motiveTop[0]].coach}`,
    `힘들 때 반응: ${STRESS_INFO[s.stressTop].name} ${s.stress[s.stressTop]} — ${STRESS_INFO[s.stressTop].coach}`,
    `나의 중심: ${ENNEA_INFO[s.enneaTop].name} (날개 ${s.enneaWing}번) — ${ENNEA_INFO[s.enneaTop].coach}`,
  ];
}

/** 오삼코치 지시문에 붙이는 규칙 한 덩어리 — 지도 카드 · 맞춤 피드백 둘 다 */
export const PLUS_PROMPT_RULES = `[마음 지도(2부)가 있으면]
- 관계 스타일(안정 · 불안 · 회피 · 혼란)은 말 거는 거리와 빈도에만 쓴다. "불안형이라서"처럼 유형 이름으로 사람을 부르지 않는다. 병명 · 진단 · 상처 추측 금지.
- 운동 동기 1 · 2위를 첫마디 · 칭찬 거리로, 힘들 때 반응을 강도 조절 · 힘든 라운드 말로, 나의 중심(에니어그램)은 칭찬 · 교정의 방향으로만 쓴다.
- 1부(성격)와 2부가 부딪히면 회원이 직접 고른 선호 답과 출석 기록을 먼저 따른다.`;

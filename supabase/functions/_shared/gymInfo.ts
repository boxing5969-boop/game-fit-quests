// 🏠 체육관 안내 자료 — 오삼코치가 가격표 · 시간표 · 위치 · 주차 · 락카 같은 질문에 답할 때 읽는다
//   (2026-12-24 대표님 「오삼이 ai 한테 현재 가격표 시간표 ai 상담원이 답변하고 있는 모든 답변 학습시켜줘」)
//
// 복사해 두지 않고 질문이 올 때 읽는다 → 상담원 답이나 가격을 고치면 오삼코치도 5분 안에 같은 답을 한다.
//   ① 상담원 답 = 153OS get_bot_config(네이버 톡톡 · 카카오 상담봇이 쓰는 그 자료)
//   ② 앱 가격 = 마이복서153 membership_products (수강권 화면과 같은 값)
//   ③ 공지 = 153OS app_notices (휴무 · 레슨 쉬는 날)
// 넣지 않는 답(EXCLUDE): 환불 · 홀딩 = 앱 규칙(gymPolicies · osamiFaq mb-refund · mb-hold)을 ruleLines 로 싣는다(역삼점은 상담봇 자료가 없어서 · 12/24 상담봇 글도 같은 규칙으로 맞춤) /
//   수험생 = 가격은 수험표를 올린 회원에게만 보여 준다(12/02 대표님) / 이벤트 = 바깥 주소.
// 순수 함수만 — 읽기(rpc · 표)는 chat-assistant/index.ts 가 한다. 시험 src/lib/gymInfo.test.ts

export type BotCategory = { key?: string; keywords?: unknown[]; reply?: string };
export type BotConfig = { categories?: BotCategory[] } | null;
export type GymProduct = { name: string; price: number; category: string | null; branch_name: string | null; promo: string | null; sort_order?: number | null };
export type GymNotice = { title: string; body: string | null; branch_id: string | null; publish_at: string | null; end_at: string | null };

const BRANCHES: { name: string; slug: string | null; re: RegExp }[] = [
  { name: "153복싱짐 선릉역점", slug: "sunreung", re: /선릉/ },
  { name: "153복싱짐 칠금점", slug: "chilgeum", re: /칠금|충주/ },
  { name: "153복싱짐 잠실점", slug: "jamsil", re: /잠실/ },
  { name: "153복싱짐 역삼점", slug: null, re: /역삼/ },
];

/** 질문에 지점 이름이 있으면 그 지점, 없으면 회원의 지점 */
export function gymBranchOf(question: string, memberBranch: string | null | undefined): { name: string; slug: string | null } | null {
  const asked = BRANCHES.find((b) => b.re.test(question));
  const mine = memberBranch ? BRANCHES.find((b) => b.name === memberBranch || b.re.test(memberBranch)) : undefined;
  const b = asked ?? mine;
  return b ? { name: b.name, slug: b.slug } : null;
}

// 앱(src/lib/osamiKb.ts GYM_INFO_RE)과 같은 낱말 — 시험이 둘이 같은지 본다
export const GYM_INFO_RE =
  /가격|요금|수강료|이용료|등록비|회비|얼마(예요|에요|인가요|야|죠|임|지|\?|$)|시간표|수업 ?시간|운영 ?시간|영업 ?시간|오픈 ?시간|몇 ?시(?!간)|몇 ?시간.{0,6}(운영|영업|열)|언제 ?(열|닫|문)|(^|[^가-힣]|체육관 ?)문 ?(여|열|닫)|영업|휴무|휴관|쉬는 ?날|공휴일|크리스마스|설날|추석|(주말|토요일|일요일).{0,12}(열|하|해|되|돼|운영|수업|영업|가능|나가|가도|레슨)|오픈 ?짐|아침반|점심반|저녁반|오전반|키즈반|주차|오시는 ?길|찾아가|주소|(체육관|지점|복싱장|복싱짐|선릉|칠금|잠실|역삼).{0,6}위치|^ ?위치|샤워|수건|탈의실|드라이|운동복|락카|라커|락커|일일권|하루권|체험 ?(수업|예약|비|가격)|상담 ?예약|준비물|전화번호|연락처|자율 ?운동|(청소년|초등|중학생|고등학생).{0,12}(등록|다니|다닐|다녀|가격|요금|할인|반|수업|배울)|(피티|pt) ?(가격|비용|요금|얼마)|개인 ?레슨|듀엣/i;

// 환불 · 홀딩 — 앱은 FAQ 가 먼저 답하고, AI 까지 온 질문(둘을 함께 묻는 등)만 여기로 온다. 그래서 앱 낱말(GYM_INFO_RE)에는 넣지 않는다
const RULE_RE = /환불|홀딩|일시 ?정지|위약금|중도 ?해지/;

export const isGymInfoTopic = (q: string): boolean => GYM_INFO_RE.test(q) || RULE_RE.test(q);

/** 홀딩 · 환불 앱 규칙 — src/data/gymPolicies.ts HOLD_RULE_TEXT · lib/refundPolicy.ts 와 같은 값(시험이 본다) */
export function ruleLines(question: string, branch: string): string {
  if (!RULE_RE.test(question)) return "";
  const monthly = /칠금/.test(branch) ? "" : "(무제한 220,000원 · 주3회 180,000원)";
  return `· 홀딩: 1~2개월권 불가 / 3~4개월권 1회·15일 / 5~11개월권 2회·합계 30일 / 12개월 이상 3회·합계 60일 (5개월 이상은 한 번에 최대 30일까지 몰아 쓰거나 나눠 쓸 수 있음)
· 부상 · 질병(진단서) · 회사 출장(출장 서류)은 1개월권도 위와 별도로 횟수 제한 없이 한 번에 7~30일. 관장님이 서류를 보고 승인
· 환불: 결제금액 − 이용한 기간(1개월 정상가${monthly} ÷ 30일 × 이용 일수) − 위약금(결제금액의 10%) − 쓰거나 가져간 글러브 · 붕대. 홀딩한 기간은 이용 일수에서 빠짐. 앱에서 결제한 지 7일 안이고 아직 시작 전이면 위약금 없이 전액
· 할인받은 2개월 이상 수강권도 이용한 날은 1개월 정상가로 계산해서 일찍 그만두면 환불액이 크게 줄 수 있음. 체육관 사정으로 해지하면 위약금 없음
· 홀딩 기간: 신청할 때 시작하는 날과 끝나는 날을 고름. 오늘부터 수강권이 끝나는 날 사이에 시작하고, 지나간 날짜는 신청할 수 없음. 승인이 시작하는 날보다 늦으면 승인한 날부터 같은 일수
· 신청: 하단 "수강권" 탭 → 홀딩 / 맨 아래 환불 신청(예상 금액이 먼저 보임). 최종 금액은 관장님이 확정`;
}

const EXCLUDE = /^(refund|refundquery|holding|hold|suhum|event)$/i;
const BASE = /^(price|pricequery|schedule|schedulequery)$/;
const MAX_CHARS = 7000;

/** 상담봇 글에서 꾸밈 줄 · 메뉴 말투를 덜어 낸다 — 숫자 · 주소는 그대로 */
export function tidyReply(t: string): string {
  const cut = t.split(/━+\s*\n📅 바로 예약하기/)[0];
  const tail = t.length > cut.length ? [...new Set([...t.slice(cut.length).matchAll(/▪️\s*([^\n]+)\n(https?:\S+)/g)].map((m) => `${m[1].trim()}: ${m[2]}`))].join("\n") : "";
  return `${cut}\n${tail}`
    .split("\n")
    .map((l) => l.replace(/\*\*/g, "").trimEnd())
    .filter((l) => !/^[━─\s]*$/.test(l) && !/혹시 더 궁금|이라고 입력해|라고 입력해|시작(해 ?보)?시겠어요|가장 편하실까요/.test(l))
    .join("\n")
    .trim();
}

/** 질문에 걸리는 상담원 답을 앞에, 가격표 · 시간표는 늘, 나머지는 자리가 남는 만큼 */
export function pickReplies(cfg: BotConfig, question: string, max = MAX_CHARS): { key: string; text: string }[] {
  const q = question.toLowerCase().replace(/\s+/g, "");
  const seen = new Set<string>();
  const all = (cfg?.categories ?? [])
    .filter((c) => c?.key && !EXCLUDE.test(c.key) && typeof c.reply === "string" && c.reply.trim())
    .map((c) => {
      const hit = (c.keywords ?? []).some((k) => {
        if (typeof k !== "string" || !k.trim()) return false;
        if (k.startsWith("re:")) {
          try { return new RegExp(k.slice(3), "i").test(question); } catch { return false; }
        }
        return q.includes(k.toLowerCase().replace(/\s+/g, ""));
      });
      return { key: String(c.key), text: tidyReply(String(c.reply)), rank: hit ? 0 : BASE.test(String(c.key)) ? 1 : 2 };
    })
    .sort((a, b) => a.rank - b.rank);
  const out: { key: string; text: string }[] = [];
  let used = 0;
  for (const c of all) {
    if (seen.has(c.text) || used + c.text.length > max) continue;
    seen.add(c.text);
    used += c.text.length;
    out.push({ key: c.key, text: c.text });
  }
  return out;
}

const won = (n: number) => `${Math.round(n).toLocaleString("ko-KR")}원`;

/** 앱 가격 — 이벤트(수험생 · 제휴) 상품은 빼고, 그 지점 것이거나 전 지점 공통만. 칠금점은 앱 결제가 없어 싣지 않는다 */
export function productLines(rows: GymProduct[], branch: string): string {
  if (/칠금/.test(branch)) return "";
  return rows
    .filter((r) => !r.promo && (!r.branch_name || r.branch_name === branch) && r.price > 0)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((r) => `· ${r.name}: ${won(r.price)}`)
    .join("\n");
}

/** 지금 떠 있는 공지 — 고정 먼저 온 순서 그대로 5개 */
export function noticeLines(rows: GymNotice[], branchId: string | null, now: number): string {
  return rows
    .filter((n) => (!n.branch_id || n.branch_id === branchId) && (!n.publish_at || Date.parse(n.publish_at) <= now) && (!n.end_at || Date.parse(n.end_at) > now))
    .slice(0, 5)
    .map((n) => `· ${n.title}\n  ${(n.body ?? "").replace(/\s+/g, " ").slice(0, 260)}`)
    .join("\n");
}

export function kstNowLine(now: number): string {
  return new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "full", timeStyle: "short" }).format(new Date(now));
}

export function buildGymInfo(a: { branch: string; question: string; cfg: BotConfig; products: GymProduct[]; notices: GymNotice[]; branchId: string | null; now: number }): string {
  const replies = pickReplies(a.cfg, a.question);
  const products = productLines(a.products, a.branch);
  const notices = noticeLines(a.notices, a.branchId, a.now);
  const rules = ruleLines(a.question, a.branch);
  if (!replies.length && !products && !notices && !rules) return "";
  return `[체육관 안내 자료 — ${a.branch}] 회원이 체육관 이용(가격 · 시간 · 시설 · 위치 등)을 물었다. 아래 자료로 바로 답한다.
- 첫 문장에서 물은 것의 답(금액 · 시각)을 말하고, 전체 3~8줄로 짧게 끝낸다. 기본 구조(원리 · 단계 · 주의 · 오늘 할 것)는 쓰지 않는다. 물은 것만 답하고 상품을 권하지 않는다.
- 금액 · 시각 · 전화번호 · 주소(링크)는 자료에 적힌 글자 그대로. 자료의 전화번호 · 예약 주소는 알려 줘도 된다. 자료에 없으면 지어내지 말고 데스크(코치님)께 확인해 달라고 한다. '자료'라는 말은 회원에게 하지 않는다.
- 이 회원은 이미 다니는 분일 수 있다. '고객님' 대신 '회원님', 가입 권유 말투는 옮기지 않는다.
- 어느 지점 기준인지 한 번 말한다. 다른 지점 가격 · 시간을 섞지 않는다.
- 쉬는 날 · 특별 운영은 [공지]가 시간표보다 먼저다. 지난 날짜가 적힌 휴무 안내는 무시한다.
- 앱의 '주5회 기간권'은 가격표의 '무제한'과 같은 상품이다. 환불 · 홀딩은 [홀딩 · 환불 규칙]이 있으면 그대로 답하고(지점마다 다르다고 하지 않는다), 없으면 하단 "수강권" 탭에서 보라고 한다. 수험생 할인은 있다는 것만 말하고 금액은 말하지 않는다(수강권 화면에서 수험표를 올리면 보인다).

[지금] ${kstNowLine(a.now)}
${rules ? `\n[홀딩 · 환불 규칙]\n${rules}\n` : ""}${notices ? `\n[공지]\n${notices}\n` : ""}${products ? `\n[마이복서153 앱 결제 가격]\n${products}\n` : ""}${replies.length ? `\n[상담원 안내]\n${replies.map((r) => `■ ${r.text}`).join("\n\n")}` : ""}`.trim();
}

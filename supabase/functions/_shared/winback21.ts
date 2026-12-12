// 다시 시작 21일 건강습관 수강권 — 문자 글 · 날짜 도우미 (2026-12-12 · 문서 88)
//   Edge winback 과 관리 카드(미리보기)가 함께 쓴다. 글은 im-not-ai(한글 AI 티 지우기) · 153-brand 기준.
//   회원 글에 '도장'을 쓰지 않는다(2026-11-27 대표님 「도장이랑 표현도 너무 유아틱해」) → 「트레이닝 ○일차」 · 「나온 날」.
//   광고 문자: 첫 줄 (광고) + 지점 · 끝 줄 무료수신거부 — 153OS 의 다른 광고 문자와 같은 꼴. 마케팅 동의한 분께만, 08~21시에만.
//   EUC-KR 에 없는 글자(— ═ 등)는 쓰지 않는다(153-visual-output 3절).

export const WINBACK_NAME = "다시 시작 21일 건강습관 수강권";
export const WINBACK_LINK = "myboxer153.com/membership";
export const WINBACK_SIGN = "153 건강과 행복. 153복싱짐";

export type WinbackStep = "gift" | "remind" | "end3";

export type WinbackTextInput = {
  name: string;               // 회원 이름(비면 「회원」)
  branchName: string;         // 「153복싱짐 선릉역점」
  claimUntil?: string | null; // YYYY-MM-DD
  endOn?: string | null;      // YYYY-MM-DD
  visits?: number | null;     // 21일 동안 나온 날
  passDays: number;
  goalVisits: number;
  renewBenefit?: string | null;
  optoutLine: string;
};

/** 2026-12-26 → 12월 26일 */
export function mdKo(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return "";
  return `${Number(m[2])}월 ${Number(m[3])}일`;
}

const who = (name: string) => (name || "").trim() || "회원";

/** 광고 문자 한 통의 글 */
export function winbackSms(step: WinbackStep, t: WinbackTextInput): string {
  const head = `(광고) ${t.branchName}`;
  const tail = [t.optoutLine];
  const n = who(t.name);
  if (step === "gift") {
    return [
      head,
      `${n}님, 안녕하세요. 153복싱짐입니다.`,
      "",
      "처음 등록하실 때 운동을 시작하려던 마음, 저희는 아직 기억하고 있어요. 바쁜 날들 사이에 다시 나오기가 쉽지 않으셨을 거예요.",
      "",
      "그래서 선물을 준비했어요.",
      `「${WINBACK_NAME}」 무료`,
      "",
      `몸에 습관 하나 붙이는 데 ${t.passDays}일이면 돼요. 일주일에 세 번, 한 번에 50분이면 충분해요.`,
      "",
      `- 쓰는 기간: 고르신 첫 운동 날부터 ${t.passDays}일`,
      `- 받는 법: 마이복서153 앱 수강권 탭에서 「받기」`,
      `  ${WINBACK_LINK}`,
      `- 받을 수 있는 날: ${mdKo(t.claimUntil)}까지`,
      "",
      `이번엔 ${t.passDays}일만 같이 해 봐요.`,
      "",
      WINBACK_SIGN,
      ...tail,
    ].join("\n");
  }
  if (step === "remind") {
    return [
      head,
      `${n}님, ${t.passDays}일 건강습관 수강권이 아직 앱 수강권 탭에 있어요.`,
      `${mdKo(t.claimUntil)}까지 받으시면 고르신 날부터 ${t.passDays}일 쓰실 수 있어요. 가볍게 몸 푸는 날로 한 번 나와 보세요.`,
      WINBACK_LINK,
      "",
      "153복싱짐",
      ...tail,
    ].join("\n");
  }
  // end3 — 끝나기 3일 전 · 재등록 제안
  const v = Math.max(0, t.visits ?? 0);
  const benefit = (t.renewBenefit ?? "").trim();
  const lines = [
    head,
    `${n}님, ${t.passDays}일 건강습관이 ${mdKo(t.endOn)}에 끝나요.`,
    v > 0 ? `지금까지 ${v}일 나오셨어요. 처음보다 몸이 가벼워지셨죠?` : "남은 3일 중 하루라도 나와서 몸을 풀어 보세요.",
  ];
  if (benefit) {
    lines.push(
      v >= t.goalVisits
        ? `목표 ${t.goalVisits}일을 채우셔서 재등록하실 때 ${benefit} 혜택을 드려요.`
        : `${t.goalVisits}일을 채우신 분께는 재등록하실 때 ${benefit} 혜택을 드려요.`,
    );
  }
  lines.push("이 습관, 이어서 가져가세요.", WINBACK_LINK, "", WINBACK_SIGN, ...tail);
  return lines.join("\n");
}

export const WINBACK_STEP_LABEL: Record<string, string> = {
  gift: "선물 문자",
  remind: "다시 알림",
  welcome: "첫 출석 환영",
  d7: "7일째 알림",
  d14: "14일째 알림",
  end3: "끝 3일 전",
};

/** 한국 시각 몇 시 */
export function kstHour(d: Date): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Seoul", hour: "numeric", hourCycle: "h23" }).format(d));
}

/** 광고 문자는 08~21시에만 — 밖이면 다음 아침 8시(KST) */
export function adSendAt(now: Date): Date {
  const h = kstHour(now);
  if (h >= 8 && h < 21) return now;
  const kst = new Date(now.getTime() + 9 * 3600_000);
  const day = kst.toISOString().slice(0, 10);
  const base = new Date(`${day}T08:00:00+09:00`);
  return h >= 21 ? new Date(base.getTime() + 24 * 3600_000) : base;
}

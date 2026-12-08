/**
 * 회사 제출용 결제 확인서 — 글 · 숫자 · 날짜 한 곳 (2026-12-08 대표님 「다음가자」)
 *
 * 금액의 정본은 153OS 다(브로제이 sales_entries · 칠금 다짐 dagym_sales) — Edge Function `member-pay-cert` 가
 * 서버 키로 읽어 기간 안으로 자르고 환불을 반영해 순액으로 돌려준다. 화면은 그 값을 그리기만 한다.
 *
 * 글을 바꾸면 오삼코치 안내(osamiFaq `mb-cert`)도 같이.
 */

export type CertSrc = "broj" | "dagym" | "app" | "none";

export interface CertRow {
  /** YYYY-MM-DD (한국 날짜) */
  day: string;
  product: string;
  /** 원 — 환불은 음수 */
  amount: number;
  method?: string | null;
  /** 환불 · 앱 결제 */
  tag?: string | null;
}

export interface CertEmployer {
  biz_name?: string | null;
  owner_name?: string | null;
  biz_number?: string | null;
  address?: string | null;
  phone?: string | null;
}

export interface CertMe {
  name: string;
  birth: string | null;
  phone: string | null;
  branch: string;
  reg_on: string | null;
  membership_end: string | null;
}

export interface CertPeriod {
  from: string;
  to: string;
}

export interface CertDocNo {
  doc_no: string;
  issued_at: string;
}

export interface PayCertOk {
  ok: true;
  me: CertMe;
  employer: CertEmployer | null;
  period: CertPeriod;
  rows: CertRow[];
  total: number;
  app_merged: number;
  src: CertSrc;
  synced_at: string | null;
  doc: CertDocNo | null;
}

export interface PayCertFail {
  ok: false;
  why: string;
  same_name?: number;
  branch?: string;
  message?: string;
  period?: CertPeriod;
}

export type PayCertResult = PayCertOk | PayCertFail;

/** 성공 · 실패 가리기 — tsconfig 가 strictNullChecks 가 아니면 `!r.ok` 로는 좁혀지지 않아 가드로 쓴다 */
export const isCertFail = (r: PayCertResult): r is PayCertFail => r.ok === false;
export const isCertOk = (r: PayCertResult): r is PayCertOk => r.ok === true;

export const CERT_TITLE = "결제 확인서";

/** 세금계산서 · 현금영수증과 섞이지 않게 — 종이에 꼭 들어간다 */
export const CERT_NOTICE =
  "이 서류는 위 기간에 결제한 사실을 확인해 드리는 것이며, 세금계산서나 현금영수증이 아닙니다.";

export const won = (n: number): string => `${Math.round(n).toLocaleString("ko-KR")}원`;

/** 오늘(한국 날짜) 'YYYY-MM-DD' */
export const kstToday = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);

const parts = (day: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? "");
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
};

/** 'YYYY-MM-DD' → '2026년 12월 3일' */
export const krDay = (day: string | null | undefined): string => {
  const p = day ? parts(day) : null;
  return p ? `${p.y}년 ${p.m}월 ${p.d}일` : "—";
};

/** 'YYYY-MM-DD' → '2026.12.03' */
export const dotDay = (day: string | null | undefined): string => {
  const p = day ? parts(day) : null;
  return p ? `${p.y}.${String(p.m).padStart(2, "0")}.${String(p.d).padStart(2, "0")}` : "—";
};

/** 'YYYY-MM-DD' → '12.3' (표 칸) */
export const mdDay = (day: string | null | undefined): string => {
  const p = day ? parts(day) : null;
  return p ? `${p.m}.${p.d}` : "—";
};

export const periodText = (p: CertPeriod): string => `${dotDay(p.from)} ~ ${dotDay(p.to)}`;

/** 서버 시각 → '2026년 12월 8일' (한국) */
export const kstDayOf = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "—";
  return krDay(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(t)));
};

export interface PeriodPreset {
  key: string;
  label: string;
  from: string;
  to: string;
}

/** 회사 제출은 보통 올해분 · 지난해분이라 그 셋 + 직접 고르기 */
export function periodPresets(today: string = kstToday()): PeriodPreset[] {
  const p = parts(today);
  const y = p?.y ?? new Date().getUTCFullYear();
  const back = (() => {
    const t = Date.parse(`${today}T00:00:00Z`) - 364 * 86400000;
    return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(new Date(t));
  })();
  return [
    { key: "this-year", label: `${y}년`, from: `${y}-01-01`, to: today },
    { key: "last-year", label: `${y - 1}년`, from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
    { key: "last-12m", label: "최근 1년", from: back, to: today },
  ];
}

/** 기간이 너무 길면(3년 넘게) 서버가 막는다 — 화면도 같은 기준 */
export const MAX_PERIOD_DAYS = 1100;

export function periodError(from: string, to: string): string | null {
  if (!parts(from) || !parts(to)) return "기간을 골라 주세요.";
  if (to < from) return "끝나는 날이 시작하는 날보다 앞서요.";
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
  if (days > MAX_PERIOD_DAYS) return "한 번에 3년까지 받을 수 있어요 — 기간을 줄여 주세요.";
  return null;
}

/** 자료 출처 한 줄 — 회사가 「어디 기록인가」를 물어볼 때 */
export const srcText = (src: CertSrc): string => {
  if (src === "broj") return "체육관 결제 기록";
  if (src === "dagym") return "체육관 결제 기록";
  if (src === "app") return "앱 결제 기록";
  return "결제 기록";
};

/** 안 되는 까닭 → 회원에게 보여 줄 말 */
export function whyText(f: PayCertFail): { title: string; body: string } {
  switch (f.why) {
    case "same_name":
      return {
        title: "데스크에서 한 번 확인이 필요해요",
        body:
          `${f.branch || "지점"}에 성함이 같은 회원님이 ${f.same_name ?? 2}분 계셔서, ` +
          "다른 분 결제가 섞이지 않게 데스크에서 한 번 가려 드려요. " +
          "한 번 정리하면 그다음부터는 앱에서 바로 받으실 수 있어요.",
      };
    case "no_match":
      return {
        title: "데스크에서 받아 주세요",
        body: "체육관 결제 기록과 아직 이어지지 않았어요. 데스크에 말씀하시면 바로 확인해 드려요.",
      };
    case "empty":
      return {
        title: "그 기간에 결제한 내역이 없어요",
        body: "기간을 넓혀서 다시 찾아 보세요.",
      };
    case "range":
      return { title: "기간을 다시 골라 주세요", body: "한 번에 3년까지 받을 수 있어요." };
    case "not_member":
      return { title: "승인 뒤에 받을 수 있어요", body: "지점에서 회원 승인이 되면 바로 받으실 수 있어요." };
    case "no_name":
      return { title: "성함이 비어 있어요", body: "데스크에 말씀하시면 성함을 넣어 드려요." };
    case "login":
    case "not_authenticated":
      return { title: "다시 로그인해 주세요", body: "로그인이 풀렸어요." };
    case "issue_blocked":
      return { title: "지금은 받을 수 없어요", body: f.message || "잠시 뒤 다시 해 주세요." };
    case "os_query_failed":
    case "app_query_failed":
    case "issue_failed":
      return { title: "잠시 뒤 다시 해 주세요", body: "결제 기록을 읽는 중에 끊겼어요." };
    default:
      return { title: "잠시 뒤 다시 해 주세요", body: "데스크에서도 받으실 수 있어요." };
  }
}

/** 파일 이름 — 회사에 그대로 올려도 되게 */
export const certFileName = (name: string, p: CertPeriod): string => {
  const safe = (name || "회원").replace(/[^가-힣a-zA-Z0-9]/g, "");
  return `153복싱짐_결제확인서_${safe}_${p.from.replace(/-/g, "")}-${p.to.replace(/-/g, "")}.pdf`;
};

export const mailSubject = (me: CertMe, p: CertPeriod): string =>
  `[결제 확인서] ${me.name} · ${periodText(p)}`;

export const mailBody = (me: CertMe, p: CertPeriod, total: number, docNo?: string | null): string =>
  [
    "안녕하세요,",
    "",
    `${periodText(p)} 기간의 운동 시설 결제 확인서를 보냅니다.`,
    `· 성명: ${me.name}`,
    `· 시설: 153복싱짐${me.branch ? ` ${me.branch.replace("153복싱짐 ", "")}` : ""}`,
    `· 결제 합계: ${won(total)}`,
    docNo ? `· 문서번호: ${docNo}` : "",
    "",
    "PDF 파일을 함께 첨부했습니다. 확인 부탁드립니다.",
    "감사합니다.",
  ]
    .filter((l) => l !== "")
    .join("\n");

/** 직인에 넣을 글 — 상호에서 '153복싱짐'을 떼고 지점만, 길면 줄인다 */
export const stampText = (employer: CertEmployer | null, branch: string): string => {
  const raw = (employer?.biz_name || branch || "153복싱짐").trim();
  const short = raw.replace(/^153복싱짐\s*/, "").trim();
  return short === "" ? "153복싱짐" : short.length > 6 ? short.slice(0, 6) : short;
};

/** 발급기관 한 줄 — 상호 · 대표자 */
export const payerLine = (employer: CertEmployer | null, branch: string): string =>
  [employer?.biz_name?.trim() || branch, employer?.owner_name?.trim() ? `대표 ${employer.owner_name.trim()}` : ""]
    .filter(Boolean)
    .join(" · ");

/** 발급기관 정보가 덜 찼으면 알려 준다(대표자 · 주소 · 전화) */
export const employerThin = (employer: CertEmployer | null): boolean =>
  !employer?.owner_name?.trim() || !employer?.address?.trim();

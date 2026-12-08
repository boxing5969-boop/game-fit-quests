/**
 * 회사 제출용 결제 확인서 — 종이 한 장 (2026-12-08 대표님 「다음가자」)
 *
 * 화면(휴대폰 폭)과 PDF(A4 폭 794px · 글씨 크기 고정) 두 모양이고, 종이처럼 늘 흰 바탕 · 검은 글씨다
 * (어두운 화면에서도). 쪽 나누기는 [data-pdf-block] 경계에서 — 계약서 · PT 명세서와 같은 길
 * (src/lib/contractPdf.ts renderContractPdf · savePdf).
 *
 * 직인은 상호로 그린다 — 대표님 손글씨 서명은 회원에게 내보내지 않는다(위조 방지).
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { FileDown, Mail } from "lucide-react";
import { toast } from "sonner";

import { renderContractPdf, savePdf } from "@/lib/contractPdf";
import {
  CERT_NOTICE,
  CERT_TITLE,
  certFileName,
  dotDay,
  krDay,
  kstDayOf,
  kstToday,
  mailBody,
  mailSubject,
  mdDay,
  payerLine,
  periodText,
  srcText,
  stampText,
  won,
  type PayCertOk,
} from "@/lib/payCert";

type Part = { className?: string; style?: CSSProperties };

const SCREEN: Record<string, Part> = {
  root: { className: "overflow-hidden rounded-2xl border border-slate-200 bg-white px-4 py-5 text-body leading-relaxed text-slate-900" },
  title: { className: "text-center text-heading font-black tracking-tight" },
  basis: { className: "mt-0.5 text-center text-label text-slate-500" },
  party: { className: "mt-4" },
  row: { className: "mt-1 flex gap-2 text-label" },
  rowKey: { className: "w-[5.5rem] shrink-0 text-slate-500" },
  rowVal: { className: "min-w-0 flex-1 break-words font-bold" },
  head: { className: "mt-5 text-label font-black" },
  table: { className: "mt-1.5 w-full table-fixed border-collapse text-label" },
  th: { className: "whitespace-nowrap border border-slate-300 bg-slate-100 px-1 py-1 text-center font-bold" },
  td: { className: "border border-slate-300 px-1.5 py-1 align-middle" },
  tdNum: { className: "whitespace-nowrap border border-slate-300 px-1 py-1 text-right align-middle tabular-nums" },
  total: { className: "bg-slate-50 font-black" },
  strong: { className: "font-black" },
  sub: { className: "text-micro text-slate-500" },
  note: { className: "mt-1 text-micro leading-relaxed text-slate-500" },
  issuer: { className: "mt-5 flex items-start justify-between gap-3 border-t border-slate-200 pt-3" },
  meta: { className: "mt-4 border-t border-slate-200 pt-3 text-micro leading-relaxed text-slate-500" },
};

const PRINT: Record<string, Part> = {
  root: { style: { width: 794, padding: "8px 72px 24px", fontSize: 14, lineHeight: 1.6, color: "#111827", background: "#ffffff" } },
  title: { style: { textAlign: "center", fontSize: 28, fontWeight: 900, letterSpacing: "-0.01em" } },
  basis: { style: { textAlign: "center", fontSize: 13, color: "#6b7280", marginTop: 3 } },
  party: { style: { marginTop: 20 } },
  row: { style: { marginTop: 3, display: "flex", gap: 10 } },
  rowKey: { style: { width: 110, flexShrink: 0, color: "#4b5563" } },
  rowVal: { style: { flex: 1, minWidth: 0, fontWeight: 700, wordBreak: "break-all" } },
  head: { style: { marginTop: 18, fontWeight: 900, fontSize: 15 } },
  table: { style: { marginTop: 6, width: "100%", borderCollapse: "collapse", fontSize: 13, tableLayout: "fixed" } },
  // 표 칸은 줄 간격을 줄인다 — 넓으면 그림으로 뜰 때(html2canvas) 글자가 칸 아래로 처진다
  th: {
    style: {
      border: "1px solid #9ca3af",
      background: "#f3f4f6",
      padding: "6px 8px",
      textAlign: "center",
      fontWeight: 700,
      lineHeight: 1.25,
      verticalAlign: "middle",
    },
  },
  td: { style: { border: "1px solid #9ca3af", padding: "5px 8px", lineHeight: 1.3, verticalAlign: "middle" } },
  tdNum: {
    style: {
      border: "1px solid #9ca3af",
      padding: "5px 8px",
      lineHeight: 1.3,
      verticalAlign: "middle",
      textAlign: "right",
      fontVariantNumeric: "tabular-nums",
      whiteSpace: "nowrap",
    },
  },
  total: { style: { background: "#f9fafb", fontWeight: 900 } },
  strong: { style: { fontWeight: 900 } },
  sub: { style: { fontSize: 11.5, color: "#6b7280" } },
  note: { style: { marginTop: 4, fontSize: 11.5, lineHeight: 1.55, color: "#6b7280" } },
  issuer: {
    style: { marginTop: 22, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, borderTop: "1px solid #e5e7eb", paddingTop: 14 },
  },
  meta: { style: { marginTop: 16, borderTop: "1px solid #e5e7eb", paddingTop: 10, fontSize: 11.5, lineHeight: 1.55, color: "#6b7280" } },
};

const COLS = {
  sum: ["66%", "34%"],
  rowsScreen: ["18%", "48%", "34%"],
  rowsPrint: ["14%", "46%", "16%", "24%"],
} as const;

const Cols = ({ w }: { w: readonly string[] }) => (
  <colgroup>
    {w.map((x, i) => (
      <col key={i} style={{ width: x }} />
    ))}
  </colgroup>
);

/** 직인 — 상호로 그린다(손글씨 서명 안 씀) */
const Stamp = ({ text, print }: { text: string; print: boolean }) => {
  const size = print ? 92 : 68;
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: "50%",
        border: `${print ? 3 : 2}px solid #c81e1e`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#c81e1e",
        opacity: 0.88,
      }}
    >
      <span
        style={{
          width: size - (print ? 14 : 10),
          height: size - (print ? 14 : 10),
          borderRadius: "50%",
          border: `1px solid #c81e1e`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          lineHeight: 1.1,
          fontWeight: 900,
        }}
      >
        <span style={{ fontSize: print ? 17 : 13, letterSpacing: "-0.02em" }}>{text}</span>
        <span style={{ fontSize: print ? 10 : 8, marginTop: 2, letterSpacing: "0.08em" }}>153 BOXING</span>
      </span>
    </span>
  );
};

export interface PayCertDocProps {
  cert: PayCertOk;
  /** PDF 용 (A4 폭 · 글씨 크기 고정) */
  print?: boolean;
}

const PayCertDoc = ({ cert, print = false }: PayCertDocProps) => {
  const P = print ? PRINT : SCREEN;
  const { me, employer, period, rows, total } = cert;
  const paid = rows.filter((r) => r.amount >= 0);
  const refunds = rows.filter((r) => r.amount < 0);
  const payer = payerLine(employer, me.branch);

  return (
    <div {...P.root}>
      <div data-pdf-block>
        <p {...P.title}>{CERT_TITLE}</p>
        <p {...P.basis}>{periodText(period)}</p>
      </div>

      {/* 받는 분 */}
      <div {...P.party} data-pdf-block>
        <div {...P.row}>
          <span {...P.rowKey}>성명</span>
          <span {...P.rowVal}>{me.name}</span>
        </div>
        {me.birth && (
          <div {...P.row}>
            <span {...P.rowKey}>생년월일</span>
            <span {...P.rowVal}>{dotDay(me.birth)}</span>
          </div>
        )}
        {me.phone && (
          <div {...P.row}>
            <span {...P.rowKey}>연락처</span>
            <span {...P.rowVal}>{me.phone}</span>
          </div>
        )}
        <div {...P.row}>
          <span {...P.rowKey}>이용 시설</span>
          <span {...P.rowVal}>{me.branch || "153복싱짐"}</span>
        </div>
        {me.reg_on && (
          <div {...P.row}>
            <span {...P.rowKey}>등록일</span>
            <span {...P.rowVal}>{krDay(me.reg_on)}</span>
          </div>
        )}
      </div>

      {/* 합계 */}
      <div data-pdf-block>
        <p {...P.head}>결제 합계</p>
        <table {...P.table}>
          <Cols w={COLS.sum} />
          <tbody>
            <tr>
              <td {...P.td}>결제 {paid.length}건</td>
              <td {...P.tdNum}>{won(paid.reduce((n, r) => n + r.amount, 0))}</td>
            </tr>
            {refunds.length > 0 && (
              <tr>
                <td {...P.td}>환불 {refunds.length}건</td>
                <td {...P.tdNum}>{won(refunds.reduce((n, r) => n + r.amount, 0))}</td>
              </tr>
            )}
            <tr {...P.total}>
              <td {...P.td}>
                <span {...P.strong}>합계</span>
              </td>
              <td {...P.tdNum}>
                <span {...P.strong}>{won(total)}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 내역 */}
      <p {...P.head} data-pdf-block>
        결제 내역
      </p>
      <table {...P.table}>
        <Cols w={print ? COLS.rowsPrint : COLS.rowsScreen} />
        <thead>
          <tr data-pdf-block>
            <th {...P.th}>날짜</th>
            <th {...P.th}>내용</th>
            {print && <th {...P.th}>결제</th>}
            <th {...P.th}>금액</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.day}-${i}`} data-pdf-block>
              <td {...P.td}>{print ? dotDay(r.day) : mdDay(r.day)}</td>
              <td {...P.td}>
                {r.product}
                {r.tag ? <span {...P.sub}> · {r.tag}</span> : null}
                {!print && r.method ? <span {...P.sub}> · {r.method}</span> : null}
              </td>
              {print && <td {...P.td}>{r.method || "—"}</td>}
              <td {...P.tdNum}>{won(r.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* 발급기관 + 직인 */}
      <div {...P.issuer} data-pdf-block>
        <div style={{ minWidth: 0, flex: 1 }}>
          <p {...P.head} style={{ ...(print ? { marginTop: 0, fontWeight: 900, fontSize: 15 } : {}) }}>
            위 사실을 확인합니다.
          </p>
          <div {...P.row}>
            <span {...P.rowKey}>발급기관</span>
            <span {...P.rowVal}>{payer}</span>
          </div>
          {employer?.biz_number && (
            <div {...P.row}>
              <span {...P.rowKey}>사업자번호</span>
              <span {...P.rowVal}>{employer.biz_number}</span>
            </div>
          )}
          {employer?.address && (
            <div {...P.row}>
              <span {...P.rowKey}>주소</span>
              <span {...P.rowVal}>{employer.address}</span>
            </div>
          )}
          {employer?.phone && (
            <div {...P.row}>
              <span {...P.rowKey}>전화</span>
              <span {...P.rowVal}>{employer.phone}</span>
            </div>
          )}
          <div {...P.row}>
            <span {...P.rowKey}>발급일</span>
            <span {...P.rowVal}>{cert.doc?.issued_at ? kstDayOf(cert.doc.issued_at) : krDay(kstToday())}</span>
          </div>
        </div>
        <Stamp text={stampText(employer, me.branch)} print={print} />
      </div>

      <div {...P.meta} data-pdf-block>
        {CERT_NOTICE}
        <br />
        {srcText(cert.src)} 기준
        {cert.synced_at ? ` · ${cert.synced_at} 현재` : ""}
        {cert.doc?.doc_no ? ` · 문서번호 ${cert.doc.doc_no}` : ""}
        {cert.app_merged > 0 ? ` · 앱 결제 ${cert.app_merged}건은 체육관 기록에 이미 들어 있어 한 건으로 셌어요` : ""}
      </div>
    </div>
  );
};

/** PDF 저장 · 메일로 보내기 — 화면 밖에 A4 폭으로 그려서 뜬다(계약서와 같은 길) */
export const PayCertActions = ({ cert, onIssued }: { cert: PayCertOk; onIssued?: () => void }) => {
  const [busy, setBusy] = useState<null | "pdf" | "mail">(null);
  const ref = useRef<HTMLDivElement>(null);
  const title = `${CERT_TITLE} · ${cert.me.name} · ${periodText(cert.period)}`;

  useEffect(() => {
    if (!busy) return;
    let alive = true;
    const want = busy;
    const t = window.setTimeout(async () => {
      try {
        const root = ref.current?.firstElementChild as HTMLElement | null;
        if (!root) throw new Error("증명서를 그리지 못했어요");
        const blob = await renderContractPdf(root, {
          title,
          footer: `${CERT_TITLE}${cert.doc?.doc_no ? ` · ${cert.doc.doc_no}` : ""}`,
        });
        const how = await savePdf(blob, certFileName(cert.me.name, cert.period));
        if (!alive) return;
        if (want === "mail") {
          if (how === "downloaded") {
            const href =
              `mailto:?subject=${encodeURIComponent(mailSubject(cert.me, cert.period))}` +
              `&body=${encodeURIComponent(mailBody(cert.me, cert.period, cert.total, cert.doc?.doc_no))}`;
            window.location.href = href;
            toast.success("메일 앱이 열려요 — 받은 PDF 를 첨부해 주세요");
          } else if (how === "shared") {
            toast.success("보냈어요");
          }
        } else if (how === "downloaded") {
          toast.success("PDF 를 내려받았어요");
        }
        onIssued?.();
      } catch (e) {
        if (alive) toast.error((e as Error).message || "PDF 를 만들지 못했어요");
      } finally {
        if (alive) setBusy(null);
      }
    }, 60);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setBusy("pdf")}
          disabled={busy !== null}
          className="flex h-14 items-center justify-center gap-2 rounded-xl border border-border bg-card text-body font-bold text-foreground active:scale-[0.98] disabled:opacity-50"
        >
          <FileDown className="h-5 w-5" />
          {busy === "pdf" ? "만드는 중…" : "PDF 저장"}
        </button>
        <button
          type="button"
          onClick={() => setBusy("mail")}
          disabled={busy !== null}
          className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary text-body font-bold text-primary-foreground active:scale-[0.98] disabled:opacity-50"
        >
          <Mail className="h-5 w-5" />
          {busy === "mail" ? "만드는 중…" : "메일로 보내기"}
        </button>
      </div>
      {busy &&
        createPortal(
          <div ref={ref} aria-hidden style={{ position: "fixed", left: -12000, top: 0, width: 794, background: "#ffffff", pointerEvents: "none" }}>
            <PayCertDoc cert={cert} print />
          </div>,
          document.body,
        )}
    </>
  );
};

export default PayCertDoc;

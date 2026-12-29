/**
 * 세금 · 영수증 › 신고 준비 (2026-12-29 대표님 「다음 업그레이드 하자」 → 계획 「올려」 · 문서 docs/features/106-세금-영수증.md)
 *   신고 순서 · 빠진 자료 · 1년 매출 · 1년 비용 · 지난 현금 매출 표시 · 엑셀. 신고는 세무 담당자가 한다.
 */
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, Copy, Download } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { fmtWon } from "@/lib/opsWork";
import { saveXlsx } from "@/lib/acctExport";
import type { TaxReceipt } from "@/lib/taxReceipts";
import { CASH_NOTE, CASH_STATE_LABEL, prepYear, summarizeYear, yearMonths, yearSheets, yearText, type YearCash } from "@/lib/taxYear";
import { taxYearSample } from "@/lib/taxReceiptsSample";
import { useBizHome } from "@/services/bizLedgerService";
import { shortBranch } from "@/services/opsService";
import { useTaxActions, useTaxHome, type ReceiptSave } from "@/services/taxReceiptService";
import { useTaxYear } from "@/services/taxYearService";
import { OpsButton, fmtDay, kstToday } from "../OpsParts";
import TaxReceiptSheet, { copyText } from "./TaxReceiptSheet";

const card = "rounded-2xl border border-border bg-card p-5";
const smallBtn = "h-10 shrink-0 rounded-xl px-3 text-label font-bold active:scale-95";
const NO_RECEIPTS: TaxReceipt[] = [];

const TaxYearPanel = ({ branch, demo }: { branch: string; demo: boolean }) => {
  const today = kstToday();
  const year = prepYear(today);
  const months = useMemo(() => yearMonths(year, today), [year, today]);
  const live = !demo;
  const sample = useMemo(() => (demo ? taxYearSample(year, months) : null), [demo, year, months]);

  const bizQ = useBizHome(today.slice(0, 7), live);
  const book = bizQ.isLoading ? undefined : bizQ.data?.books.find((b) => b.branch === branch)?.id ?? null;
  const yearQ = useTaxYear(branch, book, months, live);
  const homeQ = useTaxHome(branch, `${year}-01-01`, `${year}-12-31`, live);
  const act = useTaxActions();
  const [issue, setIssue] = useState<string | null>(null);

  // 엑셀 만드는 조각은 미리 받아 둔다 — 누른 뒤에 받으면 휴대폰 공유 창이 막힌다
  useEffect(() => void import("xlsx").catch(() => undefined), []);

  const raw = sample?.raw ?? yearQ.data;
  const home = sample?.home ?? homeQ.data;
  const receipts = home?.receipts ?? NO_RECEIPTS;
  const y = useMemo(() => (raw && home ? summarizeYear(year, raw, new Map(home.marks.map((m) => [m.key, m])), home.receipts) : null), [raw, home, year]);
  const err = live ? ((bizQ.error ?? yearQ.error ?? homeQ.error) as Error | null) : null;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    if (demo) return void toast("예시 화면이라 저장하지 않아요");
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const excel = async () => {
    if (!y) return;
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();
      for (const s of yearSheets(branch, y, receipts, today)) {
        const ws = XLSX.utils.aoa_to_sheet(s.rows);
        ws["!cols"] = s.widths.map((wch) => ({ wch }));
        for (const k of Object.keys(ws)) if (k[0] !== "!" && ws[k].t === "n") ws[k].z = "#,##0";
        XLSX.utils.book_append_sheet(wb, ws, s.name);
      }
      const bytes = new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
      if ((await saveXlsx(bytes, `${shortBranch(branch)}_${year}년_신고자료.xlsx`)) === "downloaded") toast.success("엑셀을 받았어요");
    } catch {
      toast.error("엑셀을 만들지 못했어요. 다시 눌러 주세요");
    }
  };

  if (err)
    return (
      <div className={cn(card, "text-center")}>
        <p className="text-body font-bold text-foreground">1년 자료를 불러오지 못했어요</p>
        <p className="mt-1 text-label text-muted-foreground">{err.message}</p>
        <button
          type="button"
          onClick={() => {
            if (bizQ.error) void bizQ.refetch();
            if (yearQ.error) void yearQ.refetch();
            if (homeQ.error) void homeQ.refetch();
          }}
          className={cn(smallBtn, "mt-4 bg-secondary text-foreground")}
        >
          다시 불러오기
        </button>
      </div>
    );
  if (!y || !home)
    return (
      <div className="space-y-3">
        <p className="text-center text-label text-muted-foreground">{year}년 매출과 비용을 모으고 있어요</p>
        <div className="h-44 animate-pulse rounded-2xl bg-card" aria-hidden />
        <div className="h-44 animate-pulse rounded-2xl bg-card" aria-hidden />
      </div>
    );

  const next = year + 1;
  const steps = [
    { key: `prep:${next}-01`, title: "세무 담당자께 자료 보내기", by: `1월 15일까지` },
    { key: `ask:${next}-01`, title: "신고 내용 같이 확인하기", by: `1월 29일까지` },
    { key: `exempt:${next}-02`, title: "사업장현황신고 끝", by: `2월 10일까지` },
  ];

  return (
    <div className="space-y-4">
      <section className={card}>
        <p className="text-label font-bold text-muted-foreground">
          {year}년 매출 {months.length < 12 || today.slice(0, 4) === String(year) ? "(오늘까지)" : ""}
        </p>
        <p className="mt-1 text-display font-black leading-none tabular-nums text-foreground">{fmtWon(y.sum.total)}</p>
        <p className="mt-2 break-keep text-label text-muted-foreground">환불을 뺀 금액이에요. 신고는 세무 담당자가 하고, 여기서는 보낼 자료를 모아요.</p>
        <div className="mt-4 space-y-2">
          <OpsButton tone="dark" onClick={() => void excel()}>
            <Download className="h-5 w-5" /> 엑셀 받기
          </OpsButton>
          <button
            type="button"
            onClick={() => void copyText(yearText(branch, y), "보낼 글을")}
            className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-secondary text-body font-bold text-foreground active:scale-[0.99]"
          >
            <Copy className="h-4 w-4" /> 같이 보낼 글 복사
          </button>
        </div>
      </section>

      <section className={card}>
        <p className="text-body font-black text-foreground">신고 전에 확인할 것</p>
        {y.missing.length === 0 ? (
          <p className="mt-2 flex items-center gap-1.5 text-body text-foreground">
            <Check className="h-5 w-5 text-primary" /> 다 채웠어요
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {y.missing.map((m) => (
              <li key={m} className="flex gap-2 break-keep text-body text-foreground">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" /> {m}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <p className="text-body font-black text-foreground">신고 순서</p>
        <ul className="mt-1 divide-y divide-border">
          {steps.map((s, i) => {
            const done = home.done.includes(s.key);
            return (
              <li key={s.key} className="flex items-center gap-3 py-3">
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-label font-black",
                    done ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground",
                  )}
                >
                  {done ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block break-keep text-body font-bold text-foreground">{s.title}</span>
                  <span className="block text-label text-muted-foreground">{s.by}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void run(() => act.due.mutateAsync({ branch, key: s.key, done: !done }), done ? "되돌렸어요" : "끝낸 것으로 적었어요")}
                  className={cn(smallBtn, "border border-border bg-background text-foreground")}
                >
                  {done ? "되돌리기" : "끝냄"}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-1 text-label text-muted-foreground">일주일 전과 하루 전에 앱 알림이 가요.</p>
      </section>

      <section className={card}>
        <p className="text-body font-black text-foreground">현금 · 계좌이체 매출</p>
        {y.cash.length === 0 ? (
          <p className="mt-2 text-label text-muted-foreground">{year}년에는 없어요</p>
        ) : (
          <CashList
            list={y.cash}
            onMark={(c, note) =>
              void run(
                () => act.skip.mutateAsync({ branch, key: c.g.key, day: c.g.day, amount: c.g.amount, note, on: true }),
                "표시했어요",
              )
            }
            onIssue={(c) => setIssue(c.g.key)}
          />
        )}
      </section>

      <section className={card}>
        <p className="text-body font-black text-foreground">달마다 매출</p>
        <ul className="mt-2 divide-y divide-border">
          {y.months.map((m) => (
            <li key={m.month} className="flex items-baseline justify-between gap-3 py-2.5">
              <span className="w-10 shrink-0 text-body font-bold text-foreground">{Number(m.month.slice(5))}월</span>
              <span className="min-w-0 flex-1 break-keep text-label text-muted-foreground">
                {[
                  m.cash ? `현금 · 이체 ${fmtWon(m.cash)}` : "",
                  m.app ? `앱 ${fmtWon(m.app)}` : "",
                  m.other ? `섞임 · 그 밖 ${fmtWon(m.other)}` : "",
                  m.refund ? `환불 ${fmtWon(-m.refund)} 뺌` : "",
                ]
                  .filter(Boolean)
                  .join(" · ") || "모두 카드"}
              </span>
              <span className="shrink-0 text-body font-black tabular-nums text-foreground">{fmtWon(m.total)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-body font-black text-foreground">{year}년 비용</p>
          <p className="text-body font-black tabular-nums text-foreground">{fmtWon(y.cost)}</p>
        </div>
        {!y.hasBook ? (
          <p className="mt-2 break-keep text-label text-muted-foreground">이 지점과 이어진 사업자 가계부가 없어요.</p>
        ) : (
          <>
            <dl className="mt-2 space-y-1.5">
              {y.cats.map((c) => (
                <div key={c.k} className="flex items-baseline justify-between gap-3">
                  <dt className="text-body text-muted-foreground">{c.label}</dt>
                  <dd className="text-body font-bold tabular-nums text-foreground">{fmtWon(c.amount)}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 break-keep text-label text-muted-foreground">
              사업자 가계부에서 가져왔어요. 비용으로 인정되는지는 증빙을 보고 세무 담당자가 정해요.
              {y.subsidy > 0 && ` 지원금 ${fmtWon(y.subsidy)}은 수입으로 따로 적었어요.`}
            </p>
          </>
        )}
      </section>

      <TaxReceiptSheet
        open={!!issue}
        onClose={() => setIssue(null)}
        branch={branch}
        today={today}
        groups={y.cash.filter((c) => c.state !== "receipt").map((c) => c.g)}
        picked={issue}
        saving={act.save.isPending}
        onSave={async (p: ReceiptSave) => {
          if (!demo) await act.save.mutateAsync(p);
        }}
      />
    </div>
  );
};

const NOTES = [CASH_NOTE.done, CASH_NOTE.no, CASH_NOTE.wait];

const CashList = ({ list, onMark, onIssue }: { list: YearCash[]; onMark: (c: YearCash, note: string) => void; onIssue: (c: YearCash) => void }) => {
  const done = list.filter((c) => c.state === "receipt" || c.state === "skip");
  const open = list.filter((c) => c.state !== "receipt" && c.state !== "skip");
  return (
    <>
      {done.length > 0 && (
        <p className="mt-2 flex items-start gap-1.5 break-keep text-body text-foreground">
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-primary" /> 영수증을 적었거나 안 끊어도 되는 매출 {done.length}건 · {fmtWon(done.reduce((t, c) => t + c.g.amount, 0))}
        </p>
      )}
      <ul className="mt-3 space-y-2">
        {open.map((c) => (
          <li key={c.g.key} className="rounded-xl border border-border p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="break-keep text-body font-bold text-foreground">{c.g.products[0] || c.g.member || "내용 없음"}</p>
                <p className="text-label text-muted-foreground">
                  {fmtDay(c.g.day)}
                  {c.g.amount < 100_000 ? " · 10만 원 미만" : ""}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-body font-black tabular-nums text-foreground">{fmtWon(c.g.amount)}</p>
                <p className={cn("text-label font-bold", c.state === "done" ? "text-muted-foreground" : "text-orange-700")}>{CASH_STATE_LABEL[c.state]}</p>
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              {NOTES.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={CASH_STATE_LABEL[c.state] === n}
                  onClick={() => onMark(c, n)}
                  className={cn(
                    "h-10 rounded-xl border text-label font-bold active:scale-95",
                    CASH_STATE_LABEL[c.state] === n ? "border-foreground bg-foreground text-background" : "border-border bg-background text-foreground",
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <button type="button" onClick={() => onIssue(c)} className="mt-1.5 h-10 w-full text-label font-bold text-foreground underline">
              승인번호 적기
            </button>
          </li>
        ))}
      </ul>
    </>
  );
};

export default TaxYearPanel;

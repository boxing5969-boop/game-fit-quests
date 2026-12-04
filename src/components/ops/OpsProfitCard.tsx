/**
 * 153운영본부 「매출」 · 순이익 대시보드
 *   2026-11-04 대표님 "153가계부랑 연동해서 … 순이익도 계산하자" → 「매출 − 사업 비용」
 *   2026-11-28 사업자 가계부에 순이익 연결을 켠 지점(onLedger)은 비용을 가계부가 채운다 → 단추가 '가계부 보기'.
 *   2026-12-04 대표님 「인건비 세금 모두 합산해서 계산하자」 · 「총 매출 대비 인건비 몇 % 인지 임대료 몇 % 인지 등등 … 한눈에」
 *     순이익 = 매출 − 인건비(근무 탭과 같은 세전 + 사업주 4대보험 + 퇴직금 적립) − 가계부 비용(그 달 가계부 인건비 줄은 빼고)
 *     ① 순이익 + 매출의 % ② 「매출 100원 중」 막대(비용 칸 + 남는 돈) ③ 항목마다 매출 대비 % — 인건비는 안을 펼쳐 보여 준다
 *   계산은 lib/opsProfit(시험 opsProfit.test.ts) · 인건비는 hooks/useOpsLabor.
 */
import { BookOpen, FileUp } from "lucide-react";

import { cn } from "@/lib/utils";
import { fmtMan } from "@/lib/opsSales";
import { costSourceLine, type SavedCosts } from "@/lib/opsCosts";
import {
  ACCIDENT_PCT_LABEL,
  LABOR_KEY,
  PROFIT_COLOR,
  profitBar,
  profitView,
  sliceColor,
  type LaborCost,
  type ProfitSlice,
} from "@/lib/opsProfit";

const card = "rounded-2xl border border-border bg-card p-5";

const savedText = (iso: string) => {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
};

/** 매출 대비 % — 늘 소수 한 자리(줄이 맞게) */
const fmtPct = (p: number | null) => (p === null ? "—" : `${p.toFixed(1)}%`);
const pctOfSales = (n: number, sales: number) => (sales > 0 ? Math.round((n / sales) * 1000) / 10 : null);

/** 항목 한 줄 — 색 점 · 이름 · 매출 대비 %(크게) · 금액 · 매출 대비 막대 */
const SliceRow = ({ s, sales, children }: { s: ProfitSlice; sales: number; children?: React.ReactNode }) => (
  <li>
    <div className="flex items-baseline gap-2">
      <span className={cn("h-2.5 w-2.5 shrink-0 translate-y-[-1px] rounded-full", sliceColor(s.k))} aria-hidden />
      <span className="min-w-0 flex-1 truncate text-body font-bold text-foreground">{s.label}</span>
      <span className="shrink-0 text-label tabular-nums text-muted-foreground">{fmtMan(s.amount)}</span>
      <span className="w-14 shrink-0 text-right text-body font-black tabular-nums text-foreground">{fmtPct(s.pct)}</span>
    </div>
    <div className="ml-[18px] mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
      <span
        className={cn("block h-full rounded-full", sliceColor(s.k))}
        style={{ width: `${sales > 0 ? Math.min(100, (Math.max(0, s.amount) / sales) * 100) : 0}%` }}
      />
    </div>
    {children}
  </li>
);

/** 인건비 안 — 세전 · 사업주 4대보험 · 퇴직금 적립 · (그중 대신 내는 세금) */
const LaborDetail = ({ labor, sales }: { labor: LaborCost; sales: number }) => {
  const rows: Array<[string, number]> = [
    ["기본급 · 주휴수당", labor.basePay + labor.holidayPay],
    ["PT 수당", labor.ptPay],
    ["사업주 4대보험", labor.employer.total],
    ["퇴직금 적립", labor.severance],
  ];
  return (
    <div className="ml-[18px] mt-2 rounded-xl bg-sky-50 px-3 py-2.5 dark:bg-sky-500/10">
      <dl className="space-y-1">
        {rows
          .filter(([, v]) => v > 0)
          .map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-2 text-label tabular-nums">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-bold text-foreground">
                {fmtMan(v)} <span className="font-normal text-muted-foreground">· {fmtPct(pctOfSales(v, sales))}</span>
              </dd>
            </div>
          ))}
      </dl>
      {labor.withheldTax > 0 && (
        <p className="mt-1.5 border-t border-sky-200/70 pt-1.5 text-label text-muted-foreground dark:border-sky-500/20">
          그중 소득세 · 지방세 · 3.3% {fmtMan(labor.withheldTax)} — 급여에서 떼서 대신 내는 돈(위 금액에 들어 있어요)
        </p>
      )}
    </div>
  );
};

const OpsProfitCard = ({
  month,
  monthNum,
  sales,
  costs,
  labor,
  laborLoading,
  progress,
  onImport,
  onLedger,
}: {
  /** YYYY-MM */
  month: string;
  monthNum: number;
  /** 이 달 매출(환불 뺀 금액) */
  sales: number;
  costs: SavedCosts | undefined;
  /** 근무 탭과 같은 그 달 인건비 — 근무 자료가 없는 달 · 지점은 null */
  labor: LaborCost | null;
  laborLoading?: boolean;
  /** 이번 달이면 「4일까지 · 진행 중」 */
  progress?: string | null;
  onImport: () => void;
  /** 사업자 가계부가 이 지점 비용을 채울 때 — 가계부 열기 */
  onLedger?: (() => void) | null;
}) => {
  const meta = costs?.months.find((m) => m.month === month);

  if (laborLoading && !meta) return <div className="h-56 animate-pulse rounded-2xl bg-card" aria-hidden />;

  // 가계부 비용도 인건비도 없는 달 — 올리기 안내만
  if (!meta && !labor) {
    return (
      <section className={card}>
        <h2 className="text-heading font-black text-foreground">{monthNum}월 순이익</h2>
        <p className="mt-1 text-body text-foreground">
          {onLedger ? "사업자 가계부에 이 달 비용이 들어오면 순이익을 계산해요." : "153가계부 사업 장부를 올리면 이 달 사업 비용을 빼서 순이익을 계산해요."}
        </p>
        <button
          type="button"
          onClick={onLedger ?? onImport}
          className="mt-4 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-foreground text-body font-black text-background active:scale-[0.99]"
        >
          {onLedger ? <BookOpen className="h-5 w-5" /> : <FileUp className="h-5 w-5" />}
          {onLedger ? "사업자 가계부 열기" : "가계부 CSV 올리기"}
        </button>
        {!onLedger && <p className="mt-2 text-label text-muted-foreground">가계부 › 설정 › 엑셀용 CSV · 달 · 항목별 합계만 저장해요</p>}
      </section>
    );
  }

  const rows = (costs?.rows ?? []).filter((r) => r.month === month);
  const v = profitView({ sales, rows, labor });
  const bar = profitBar(v);
  const laborSlice = v.slices.find((s) => s.k === LABOR_KEY);
  const otherCost = v.costTotal - (laborSlice?.amount ?? 0);
  const spentPct = pctOfSales(v.costTotal, sales);

  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-label font-bold text-muted-foreground">
          {monthNum}월 순이익{progress ? <span className="font-normal"> · {progress}</span> : null}
        </p>
        {labor && (
          <span className="shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-micro font-bold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            인건비 · 4대보험 포함
          </span>
        )}
      </div>

      {/* ① 주인공 — 순이익 + 매출의 % */}
      <div className="mt-1 flex flex-wrap items-end gap-x-2.5 gap-y-1">
        <p className={cn("whitespace-nowrap text-title font-black tabular-nums leading-none", v.profit < 0 ? "text-destructive" : "text-foreground")}>
          {v.profit < 0 ? "-" : ""}
          {Math.abs(Math.round(v.profit)).toLocaleString("ko-KR")}
          <span className="ml-0.5 text-body">원</span>
        </p>
        {v.profitPct !== null && (
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-label font-black tabular-nums",
              v.profit < 0 ? "bg-destructive/10 text-destructive" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
            )}
          >
            매출의 {fmtPct(v.profitPct)}
          </span>
        )}
      </div>
      <p className="mt-2 text-label tabular-nums text-muted-foreground">
        매출 {fmtMan(sales)}
        {laborSlice ? ` − 인건비 ${fmtMan(laborSlice.amount)}` : ""} − {laborSlice ? "그 밖 비용" : "비용"} {fmtMan(otherCost)}
      </p>

      {/* ② 매출 100원 중 — 비용 칸 + 남는 돈 */}
      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-body font-black text-foreground">매출 100원 중</p>
          <p className="text-label tabular-nums text-muted-foreground">
            쓰는 돈 <b className="font-black text-foreground">{fmtPct(spentPct)}</b>
            {" · "}
            {bar.loss ? (
              <b className="font-black text-destructive">적자</b>
            ) : (
              <>
                남는 돈 <b className="font-black text-emerald-600 dark:text-emerald-400">{fmtPct(v.profitPct)}</b>
              </>
            )}
          </p>
        </div>
        <div
          className="mt-2 flex h-5 w-full overflow-hidden rounded-full bg-secondary"
          role="img"
          aria-label={`매출 100원 중 ${v.slices
            .slice(0, 4)
            .map((s) => `${s.label} ${fmtPct(s.pct)}`)
            .join(", ")}, 남는 돈 ${fmtPct(v.profitPct)}`}
        >
          {bar.segs.map((s) => (
            <span key={s.k} className={cn("h-full border-r-2 border-card last:border-r-0", sliceColor(s.k))} style={{ width: `${s.width}%` }} />
          ))}
          {bar.profitWidth > 0 && <span className={cn("h-full", PROFIT_COLOR)} style={{ width: `${bar.profitWidth}%` }} />}
        </div>
        {/* 막대 아래 큰 칸 이름 — 칸이 좁으면 생략 */}
        <div className="mt-1 flex w-full text-micro font-bold text-muted-foreground">
          {bar.segs.map((s) => (
            <span key={s.k} className="truncate" style={{ width: `${s.width}%` }}>
              {s.width >= 12 ? s.label : ""}
            </span>
          ))}
          {bar.profitWidth >= 12 && (
            <span className="truncate text-emerald-700 dark:text-emerald-300" style={{ width: `${bar.profitWidth}%` }}>
              남는 돈
            </span>
          )}
        </div>
      </div>

      {/* ③ 항목마다 매출 대비 % */}
      <ul className="mt-4 space-y-3">
        {v.slices.map((s) => (
          <SliceRow key={s.k} s={s} sales={sales}>
            {s.k === LABOR_KEY && labor ? <LaborDetail labor={labor} sales={sales} /> : null}
          </SliceRow>
        ))}
        <li className="border-t border-border pt-3">
          <div className="flex items-baseline gap-2">
            <span className={cn("h-2.5 w-2.5 shrink-0 translate-y-[-1px] rounded-full", v.profit < 0 ? "bg-destructive" : PROFIT_COLOR)} aria-hidden />
            <span className="min-w-0 flex-1 text-body font-black text-foreground">{v.profit < 0 ? "적자" : "남는 돈 (순이익)"}</span>
            <span className="shrink-0 text-label tabular-nums text-muted-foreground">{fmtMan(v.profit)}</span>
            <span
              className={cn(
                "w-14 shrink-0 text-right text-body font-black tabular-nums",
                v.profit < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400",
              )}
            >
              {fmtPct(v.profitPct)}
            </span>
          </div>
        </li>
      </ul>

      {/* 알림 · 출처 */}
      <div className="mt-4 space-y-1 text-label text-muted-foreground">
        {labor && (
          <p>
            인건비 = 근무 탭과 같은 값(일한 달 기준){v.ledgerPayReplaced > 0 ? ` · 가계부 인건비 · 4대보험 ${fmtMan(v.ledgerPayReplaced)}은 빼고 바꿨어요` : ""}
          </p>
        )}
        {labor && <p>사업주 4대보험 · 퇴직금은 예상이에요 — 산재 {ACCIDENT_PCT_LABEL} 어림 · 퇴직금은 주 15시간 이상 근무자만 1/12</p>}
        {!labor && <p>근무 탭 자료가 없는 달이라 가계부 인건비 그대로예요</p>}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
        <p className="min-w-0 truncate text-label text-muted-foreground">
          {meta ? costSourceLine(meta, savedText(meta.saved_at)) : "가계부 비용이 아직 없어요 — 인건비만 뺐어요"}
        </p>
        <button
          type="button"
          onClick={onLedger ?? onImport}
          className="shrink-0 rounded-full bg-secondary px-3 py-1.5 text-label font-bold text-foreground active:scale-95"
        >
          {onLedger ? "가계부 보기" : meta ? "다시 올리기" : "CSV 올리기"}
        </button>
      </div>
    </section>
  );
};

export default OpsProfitCard;

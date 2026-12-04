/**
 * 153운영본부 · 근무 — 급여 명세 카드 (2026-12-04 대표님 「주휴수당이랑 4대보험 공제 … 근로자도 정확히 알 수 있도록」)
 *   지급(기본급 · 주휴수당) → 공제(4대보험 · 소득세) → 실수령. 근무자 카드 「이번 달」(대표님 · 회계매니저) ·
 *   코치님 화면 「내 근무」(본인 것만)이 같은 카드를 쓴다. 계산은 src/lib/opsPayroll.ts · 확정은 ops_pay_confirm.
 */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { estimateIncomeTax, floor10, type HolidayWeek, type StaffPay } from "@/lib/opsPayroll";
import { fmtWon } from "@/lib/opsWork";
import { useOpsPayConfirm } from "@/services/opsPayService";
import { OPS_WEEKDAY } from "@/lib/opsWork";

const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

const weekLine = (w: HolidayWeek) => {
  switch (w.state) {
    case "paid":
      return { mark: "○", text: fmtWon(w.pay), cls: "text-foreground" };
    case "notyet":
      return { mark: "…", text: `${fmtWon(w.pay)} 예정`, cls: "text-muted-foreground" };
    case "absent":
      return { mark: "×", text: `${w.absentDays.map(md).join(" · ")} 결근`, cls: "text-red-600" };
    case "short":
      return { mark: "—", text: "주 15시간 미만", cls: "text-muted-foreground" };
    case "before_start":
      return { mark: "—", text: "입사 전", cls: "text-muted-foreground" };
    default:
      return { mark: "—", text: "퇴사 뒤", cls: "text-muted-foreground" };
  }
};

const Row = ({ label, sub, value, strong, muted }: { label: string; sub?: string; value: string; strong?: boolean; muted?: boolean }) => (
  <div className="flex items-baseline justify-between gap-3 py-1">
    <dt className={cn("min-w-0 text-body", muted ? "text-muted-foreground" : "text-foreground", strong && "font-black")}>
      {label}
      {sub && <span className="ml-1 text-label font-normal text-muted-foreground">{sub}</span>}
    </dt>
    <dd className={cn("shrink-0 tabular-nums text-body", strong ? "font-black text-foreground" : "font-bold text-foreground", muted && "text-muted-foreground")}>
      {value}
    </dd>
  </div>
);

const OpsPayStatement = ({
  pay,
  staffId,
  month,
  today,
  creditedHours,
  hourlyWage,
  canConfirm,
  confirmedBy,
  confirmedAt,
}: {
  pay: StaffPay;
  staffId: string;
  month: string;
  today: string;
  creditedHours: number;
  hourlyWage: number | null;
  /** 대표님 · 회계매니저 — 소득세 확정 */
  canConfirm: boolean;
  confirmedBy?: string | null;
  confirmedAt?: string | null;
}) => {
  const s = pay.statement;
  const ins = s.insurance;
  const m = Number(month.slice(5, 7));
  const thisMonth = today.slice(0, 7) === month.slice(0, 7);
  const [weeksOpen, setWeeksOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [tax, setTax] = useState("");
  const [dep, setDep] = useState(String(s.dependents));
  const confirm = useOpsPayConfirm();
  const paidWeeks = pay.weeks.filter((w) => w.state === "paid").length;
  const hw = pay.holidayWeekday;

  const openEdit = () => {
    setTax(String(s.incomeTax));
    setDep(String(s.dependents));
    setEdit(true);
  };
  const save = (remove = false) => {
    const t = Number(tax.replace(/[^0-9]/g, ""));
    if (!remove && (!Number.isFinite(t) || tax.trim() === "")) return toast.error("소득세 금액을 넣어 주세요");
    confirm.mutate(
      { staffId, month, incomeTax: remove ? null : t, localTax: remove ? null : floor10(t * 0.1), dependents: Number(dep) || 1 },
      {
        onSuccess: () => {
          setEdit(false);
          toast.success(remove ? "확정을 취소했어요 — 다시 예상값으로 보여요" : "확정했어요 — 근무자에게도 알렸어요");
        },
        onError: (e) => toast.error((e as Error).message),
      },
    );
  };

  return (
    <section className="rounded-2xl border border-border p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-heading font-black text-foreground">{m}월 급여 명세</h3>
        <span
          className={cn(
            "rounded-full px-2.5 py-1 text-label font-bold",
            s.taxConfirmed ? "bg-primary/10 text-primary" : "bg-secondary text-muted-foreground",
          )}
        >
          {s.taxConfirmed ? "확정" : thisMonth ? "진행 중 · 예상" : "예상"}
        </span>
      </div>

      {/* 실수령 — 주인공 */}
      <p className="mt-3 text-label font-bold text-muted-foreground">{s.taxConfirmed ? "실수령" : "실수령 예상"}</p>
      <p className="text-display font-black tabular-nums leading-none text-foreground">{fmtWon(s.net)}</p>

      <dl className="mt-4">
        <p className="text-label font-black text-muted-foreground">지급</p>
        <Row
          label="기본급"
          sub={hourlyWage != null && !s.freelance ? `${creditedHours}시간 × ${hourlyWage.toLocaleString("ko-KR")}원` : undefined}
          value={fmtWon(s.basePay)}
        />
        {pay.weeks.length > 0 && (
          <>
            <button type="button" onClick={() => setWeeksOpen((v) => !v)} className="flex w-full items-baseline justify-between gap-3 py-1 text-left">
              <span className="text-body text-foreground">
                주휴수당
                <span className="ml-1 text-label text-muted-foreground">
                  {paidWeeks}주{hw != null ? ` · 주휴일 ${OPS_WEEKDAY[hw]}요일` : ""}
                </span>
                <ChevronDown className={cn("ml-1 inline h-3.5 w-3.5 text-muted-foreground transition-transform", weeksOpen && "rotate-180")} />
              </span>
              <span className="shrink-0 tabular-nums text-body font-bold text-foreground">{fmtWon(s.holidayPay)}</span>
            </button>
            {weeksOpen && (
              <ul className="mb-1 space-y-0.5 rounded-xl bg-secondary/50 px-3 py-2">
                {pay.weeks.map((w) => {
                  const l = weekLine(w);
                  return (
                    <li key={w.holiday} className="flex justify-between gap-2 text-label tabular-nums">
                      <span className="text-muted-foreground">
                        {l.mark} {md(w.from)}~{md(w.holiday)}
                      </span>
                      <span className={l.cls}>{l.text}</span>
                    </li>
                  );
                })}
                <li className="pt-1 text-label text-muted-foreground">주 소정근로시간 15시간 이상 · 그 주 결근 없음 → (주 시간 ÷ 40) × 8시간 × 시급</li>
              </ul>
            )}
          </>
        )}
        <Row label="세전 합계" value={fmtWon(s.gross)} strong />

        <p className="mt-3 text-label font-black text-muted-foreground">공제</p>
        {s.freelance ? (
          <>
            <Row label="사업소득세 3%" value={fmtWon(s.incomeTax)} />
            <Row label="지방소득세 0.3%" value={fmtWon(s.localTax)} />
          </>
        ) : (
          <>
            {pay.insurance.pension && <Row label="국민연금 4.75%" value={ins.firstMonthSkip ? "다음 달부터" : fmtWon(ins.pension)} muted={ins.firstMonthSkip} />}
            {pay.insurance.health && <Row label="건강보험 3.595%" value={ins.firstMonthSkip ? "다음 달부터" : fmtWon(ins.health)} muted={ins.firstMonthSkip} />}
            {pay.insurance.health && <Row label="장기요양" sub="건강보험료 × 13.14%" value={ins.firstMonthSkip ? "다음 달부터" : fmtWon(ins.ltc)} muted={ins.firstMonthSkip} />}
            {pay.insurance.employment && <Row label="고용보험 0.9%" value={fmtWon(ins.employment)} />}
            <Row label="소득세" sub={s.taxConfirmed ? "확정" : `예상 · 부양가족 ${s.dependents}명`} value={fmtWon(s.incomeTax)} />
            <Row label="지방소득세" sub="소득세 × 10%" value={fmtWon(s.localTax)} />
          </>
        )}
        <Row label="공제 합계" value={fmtWon(s.deductTotal)} strong />
      </dl>

      <ul className="mt-3 space-y-1 text-label text-muted-foreground">
        {thisMonth && <li>· 이번 달은 오늘까지 근무 기준이에요{s.holidayUpcoming > 0 ? ` · 남은 주휴수당 ${fmtWon(s.holidayUpcoming)} 예정` : ""}</li>}
        {ins.firstMonthSkip && <li>· 입사한 달(1일 입사 아님)이라 국민연금 · 건강보험은 다음 달부터 빠져요</li>}
        {!s.freelance && (
          <li>· 국민연금 · 건강보험은 입사 때 신고한 월 보수로 고지돼 몇백 원 다를 수 있어요{s.taxConfirmed ? "" : " · 소득세는 간이세액표 계산식 예상값이에요"}</li>
        )}
        <li>· {pay.fromContract ? "서명한 근로계약서 기준(주휴일 · 4대보험)" : "근로계약서가 없어 시간표 기준으로 셈했어요"} · 2026년 요율</li>
        {s.taxConfirmed && confirmedAt && (
          <li>
            · {confirmedBy ? `${confirmedBy} · ` : ""}
            {new Date(confirmedAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" })} 확정
          </li>
        )}
      </ul>

      {canConfirm && !s.freelance && !thisMonth && (
        <div className="mt-3">
          {edit ? (
            <div className="space-y-2 rounded-xl bg-secondary/60 p-3">
              <p className="text-label font-bold text-foreground">이번 달 원천징수한 소득세를 넣어 주세요 (지방소득세는 10%로 자동)</p>
              <div className="flex gap-2">
                <label className="flex-1">
                  <span className="text-label text-muted-foreground">소득세(원)</span>
                  <input
                    inputMode="numeric"
                    value={tax}
                    onChange={(e) => setTax(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-border bg-background px-3 py-2 text-body tabular-nums"
                  />
                </label>
                <label className="w-24">
                  <span className="text-label text-muted-foreground">부양가족</span>
                  <select value={dep} onChange={(e) => setDep(e.target.value)} className="mt-0.5 w-full rounded-lg border border-border bg-background px-2 py-2 text-body">
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n}명
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                type="button"
                onClick={() => setTax(String(estimateIncomeTax(s.gross, Number(dep) || 1).income))}
                className="text-label font-bold text-primary underline-offset-2 active:underline"
              >
                예상값 넣기
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEdit(false)} className="flex-1 rounded-xl bg-background py-2.5 text-body font-bold text-foreground active:scale-95">
                  닫기
                </button>
                <button
                  type="button"
                  disabled={confirm.isPending}
                  onClick={() => save(false)}
                  className="flex-1 rounded-xl bg-foreground py-2.5 text-body font-black text-background active:scale-95 disabled:opacity-50"
                >
                  확정
                </button>
              </div>
              {s.taxConfirmed && (
                <button type="button" onClick={() => save(true)} className="w-full py-1 text-label text-muted-foreground underline-offset-2 active:underline">
                  확정 취소(다시 예상값으로)
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={openEdit}
              className={cn(
                "w-full rounded-xl py-3 text-body font-black active:scale-95",
                s.taxConfirmed ? "bg-secondary text-foreground" : "bg-foreground text-background",
              )}
            >
              {s.taxConfirmed ? "확정 금액 고치기" : "소득세 확정하기"}
            </button>
          )}
        </div>
      )}
    </section>
  );
};

export default OpsPayStatement;

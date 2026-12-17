/**
 * 🛒 운동복 · 락카 담기 — 수강권 결제 확인 창 · 렌탈 탭 공용 (2026-10-27 대표님 보고서 「앱 결제 장바구니」)
 *   "앱으로 결제할 때 먼저 수강권 선택 후 운동복 · 락카 결제도 물어보자 — 3개월이면 3개, 5개월이면 5개 — 한 번에 결제"
 *
 *   · 줄마다 '안 써요 / 쓸게요' — 쓰면 수강권과 같은 개월로 담기고(max), −/+ 로 줄일 수 있다 (1개월까지).
 *   · 지금 쓰고 있으면 "지금 11월 25일까지 → 결제하면 2월 23일까지"를 보여 준다 (남은 기간 뒤로 이어 붙음).
 *   · 락카 번호는 결제 후 데스크(지점장님)가 정해 준다.
 *   · 수강권 시작일을 고르면(2026-11-20) 같이 산 운동복 · 락카도 그날부터 — 지금 쓰고 있으면 그 뒤로.
 *   계산은 lib/cartPricing — 서버(payssam-create-bill · DB apply_payment_order)와 같은 식.
 */
import { Minus, Plus } from "lucide-react";
import { RENTAL_LABEL, endText, itemPeriod, rentalDays, type RentalKind } from "@/lib/cartPricing";
import { cn } from "@/lib/utils";

interface Props {
  /** 담을 수 있는 가장 긴 개월 — 수강권과 같이면 수강권 개월, 렌탈만이면 12 */
  maxMonths: number;
  /** 담은 개월 (0 = 안 씀) */
  value: Record<RentalKind, number>;
  onChange: (next: Record<RentalKind, number>) => void;
  /** 한 달 가격 — 상품이 없으면 그 줄을 숨긴다 */
  unitPrice: Partial<Record<RentalKind, number>>;
  /** 지금 끝나는 날 */
  currentEnd: Partial<Record<RentalKind, string | null>>;
  /** 같이 사는 수강권 (끝나는 날 계산용) — 렌탈만이면 없음 */
  membership?: { months: number; days: number } | null;
  /** 수강권과 같이 살 때 고른 시작일 — 있으면 그날부터 (지금 쓰고 있으면 그 뒤로). 기본 시작일이면 null */
  start?: string | null;
  today: string;
  /** 수강권 결제 창에서는 '같이 쓰실래요?' 질문 · 렌탈 탭에서는 '연장할 개월' */
  mode: "addon" | "standalone";
  /**
   * 서비스로 들어 있는 줄 — 결제 대신 이 글만 보인다(담기 · 개월 고르기 없음) · lib/rentalGift
   *   (2026-12-17 대표님 「5개월 등록한 사람들은 운동복 … 결제하지 않으셔도 이용 가능하다고 안내」 → 안내 + 결제 막기)
   */
  gifts?: Partial<Record<RentalKind, string>>;
  className?: string;
}

const won = (n: number) => n.toLocaleString("ko-KR") + "원";

const RentalAddOns = ({ maxMonths, value, onChange, unitPrice, currentEnd, membership = null, start = null, today, mode, gifts = {}, className }: Props) => {
  const kinds = (["sportswear", "locker"] as const).filter((k) => (unitPrice[k] ?? 0) > 0);
  if (kinds.length === 0) return null;
  // 1개월 수강권이면 고를 개월이 없다 — 회색 −/+ 대신 '1개월'만 (꺼진 것처럼 보이지 않게, 2026-10-27)
  const fixedMonths = mode === "addon" && maxMonths <= 1;
  // 서비스 줄은 늘 0개월(결제 안 함)
  const set = (k: RentalKind, months: number) =>
    onChange({ ...value, [k]: gifts[k] ? 0 : Math.max(0, Math.min(maxMonths, months)) });

  return (
    <section className={cn("rounded-xl border border-border bg-background p-3", className)} aria-label="운동복 · 락카 담기">
      <p className="text-body font-black text-foreground">
        {mode === "addon" ? "운동복 · 락카도 같이 쓰실래요?" : "연장할 개월을 고르세요"}
      </p>
      <p className="mt-0.5 text-label leading-relaxed text-muted-foreground">
        {/* 한 줄 (2026-10-28 리디자인) — 렌탈만 결제할 때는 가격만 */}
        한 달 {won(unitPrice[kinds[0]] ?? 0)}
        {mode === "standalone"
          ? ""
          : fixedMonths
            ? ` · 수강권과 같은 ${maxMonths}개월로 담겨요`
            : " · 수강권과 같은 개월로 담기고, 줄일 수 있어요"}
      </p>

      <div className="mt-2.5 space-y-2">
        {kinds.map((k) => {
          // 서비스로 들어 있는 줄 — 결제 · 개월 고르기 없이 안내만 (2026-12-17)
          const giftText = gifts[k];
          if (giftText) {
            return (
              <div key={k} className="rounded-xl bg-reward/10 px-3 py-2.5 ring-1 ring-inset ring-reward/40" aria-label={`${RENTAL_LABEL[k]} 서비스`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-label font-black text-foreground">{RENTAL_LABEL[k]}</p>
                    <p className="text-micro leading-relaxed text-foreground">{giftText}</p>
                  </div>
                  <span className="shrink-0 rounded-md bg-reward px-2 py-1 text-micro font-black text-reward-foreground">무료</span>
                </div>
              </div>
            );
          }
          const months = value[k] ?? 0;
          const on = months > 0;
          const unit = unitPrice[k] ?? 0;
          const cur = currentEnd[k] ?? null;
          const curActive = !!cur && cur >= today;
          const next = on ? itemPeriod({ currentEnd: cur, today, months, days: rentalDays(months, membership), start }) : null;
          return (
            <div key={k} className={cn("rounded-xl px-3 py-2.5 ring-1 ring-inset", on ? "bg-primary/5 ring-primary/40" : "bg-muted/40 ring-border")}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-label font-black text-foreground">{RENTAL_LABEL[k]}</p>
                  <p className="text-micro text-muted-foreground">
                    {curActive ? `지금 ${endText(cur!, today)}까지` : "지금 안 쓰고 있어요"}
                  </p>
                </div>
                {mode === "addon" && (
                  <div className="flex shrink-0 rounded-lg bg-background p-0.5 ring-1 ring-border" role="group" aria-label={`${RENTAL_LABEL[k]} 쓰기`}>
                    <button
                      type="button"
                      onClick={() => set(k, 0)}
                      aria-pressed={!on}
                      className={cn("rounded-md px-2.5 py-1.5 text-label font-bold", !on ? "bg-foreground text-background" : "text-muted-foreground")}
                    >
                      안 써요
                    </button>
                    <button
                      type="button"
                      onClick={() => set(k, maxMonths)}
                      aria-pressed={on}
                      className={cn("rounded-md px-2.5 py-1.5 text-label font-bold", on ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                    >
                      쓸게요
                    </button>
                  </div>
                )}
              </div>

              {on && fixedMonths && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-body font-black tabular-nums text-foreground">{months}개월</span>
                  <span className="text-label font-black tabular-nums text-foreground">{won(unit * months)}</span>
                </div>
              )}
              {(on || mode === "standalone") && !fixedMonths && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => set(k, months - 1)}
                      disabled={mode === "addon" ? months <= 1 : months <= 0}
                      aria-label={`${RENTAL_LABEL[k]} 1개월 빼기`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-background ring-1 ring-border active:scale-95 disabled:opacity-40"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="min-w-[3.5rem] text-center text-body font-black tabular-nums text-foreground">{months}개월</span>
                    <button
                      type="button"
                      onClick={() => set(k, months + 1)}
                      disabled={months >= maxMonths}
                      aria-label={`${RENTAL_LABEL[k]} 1개월 더하기`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg bg-background ring-1 ring-border active:scale-95 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="text-label font-black tabular-nums text-foreground">{won(unit * months)}</span>
                </div>
              )}
              {on && next && (
                <p className="mt-1.5 text-micro text-muted-foreground">
                  결제하면{" "}
                  <b className="text-foreground">
                    {!curActive && next.start > today ? `${endText(next.start, today)}부터 ` : ""}
                    {endText(next.end, today)}까지
                  </b>
                  {curActive ? " (남은 기간 뒤로 이어 붙여요)" : ""}
                  {k === "locker" && !curActive ? " · 락카 번호는 결제 후 데스크에서 정해 드려요" : ""}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default RentalAddOns;

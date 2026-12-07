/**
 * 진흥회 MOU 용품 칸 — 그림만 (데이터 · 결제는 KwsaAddOnCard). 2026-12-07
 *   · 글 · 숫자는 lib/kwsaPromo 한 곳 · 고른 상품에 운동복 · 락카가 들어 있으면 그 설명을 그 자리에서 펼친다.
 */
import { Check, Lock, Shirt, ShoppingBag } from "lucide-react";
import { KWSA_LOCKER_TEXT, KWSA_PERIOD_TEXT, KWSA_REQUIRED, KWSA_WEAR_TEXT, pctLabel, type KwsaOption } from "@/lib/kwsaPromo";
import { cn } from "@/lib/utils";

const won = (n: number) => n.toLocaleString("ko-KR") + "원";
const hasWear = (o: KwsaOption) => o.key === "wear" || o.key === "wearLocker" || o.key === "full";
const hasLocker = (o: KwsaOption) => o.key === "locker" || o.key === "wearLocker" || o.key === "full";

interface Props {
  options: KwsaOption[];
  /** 이미 MOU 용품을 결제했다 */
  used: boolean;
  picked: string | null;
  onPick: (id: string | null) => void;
  paying: boolean;
  onPay: (o: KwsaOption) => void;
  /** 진흥회 링크로 가입하고 막 들어왔을 때 — 칸을 강조한다 */
  highlight?: boolean;
  className?: string;
}

const KwsaAddOnView = ({ options, used, picked, onPick, paying, onPay, highlight, className }: Props) => {
  if (used) {
    return (
      <div className={cn("rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3.5", className)}>
        <p className="flex items-center gap-1.5 text-body font-bold text-foreground">
          <Check className="h-4 w-4 text-primary" /> MOU 용품 결제가 끝났어요
        </p>
        <p className="mt-1 text-label leading-relaxed text-muted-foreground">
          처음 오시는 날 데스크에서 받아 가세요. 락카 번호도 그때 알려 드려요. 더 필요한 건 데스크에 말씀해 주세요.
        </p>
      </div>
    );
  }
  if (options.length === 0) return null;
  const sel = options.find((o) => o.id === picked) ?? null;

  return (
    <section
      aria-label="진흥회 회원 MOU 기념 용품"
      className={cn(
        "overflow-hidden rounded-2xl border bg-card",
        highlight ? "border-primary ring-2 ring-primary/25" : "border-primary/30",
        className,
      )}
    >
      <div className="bg-primary/5 px-4 pb-3 pt-3.5">
        <span className="inline-flex rounded-full bg-background px-2.5 py-0.5 text-micro font-bold text-primary">생활건강체육진흥회 회원 전용</span>
        <p className="mt-1.5 text-body font-black text-foreground">MOU 기념 용품 · 수강권은 이미 결제됐어요</p>
        <p className="mt-0.5 text-label leading-snug text-muted-foreground">운동 기간 {KWSA_PERIOD_TEXT}</p>
      </div>

      <div className="space-y-3 p-4 pt-3">
        <div className="rounded-xl bg-muted/60 p-3">
          <p className="text-label font-black text-foreground">꼭 챙길 것 3가지</p>
          <ul className="mt-1.5 space-y-1">
            {KWSA_REQUIRED.map((r) => (
              <li key={r.item} className="flex gap-1.5 text-label leading-snug">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>
                  <b className="text-foreground">{r.item}</b> <span className="text-muted-foreground">· {r.note}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-label font-bold text-foreground">체육관 용품이 필요하면 골라 주세요</p>
        <div role="radiogroup" aria-label="MOU 용품" className="space-y-2">
          {options.map((o) => {
            const on = o.id === picked;
            const badge = pctLabel(o.normal, o.price);
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onPick(on ? null : o.id)}
                className={cn(
                  "w-full rounded-xl border p-3 text-left transition-all active:scale-[0.99]",
                  on ? "border-primary bg-primary/5" : "border-border bg-background",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-label font-black text-foreground">
                      {o.title}
                      {o.best && <span className="rounded-full bg-primary px-1.5 py-0.5 text-micro font-bold text-primary-foreground">제일 알뜰해요</span>}
                    </p>
                    <p className="mt-0.5 text-micro leading-snug text-muted-foreground">{o.sub}</p>
                    {o.off > 0 && (
                      <p className="mt-0.5 text-micro font-bold leading-snug text-primary">
                        {o.key === "full" ? "정가 합계" : "정가"} {won(o.normal)}에서 {won(o.off)} 할인
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    {o.off > 0 && <p className="text-micro tabular-nums text-muted-foreground line-through">{won(o.normal)}</p>}
                    <p className="text-body font-black tabular-nums text-foreground">{won(o.price)}</p>
                    {badge && <p className="text-micro font-bold text-primary">{badge}</p>}
                  </div>
                </div>
                {on && (hasWear(o) || hasLocker(o)) && (
                  <div className="mt-2 space-y-1 border-t border-border/70 pt-2">
                    {hasWear(o) && (
                      <p className="flex gap-1.5 text-micro leading-relaxed text-muted-foreground">
                        <Shirt className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /> {KWSA_WEAR_TEXT}
                      </p>
                    )}
                    {hasLocker(o) && (
                      <p className="flex gap-1.5 text-micro leading-relaxed text-muted-foreground">
                        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /> {KWSA_LOCKER_TEXT} 락카 번호는 처음 오시는 날 데스크에서 알려 드려요.
                      </p>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => sel && onPay(sel)}
          disabled={!sel || paying}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-40"
        >
          <ShoppingBag className="h-4 w-4" />
          {paying ? "결제창 여는 중…" : sel ? `${sel.title} ${won(sel.price)} 결제하기` : "용품을 고르면 결제할 수 있어요"}
        </button>
        <p className="text-micro leading-relaxed text-muted-foreground">
          MOU 가격 결제는 한 번이에요. 필요한 것을 한 번에 골라 주세요. 지금 안 골라도 괜찮고, 가지고 있는 글러브 · 붕대는 그대로 가져오시면 돼요.
          운동복 · 락카는 운동 시작일부터 3개월이에요.
        </p>
      </div>
    </section>
  );
};

export default KwsaAddOnView;

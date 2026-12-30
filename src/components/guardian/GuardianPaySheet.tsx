/**
 * 💳 보호자가 아이 수강권 결제 — 「우리 아이」 카드의 「수강권 결제하기」 (2026-11-30 대표님 「어머니가 수험생 결제하면 아이에게
 *    수강권이 들어가게 해줘」 → 계획 「그대로 만들어」).
 *
 *   · 아이 지점 · 끝나는 날 · 열린 할인(수험생) 상태는 서버 guardian_kid_pay — 연결된 보호자만 · 아이 기준 판정(결제 지킴과 같은 함수).
 *   · 결제 = payssam-create-bill { cart: { membership_product_id }, for_member: 아이 } — 주문 · 수강권 · 할인은 아이 몫,
 *     결제한 사람은 payment_orders.paid_by. 서버가 for_member 를 돌려주지 않으면(예전 서버) 결제창으로 가지 않는다.
 *   · 아이 마일리지 · 시작일 고르기 · 락카 · 운동복은 이 창에 없다(아이 앱 수강권 화면에서). 시작 = 이어서.
 *   · 수험생 할인은 아이 수험표가 확인돼야 — 아이 앱에서 올리거나 데스크에서 원본 확인(staff_exam_verify).
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { isOfflinePayBranch } from "@/lib/branchPayment";
import { dayText, itemPeriod, membershipMonths } from "@/lib/cartPricing";
import { EXAM_GIFT_TEXT, examOptions, isPromoProduct, manwon, plusLabel, type PromoProductLike } from "@/lib/examPromo";
import { PAY_BILL_TIMEOUT_MS, openPayPage, releasePayPage } from "@/lib/payPage";
import { kstToday } from "@/lib/levelPractice";
import { payBillError } from "@/lib/payBillError";
import { COOLING_OFF_TEXT } from "@/lib/refundPolicy";
import { GUARDIAN_KEY, fetchKidPayInfo } from "@/services/guardianService";
import { cn } from "@/lib/utils";

interface Product extends PromoProductLike {
  category: string;
  sort_order: number;
}

const won = (n: number) => n.toLocaleString("ko-KR") + "원";

interface Props {
  kid: { memberId: string; name: string };
  onClose: () => void;
}

const GuardianPaySheet = ({ kid, onClose }: Props) => {
  const today = kstToday();
  const [picked, setPicked] = useState<Product | null>(null);
  const [agree, setAgree] = useState(false);
  const [paying, setPaying] = useState(false);
  // 결제 링크를 만드는 동안엔 그대로 · 결제 페이지로 떠나는 중이면 풀고 닫는다 (lib/payPage)
  useModalDismiss(true, () => (paying && !releasePayPage() ? undefined : picked ? setPicked(null) : onClose()), { back: true });

  const info = useQuery({
    queryKey: [...GUARDIAN_KEY, "kidpay", kid.memberId],
    queryFn: () => fetchKidPayInfo(kid.memberId),
    staleTime: 30_000,
    retry: false,
  });
  const productsQ = useQuery({
    queryKey: ["153guardian", "products"],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Product[]> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("membership_products")
        .select("*")
        .eq("is_active", true)
        .eq("category", "membership")
        .order("sort_order", { ascending: true })
        .order("price", { ascending: true });
      if (error) throw error; // 못 읽은 것을 「상품 없음」으로 5분 기억하지 않게 (2026-12-31 검수)
      return (data as Product[]) || [];
    },
  });

  const branch = info.data?.branch ?? null;
  const list = useMemo(
    () => (productsQ.data ?? []).filter((p) => p.branch_name == null || p.branch_name === branch),
    [productsQ.data, branch],
  );
  const regular = list.filter((p) => !isPromoProduct(p));
  // 수강권 행사(수험생)만 본다 — 용품만 파는 행사(진흥회 MOU · 2026-12-07)는 이 창과 상관없다
  const promoKeys = new Set(list.filter((p) => isPromoProduct(p)).map((p) => p.promo));
  const promoState = info.data?.promos.find((x) => promoKeys.has(x.key)) ?? null;
  const openKey = info.data?.promos.find((x) => x.blocked === null && promoKeys.has(x.key))?.key ?? null;
  const promo = openKey ? list.filter((p) => p.promo === openKey) : [];
  const examOpts = [...examOptions(promo, regular, "주5회"), ...examOptions(promo, regular, "주3회")];
  const hasPromoProducts = list.some((p) => isPromoProduct(p));

  const pay = async () => {
    if (!picked || paying) return;
    setPaying(true);
    let leaving = false; // 결제 페이지로 떠나는 중에는 「여는 중」을 그대로 둔다(lib/payPage 가 푼다)
    try {
      const { data, error } = await supabase.functions.invoke("payssam-create-bill", {
        body: { cart: { membership_product_id: picked.id, sportswear_months: 0, locker_months: 0 }, for_member: kid.memberId },
        timeout: PAY_BILL_TIMEOUT_MS,
      });
      if (error) {
        toast.error((await payBillError(error)).message);
        return;
      }
      if (data?.error) {
        toast.error(String(data.error));
        return;
      }
      // 서버가 아이 몫으로 받았는지 — 예전 서버면 보호자 몫으로 결제될 수 있어 결제창으로 가지 않는다
      if (data?.for_member !== kid.memberId) {
        toast.error("지금은 보호자 결제를 할 수 없어요. 잠시 뒤 다시 해 주세요.");
        return;
      }
      if (!data?.shortUrl) {
        toast.error("결제 주소를 받지 못했어요");
        return;
      }
      leaving = true;
      await openPayPage(data.shortUrl as string, () => setPaying(false));
    } catch (e) {
      leaving = false;
      toast.error("결제 요청 실패: " + ((e as Error)?.message || ""));
    } finally {
      if (!leaving) setPaying(false);
    }
  };

  const loading = info.isLoading || productsQ.isLoading;
  const offline = isOfflinePayBranch(branch);
  const end = info.data?.membershipEnd ?? null;
  const months = picked ? membershipMonths(picked.duration_days) : 0;
  const period = picked ? itemPeriod({ currentEnd: end, today, months, days: picked.duration_days, start: null }) : null;
  const gift = picked?.promo ? Math.max(0, picked.gift_value ?? 0) : 0;

  const row = (p: Product, title: string, sub: string | null) => (
    <button
      key={p.id}
      type="button"
      onClick={() => {
        setPicked(p);
        setAgree(false);
      }}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-background px-3.5 py-3 text-left transition-all active:scale-[0.99]"
    >
      <div className="min-w-0">
        <p className="text-body font-bold text-foreground">{title}</p>
        {sub && <p className="text-label text-muted-foreground">{sub}</p>}
      </div>
      <span className="shrink-0 text-body font-black tabular-nums text-foreground">{won(p.price)}</span>
    </button>
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center" onClick={() => !paying && onClose()}>
      <div
        className="max-h-[88dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`${kid.name} 수강권 결제`}
      >
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-body font-black text-foreground">{kid.name} 수강권 결제</h3>
          <button type="button" onClick={onClose} disabled={paying} aria-label="닫기" className="rounded-lg p-1 text-muted-foreground active:scale-95 disabled:opacity-40">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-label text-muted-foreground [text-wrap:pretty]">
          보호자 카드로 결제하고, 수강권은 {kid.name} 회원 계정에 들어가요.
          {end ? ` 지금 수강권은 ${dayText(end, today)}까지예요.` : ""}
        </p>

        {loading ? (
          <p className="py-8 text-center text-body text-muted-foreground">불러오는 중...</p>
        ) : info.error ? (
          <p className="mt-4 rounded-xl bg-muted px-3 py-3 text-body text-foreground">{(info.error as Error).message}</p>
        ) : productsQ.error && !productsQ.data ? (
          <div className="py-6 text-center">
            <p className="text-body text-muted-foreground">수강권을 불러오지 못했어요.</p>
            <button type="button" onClick={() => void productsQ.refetch()} className="mt-3 h-11 rounded-xl bg-primary px-5 text-body font-bold text-primary-foreground active:scale-95">다시 불러오기</button>
          </div>
        ) : offline ? (
          <p className="mt-4 rounded-xl bg-muted px-3 py-3 text-body text-foreground">이 지점은 데스크(계좌이체 · 현장 결제)에서 결제해 주세요.</p>
        ) : !picked ? (
          <div className="mt-3 space-y-3">
            {examOpts.length > 0 && (
              <div className="rounded-2xl border border-reward/40 bg-reward/10 p-3">
                <p className="text-label font-black text-foreground">🎓 수험생 할인</p>
                <div className="mt-2 space-y-2">
                  {examOpts.map((o) =>
                    row(
                      o.product as Product,
                      `${o.product.pass_type} ${o.kind === "plus" ? plusLabel(o) : `${o.months}개월 ${o.offPct}% 할인`}`,
                      o.kind === "plus"
                        ? `월 ${manwon(o.monthly)} · 총 ${manwon(o.benefit)} 혜택${o.gift > 0 ? ` · ${EXAM_GIFT_TEXT} 증정` : ""}`
                        : `${manwon(o.saving)} 할인 · 원래 ${won(o.normal)}`,
                    ),
                  )}
                </div>
              </div>
            )}
            {hasPromoProducts && examOpts.length === 0 && (promoState?.blocked === "proof" || promoState?.blocked === "rejected") && (
              <div className="rounded-2xl border border-reward/40 bg-reward/10 p-3">
                <p className="text-label font-black text-foreground">🎓 수험생 할인을 받으려면</p>
                <p className="mt-1 text-label leading-relaxed text-foreground [text-wrap:pretty]">
                  {kid.name} 회원 앱 수강권 화면에서 수험표를 올리거나, 체육관 데스크에서 수험표 원본을 보여 주세요. 확인되면 여기에 할인 가격이 나와요.
                </p>
              </div>
            )}
            <div>
              <p className="mb-1.5 px-0.5 text-label font-bold text-foreground">수강권</p>
              <div className="space-y-2">
                {regular.map((p) =>
                  row(p, p.name, p.normal_price && p.normal_price > p.price ? `정상가 ${won(p.normal_price)}` : null),
                )}
                {regular.length === 0 && <p className="py-4 text-center text-body text-muted-foreground">결제할 수 있는 수강권이 없어요</p>}
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-3">
            <div className="rounded-xl border border-border bg-background p-3.5">
              <p className="text-body font-black text-foreground">{picked.name}</p>
              <p className="mt-0.5 text-title tabular-nums text-foreground">{won(picked.price)}</p>
              {period && (
                <p className="mt-1 text-label text-muted-foreground">
                  {dayText(period.start, today)} ~ {dayText(period.end, today)} · {months}개월
                </p>
              )}
            </div>
            {picked.promo && (
              <div className="mt-3 rounded-xl border border-reward/40 bg-reward/10 px-3 py-2.5">
                <p className="text-label leading-relaxed text-foreground">
                  처음 오는 날 데스크에 아이 수험표 원본을 보여 주세요.{gift > 0 ? ` 그때 ${EXAM_GIFT_TEXT}(${manwon(gift)} 상당)를 드려요.` : ""}
                </p>
              </div>
            )}
            <p className="mt-4 text-body font-black text-foreground">환불 규정</p>
            <p className="mt-1 text-label leading-relaxed text-muted-foreground [text-wrap:pretty]">
              중도에 그만두면 이용한 기간은 할인 전 정상가로 다시 계산하고 위약금 10%를 빼요.
              {gift > 0 ? ` 무료로 받은 ${EXAM_GIFT_TEXT}(${won(gift)})도 환불할 때 빼요.` : ""} 최종 환불액은 관장님이 확정해요. {COOLING_OFF_TEXT}
            </p>
            <label className="mt-3 flex items-center gap-2 text-body font-semibold text-foreground">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="h-4 w-4 accent-primary" />
              위 환불 규정을 확인했으며 동의합니다.
            </label>
            <button
              type="button"
              onClick={() => void pay()}
              disabled={!agree || paying}
              className={cn(
                "mt-3 w-full rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground transition-all active:scale-[0.98] disabled:opacity-40",
              )}
            >
              {paying ? "결제창 여는 중..." : `동의하고 ${won(picked.price)} 결제`}
            </button>
            <button
              type="button"
              onClick={() => setPicked(null)}
              disabled={paying}
              className="mt-2 w-full rounded-xl bg-muted py-2.5 text-body font-bold text-muted-foreground active:scale-95"
            >
              다른 수강권 고르기
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default GuardianPaySheet;

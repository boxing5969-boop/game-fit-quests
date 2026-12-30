/**
 * 생활건강체육진흥회 회원 전용 — MOU 기념 용품 칸 (수강권 화면 · 2026-12-07 대표님 · 문서 80)
 *
 *   · 진흥회 명단(DB promo_roster)에 번호가 있는 회원에게만 보인다 — my_promo_status('kwsa_2026') 가 null(받을 수 있음)이면 가격표,
 *     'used'(이미 결제)면 「결제 완료」 한 줄, 그 밖(명단에 없음 · 기간 밖 · 다른 지점)은 아무것도 안 그린다.
 *   · 수강권은 진흥회에서 이미 결제하고 와서 여기서는 용품만 판다(건너뛰어도 된다).
 *   · 결제는 기존 길 그대로(payssam-create-bill · product_id) — 서버 트리거가 명단 · 기간 · 지점 · 한 사람 한 번을 다시 본다.
 *     운동복 · 락카가 든 상품은 결제가 끝나면 DB 트리거가 진흥회 시작일(12/23)부터 3개월로 남은 기간을 적는다(락카 번호는 데스크).
 *   · 그림은 KwsaAddOnView · 숫자 · 글은 lib/kwsaPromo 한 곳.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { PAY_BILL_TIMEOUT_MS, openPayPage } from "@/lib/payPage";
import { payBillError } from "@/lib/payBillError";
import { toastPayError } from "@/lib/payErrorToast";
import { fetchMyPromoStatus } from "@/services/examPromoService";
import { KWSA_KEY, kwsaOptions, kwsaPayError, type KwsaOption, type KwsaProductLike } from "@/lib/kwsaPromo";
import KwsaAddOnView from "./KwsaAddOnView";

interface Props {
  /** 진흥회 링크로 가입하고 막 들어왔을 때(?kwsa=1) — 칸을 강조한다 */
  highlight?: boolean;
  className?: string;
}

const KwsaAddOnCard = ({ highlight, className }: Props) => {
  const { user } = useAuth();
  const [picked, setPicked] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  const statusQ = useQuery({
    queryKey: ["153kwsa", "status", user?.id ?? null],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: () => fetchMyPromoStatus(KWSA_KEY),
  });
  const blocked = statusQ.data?.blocked;
  const eligible = !!statusQ.data && (blocked === null || blocked === "used");

  const productsQ = useQuery({
    queryKey: ["153kwsa", "products"],
    enabled: eligible && blocked === null,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<KwsaProductLike[]> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any)
        .from("membership_products")
        .select("id, name, price, normal_price, is_active, promo")
        .eq("promo", KWSA_KEY)
        .eq("is_active", true);
      if (error) throw error; // 못 읽은 것을 「상품 없음」으로 5분 기억하지 않게 (2026-12-31 검수)
      return (data as KwsaProductLike[]) || [];
    },
  });

  if (!eligible) return null;

  const pay = async (o: KwsaOption) => {
    if (paying) return;
    setPaying(true);
    let leaving = false; // 결제 페이지로 떠나는 중 — 「여는 중」을 그대로 둔다(lib/payPage 가 푼다)
    try {
      const { data, error } = await supabase.functions.invoke("payssam-create-bill", { body: { product_id: o.id, use_mileage: 0 }, timeout: PAY_BILL_TIMEOUT_MS });
      if (error) {
        const why = await payBillError(error);
        await toastPayError(user?.id, { code: why.code, message: kwsaPayError(why.code, why.message) }, o.id);
        return;
      }
      if (data?.error) {
        toast.error(kwsaPayError(typeof data.code === "string" ? data.code : null, String(data.error)));
        return;
      }
      if (!data?.shortUrl) {
        toast.error("결제 주소를 받지 못했어요. 잠시 뒤 다시 해 주세요.");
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

  return (
    <KwsaAddOnView
      options={kwsaOptions(productsQ.data ?? [])}
      used={blocked === "used"}
      picked={picked}
      onPick={setPicked}
      paying={paying}
      onPay={(o) => void pay(o)}
      highlight={highlight}
      className={className}
    />
  );
};

export default KwsaAddOnCard;

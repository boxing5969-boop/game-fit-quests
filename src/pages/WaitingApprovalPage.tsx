import { Suspense, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useLocation, useNavigate } from "react-router-dom";
import { isAppPayBranch, isOfflinePayBranch } from "@/lib/branchPayment";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import OfflinePayCard from "@/components/membership/OfflinePayCard";
import NaverPayClaimCard from "@/components/membership/NaverPayClaimCard";
import { isNaverPay } from "@/lib/naverPay";
import { useMyNaverClaim } from "@/services/naverPayService";
import { payBillError } from "@/lib/payBillError";
import { toastPayError } from "@/lib/payErrorToast";
import { kstToday } from "@/lib/levelPractice";
import { PAY_BILL_TIMEOUT_MS, billBody, openPayPage, warmPayPage } from "@/lib/payPage";

const MembershipProducts = lazyWithRetry(() => import("@/components/MembershipProducts"));

// payment_orders · membership_products 는 생성 타입에 없어 any 로 부른다(RLS: 본인 주문만 읽힘)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

/** 같은 링크를 다시 쓰는 시간 — payssam-create-bill 과 같게 */
const LINK_MS = 24 * 3600 * 1000;
/** 방금 결제하고 돌아온 분에게 결제 단추를 바로 보이지 않는다 — 결제 완료 통보가 오는 데 몇 초 걸린다 */
const SETTLE_MS = 6000;

type ResumePay = { productId: string; category: string; name: string; amount: number; url: string | null };
/** open = 이어서 결제할 것이 있음 · none = 아직 주문이 없음(수강권을 고르면 된다) · done = 결제 끝 · 취소 · 데스크가 링크를 정리함 */
type WaitPay = { kind: "open"; pay: ResumePay } | { kind: "none" } | { kind: "done" };

/** 이어서 결제할 것 — 마지막 주문이 안 끝났으면 그것, 주문을 못 만들었으면 가입할 때 고른 상품 */
async function fetchWaitPay(userId: string, pickedProduct: string | null): Promise<WaitPay> {
  const { data: o, error } = await sb
    .from("payment_orders")
    .select("product_id, product_name, amount, status, short_url, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (o && !["sent", "created", "failed"].includes(o.status)) return { kind: "done" };
  const id = o?.product_id ?? pickedProduct;
  if (!id) return { kind: "none" };
  const { data: p, error: pErr } = await sb.from("membership_products").select("id, name, price, category, promo").eq("id", id).maybeSingle();
  if (pErr) throw pErr;
  if (!p) return { kind: "none" }; // 끝난 행사 · 내린 상품 — 다른 수강권을 고른다
  // 행사 상품은 늘 서버에 다시 묻는다 — 어제 만든 링크로 마감 뒤에 결제하지 않게(서버가 기간을 보고 같은 링크를 준다)
  const fresh = o?.status === "sent" && o.short_url && !p.promo && Date.now() - Date.parse(o.created_at) < LINK_MS;
  return {
    kind: "open",
    pay: fresh
      ? { productId: p.id, category: p.category, name: o.product_name || p.name, amount: Number(o.amount) || 0, url: o.short_url }
      : { productId: p.id, category: p.category, name: p.name, amount: Number(p.price) || 0, url: null },
  };
}

/**
 * 가입하면서 결제 페이지까지 갔다가 닫은 분 — 여기서 이어서 결제하거나 다른 수강권을 고른다 (2026-12-31 검수)
 *   예전엔 이 화면에 「로그아웃」밖에 없었다. 승인 전이라 수강권 화면도 안 열려서 앱으로는 다시 결제할 길이 없었다.
 */
const WaitPayCard = ({ userId, pickedProduct, newSignup, browsing, onBrowse, onNaver }: { userId: string; pickedProduct: string | null; newSignup: boolean; browsing: boolean; onBrowse: () => void; onNaver: () => void }) => {
  const [settled, setSettled] = useState(false);
  const [paying, setPaying] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(true), SETTLE_MS);
    return () => window.clearTimeout(t);
  }, []);
  const { data } = useQuery({ queryKey: ["waitPay", userId, pickedProduct], queryFn: () => fetchWaitPay(userId, pickedProduct) });
  const item = data?.kind === "open" ? data.pay : null;
  useEffect(() => {
    if (item) warmPayPage();
  }, [item]);
  if (!data || data.kind === "done") return null;
  // 주문이 없으면 앱에서 새로 가입한 분(약관 동의까지 마침)에게만 — 카카오로 들어와 승인을 기다리는 데스크 등록 회원이 두 번 내지 않게
  if (!item && !newSignup) return null;

  const browse = !browsing && (
    <button type="button" onClick={onBrowse} className="mt-2 w-full rounded-xl bg-muted py-3 text-body font-bold text-foreground active:scale-[0.98]">
      {item ? "다른 수강권 고르기" : "수강권 고르고 결제하기"}
    </button>
  );
  // 이미 낸 분이 또 내지 않게 — 데스크 등록은 여기서 알 수 없고(동기화 전), 네이버 예약은 확인 칸이 따로 있다
  const paidAlready = (
    <>
      <p className="mt-3 text-label leading-relaxed text-muted-foreground">데스크에서 이미 내셨다면 결제하지 말고 데스크에 말씀해 주세요.</p>
      <button type="button" onClick={onNaver} className="mt-1 py-1 text-label font-bold text-primary underline underline-offset-2">
        네이버로 결제하셨나요?
      </button>
    </>
  );
  if (!item)
    return (
      <div className="mx-auto mb-6 w-full max-w-sm rounded-2xl border border-border bg-card p-4 text-left">
        <p className="text-body font-bold text-foreground">앱에서 바로 결제하고 들어올 수 있어요</p>
        {browse}
        {paidAlready}
      </div>
    );

  const pay = async () => {
    if (paying) return;
    setPaying(true);
    let leaving = false;
    try {
      let url = item.url;
      if (!url) {
        const { data: r, error } = await supabase.functions.invoke("payssam-create-bill", { body: billBody(item.category, item.productId), timeout: PAY_BILL_TIMEOUT_MS });
        url = (r as { shortUrl?: string } | null)?.shortUrl ?? null;
        if (error || !url) {
          const why = error ? await payBillError(error) : { message: (r as { error?: string } | null)?.error || "결제 주소를 받지 못했어요. 잠시 뒤 다시 해 주세요.", code: null };
          await toastPayError(userId, why, item.productId);
          return;
        }
      }
      leaving = true;
      await openPayPage(url, () => setPaying(false));
    } catch (e) {
      leaving = false;
      toast.error("결제 요청 실패: " + ((e as Error)?.message || ""));
    } finally {
      if (!leaving) setPaying(false);
    }
  };
  const busy = paying || !settled;

  return (
    <div className="mx-auto mb-6 w-full max-w-sm rounded-2xl border border-border bg-card p-4 text-left">
      <p className="text-body font-bold text-foreground">아직 결제 전이라면 이어서 해 주세요</p>
      <div className="mt-2 flex items-end justify-between gap-3">
        <span className="min-w-0 text-body text-muted-foreground">{item.name}</span>
        <span className="shrink-0 text-title tabular-nums text-foreground">{item.amount.toLocaleString("ko-KR")}원</span>
      </div>
      <button
        type="button"
        onClick={() => void pay()}
        disabled={busy}
        aria-busy={busy}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-body font-bold text-primary-foreground transition-all active:scale-[0.98]"
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
        {paying ? "결제창 여는 중…" : settled ? "이어서 결제하기" : "결제를 확인하고 있어요"}
      </button>
      {settled && browse}
      {paidAlready}
    </div>
  );
};

const WaitingApprovalPage = () => {
  const { user, profile, signOut, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const { search, state } = useLocation();
  const pickedProduct = (state as { payProductId?: string } | null)?.payProductId ?? null;
  const [browsing, setBrowsing] = useState(false); // 수강권 고르기 — 수강권 화면의 가격표 · 결제를 그대로 아래에
  const priceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (browsing) priceRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [browsing]);
  // 네이버 예약 결제 손님 (/naver · 문서 87) — 확인 요청 카드 · 출입문 사진을 이 화면에서
  const { data: naverClaim } = useMyNaverClaim();
  // 데스크 등록이 앱에 들어왔는데 승인만 안 된 분 — 결제를 권하지 않는다
  const passEnd = (profile as { membership_end?: string | null } | null)?.membership_end?.slice(0, 10) ?? null;
  const hasPass = !!passEnd && passEnd >= kstToday();
  const naverFlow = isNaverPay(search) || (!!naverClaim && naverClaim.status !== "cancelled");
  const naverMatchedRef = useRef(false);
  naverMatchedRef.current = naverClaim?.status === "matched";

  // 데스크가 「맞아요」 하면 확인 줄이 matched 가 된다 — 6분이 지났어도 바로 다시 읽어 들여보낸다
  useEffect(() => {
    if (naverClaim?.status === "matched" && !profile?.is_approved) void refreshProfile();
  }, [naverClaim?.status, profile?.is_approved, refreshProfile]);

  // 결제로 가입하는 회원은 결제 완료 통보(결제선생 콜백)가 도착하는 순간 승인된다(2026-09-28).
  // 결제 직후 잠깐 이 화면에 머물 수 있으니 몇 초마다 다시 확인해, 승인되면 바로 들여보낸다.
  useEffect(() => {
    let tries = 0;
    const t = setInterval(() => {
      tries += 1;
      if (tries > 90) { clearInterval(t); return; } // 약 6분까지만
      void refreshProfile();
    }, 4000);
    return () => clearInterval(t);
  }, [refreshProfile]);

  useEffect(() => {
    if (!profile?.is_approved) return;
    let cancelled = false;
    void (async () => {
      // 방금 결제로 승인된 경우엔 결제 완료 화면으로, 아니면 홈으로.
      const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      // payment_orders 는 생성 타입에 없어 any 로 부른다(RLS: 본인 주문만 읽힘).
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data } = await (supabase as any)
        .from("payment_orders").select("id").eq("status", "paid").gte("paid_at", since).limit(1);
      if (cancelled) return;
      // 네이버 결제가 확인돼 승인됐으면 수강권 화면(확인됨 · 얼굴 출석 등록)으로
      navigate(data && data.length > 0 ? "/membership?paid=1" : naverMatchedRef.current ? "/membership?naver=1" : "/", { replace: true });
    })();
    return () => { cancelled = true; };
  }, [profile?.is_approved, navigate]);

  const handleLogout = async () => {
    await signOut();
    navigate("/", { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-8">
      <div className="animate-bounce-in text-center">
        <div className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-3xl bg-primary/20 text-display">⏳</div>
        <h1 className="mb-2 text-title font-bold text-foreground">승인 대기 중</h1>
        <p className="mb-2 text-muted-foreground">
          관장님이 가입을 승인하면 로그인할 수 있습니다.
        </p>
        {naverFlow ? (
          <>
            <p className="mb-4 text-body text-muted-foreground">
              데스크가 네이버 예약을 확인하면 자동으로 들어가요.
            </p>
            <NaverPayClaimCard className="mx-auto mb-6 w-full max-w-sm" />
          </>
        ) : isOfflinePayBranch(profile?.branch_name) ? (
          <>
            <p className="mb-2 text-body text-muted-foreground">
              소속: <span className="font-medium text-foreground">{profile?.branch_name}</span>
            </p>
            {/* 칠금점 — 앱 결제가 없다. 계좌이체 · 현장 결제 후 데스크가 승인 (2026-10-21 대표님) */}
            <OfflinePayCard branch={profile!.branch_name as string} context="waiting" className="mx-auto mb-6 max-w-sm" />
          </>
        ) : (
          <>
            <p className="mb-2 text-body text-muted-foreground">
              수강권을 결제하셨다면 결제가 확인되는 대로 자동으로 들어가요.
            </p>
            <p className="mb-6 text-body text-muted-foreground">
              소속: <span className="font-medium text-foreground">{profile?.branch_name || "미지정"}</span>
            </p>
            {user && !profile?.is_approved && isAppPayBranch(profile?.branch_name) &&
              (hasPass ? (
                <div className="mx-auto mb-6 w-full max-w-sm rounded-2xl border border-border bg-card p-4">
                  <p className="text-body font-bold text-foreground">수강권이 이미 등록돼 있어요</p>
                  <p className="mt-1 text-label leading-relaxed text-muted-foreground">결제하지 말고 데스크에 「앱 승인해 주세요」라고 말씀해 주세요.</p>
                </div>
              ) : (
                // 네이버 확인 줄을 읽은 뒤에만(undefined = 읽는 중 · 못 읽음) — 네이버로 이미 낸 분에게 결제를 권하지 않게
                naverClaim !== undefined && (
                  <WaitPayCard
                    userId={user.id}
                    pickedProduct={pickedProduct}
                    newSignup={!!(profile as { signup_agreed_at?: string | null } | null)?.signup_agreed_at}
                    browsing={browsing}
                    onBrowse={() => setBrowsing(true)}
                    onNaver={() => navigate("/waiting-approval?naver=1")}
                  />
                )
              ))}
          </>
        )}
        <button
          onClick={handleLogout}
          className="rounded-xl border border-border px-8 py-3 text-body font-medium text-muted-foreground transition-all hover:bg-muted active:scale-[0.98]"
        >
          로그아웃
        </button>
      </div>
      {browsing && !naverFlow && !hasPass && (
        <div ref={priceRef} className="min-h-screen w-full max-w-lg scroll-mt-3 py-6 text-left">
          <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-muted/60" aria-label="수강권을 불러오는 중" />}>
            <MembershipProducts passOnly />
          </Suspense>
        </div>
      )}
    </div>
  );
};

export default WaitingApprovalPage;

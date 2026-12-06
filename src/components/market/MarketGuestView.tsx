/**
 * 🛍 153 마켓 — 비회원 화면 (2026-12-07 대표님 「153마켓은 회원가입없이 쇼핑가능하게 하자 그리고 153마켓 다른 사람에게 공유가능하게해줘
 *   상품마다 홍보를통해 전국민에게판매하자」)
 *
 *   로그인하지 않았거나(또는 우리 지점 마켓이 꺼진 계정) 공개 스위치(market_public.on)가 켜져 있으면 /market 이 이 화면이다.
 *   일반가(인터넷 최저가 −5%) · 153 회원가 한 줄 · 장바구니(이 기기) · 주문서(택배 · 지점 수령 · 휴대폰 인증) · 주문 조회 · 공유.
 *   공유 링크 /m/<상품 8자>?inv=<코드> → public/m/index.html → /market?p=…&inv=… → 그 상품 창이 열린다(열어 봄 한 번 셈).
 *   결제선생에서 돌아오면 /market?paid=1&no=<주문 번호> → 주문 조회 창.
 *   예시: /market?demo=1&guest=1 (서버를 부르지 않는다). 계산 · 글 lib/marketGuest · 읽고 쓰기 services/marketGuestService.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronRight, ReceiptText, RotateCcw, ShoppingBag, ShoppingCart, Store } from "lucide-react";

import { AppPage, PageHeader } from "@/components/ui/rankingup";
import { OsBackButton, OsEmpty, OsLoading } from "@/components/os/OsParts";
import { CompareBadge, ProductThumb } from "@/components/market/MarketParts";
import MarketProductSheet from "@/components/market/MarketProductSheet";
import MarketCheckoutSheet from "@/components/market/MarketCheckoutSheet";
import MarketGuestOrdersSheet from "@/components/market/MarketGuestOrdersSheet";
import MarketShareRow from "@/components/market/MarketShareRow";
import { useAuth } from "@/contexts/AuthContext";
import { readStoredInviteCode } from "@/lib/appInvite";
import { categoriesOf, compareOf, won, type MarketCategory, type MarketProduct } from "@/lib/market153";
import {
  GUEST_FLOW,
  GUEST_SOURCE,
  addToCart,
  cartCount,
  cartRows,
  cartTotals,
  guestGuide,
  guestSellerLines,
  productByShortId,
  type CartLine,
  type MarketPublicHome,
} from "@/lib/marketGuest";
import { readShareParams } from "@/lib/marketShare";
import { rememberPostLoginPath } from "@/lib/postLoginRedirect";
import { isMarketDemo } from "@/services/marketOn";
import { readCart, usePublicMarket, writeCart } from "@/services/marketGuestService";
import { cn } from "@/lib/utils";

const GuestTile = ({ product, home, onOpen }: { product: MarketProduct; home: MarketPublicHome; onOpen: (p: MarketProduct) => void }) => {
  const compare = compareOf(product, home.today, home.staleDays);
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(product)}
        className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-card text-left shadow-elev-1 transition-transform active:scale-[0.98]"
      >
        <span className="relative block aspect-square w-full overflow-hidden">
          <ProductThumb product={product} />
          {product.soldOut && (
            <span className="absolute inset-0 flex items-center justify-center bg-background/75 text-label font-black text-foreground">품절</span>
          )}
          {product.shipOk === false && !product.soldOut && (
            <span className="absolute left-2 top-2 rounded-full bg-background/90 px-2 py-0.5 text-micro font-bold text-foreground">지점 수령</span>
          )}
        </span>
        <span className="flex flex-1 flex-col px-3 pb-3 pt-2.5">
          {product.brand && <span className="text-micro font-bold text-muted-foreground">{product.brand}</span>}
          <span className="line-clamp-2 text-label font-bold leading-snug text-foreground">{product.name}</span>
          <span className="mt-auto block pt-1.5 text-heading font-black tabular-nums tracking-tight text-foreground">{won(product.price)}</span>
          <CompareBadge compare={compare} />
        </span>
      </button>
    </li>
  );
};

const MarketGuestView = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const demo = isMarketDemo();
  // 공유 링크로 들어왔는지 — 처음 한 번만 읽는다(주소는 상품 창을 연 뒤 지운다)
  const shareRef = useRef(readShareParams(typeof window !== "undefined" ? window.location.search : ""));
  const q = usePublicMarket({ enabled: true, view: shareRef.current.view, ref: shareRef.current.ref });
  const home = q.data;

  const [cart, setCartState] = useState<CartLine[]>(() => readCart());
  const setCart = (next: CartLine[]) => {
    setCartState(next);
    writeCart(next);
  };
  const [cat, setCat] = useState<MarketCategory | "all">("all");
  const [picked, setPicked] = useState<MarketProduct | null>(null);
  const [productOpen, setProductOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const [paidNo, setPaidNo] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const guideRef = useRef<HTMLElement>(null);
  const viewDone = useRef(false);

  // 결제선생에서 돌아옴(?paid=1&no=…) → 주문 조회
  useEffect(() => {
    if (params.get("paid") !== "1") return;
    const no = (params.get("no") ?? "").toUpperCase();
    setPaidNo(/^G\d{6}-[0-9A-F]{4}$/.test(no) ? no : null);
    setOrdersOpen(true);
    const next = new URLSearchParams(params);
    next.delete("paid");
    next.delete("no");
    setParams(next, { replace: true });
  }, [params, setParams]);

  // 공유 링크로 연 상품 → 상품 창 (한 번)
  useEffect(() => {
    if (!home?.on || viewDone.current) return;
    const short = shareRef.current.view;
    if (!short) return;
    viewDone.current = true;
    const p = (home.view ? home.products.find((x) => x.id === home.view) : null) ?? productByShortId(home.products, short);
    if (p) {
      setPicked(p);
      setProductOpen(true);
    }
    const next = new URLSearchParams(params);
    next.delete("p");
    next.delete("inv");
    setParams(next, { replace: true });
  }, [home, params, setParams]);

  const cats = useMemo(() => (home ? categoriesOf(home.products) : []), [home]);
  const shown = useMemo(() => (home ? (cat === "all" ? home.products : home.products.filter((p) => p.category === cat)) : []), [home, cat]);
  useEffect(() => {
    if (cat !== "all" && home && !home.products.some((p) => p.category === cat)) setCat("all");
  }, [cat, home]);

  const rows = useMemo(() => (home ? cartRows(cart, home.products) : []), [cart, home]);
  const totals = home ? cartTotals(rows, "ship", home) : { goods: 0, shipFee: 0, total: 0, freeLeft: 0 };
  const count = cartCount(cart);
  const live = picked && home ? (home.products.find((p) => p.id === picked.id) ?? picked) : picked;
  const refCode = shareRef.current.ref ?? readStoredInviteCode();

  const openProduct = (p: MarketProduct) => {
    setPicked(p);
    setProductOpen(true);
  };
  // 담기 — 막히면(한도 · 10가지) 장바구니는 그대로 두고 그 말을 돌려준다
  const add = (line: CartLine, p: MarketProduct): string | null => {
    const r = addToCart(cart, line, p.maxQty);
    if (r.error) return r.error;
    setCart(r.cart);
    return null;
  };
  const buyNow = (line: CartLine, p: MarketProduct): string | null => {
    const e = add(line, p);
    // 이미 한도만큼 담겨 있으면 담긴 그대로 주문서로 · 10가지가 차서 못 담았으면 그 말
    if (e && !cart.some((l) => l.productId === line.productId && l.option === line.option)) return e;
    setProductOpen(false);
    window.setTimeout(() => setCheckoutOpen(true), 250);
    return null;
  };
  const memberLogin = () => {
    rememberPostLoginPath("/market");
    navigate("/");
  };
  const openGuide = () => {
    setGuideOpen(true);
    window.requestAnimationFrame(() => {
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      guideRef.current?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    });
  };
  const seller = home ? guestSellerLines(home.seller) : [];

  return (
    <AppPage
      header={
        <PageHeader
          title="153 마켓"
          sticky
          leftAction={<OsBackButton fallback={user ? "/home" : "/"} />}
          rightAction={
            <button
              type="button"
              onClick={() => {
                setPaidNo(null);
                setOrdersOpen(true);
              }}
              className="flex h-9 items-center gap-1.5 rounded-full bg-secondary px-3.5 text-label font-bold text-secondary-foreground active:scale-95"
            >
              <ReceiptText className="h-4 w-4" aria-hidden />
              주문 조회
            </button>
          }
        />
      }
    >
      {q.isLoading && <OsLoading rows={4} label="마켓 불러오는 중" />}

      {q.isError && (
        <div className="rounded-2xl bg-card px-5 py-8 text-center shadow-elev-1">
          <p className="text-body font-bold text-foreground">마켓을 불러오지 못했어요</p>
          <p className="mt-1 text-label text-muted-foreground">{q.error instanceof Error ? q.error.message : "잠시 뒤 다시 시도해 주세요"}</p>
          <button
            type="button"
            onClick={() => q.refetch()}
            className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-secondary px-4 text-label font-bold text-foreground active:scale-95"
          >
            <RotateCcw className="h-4 w-4" /> 다시 시도
          </button>
        </div>
      )}

      {home && !home.on && (
        <div className="space-y-3">
          <OsEmpty
            icon={<ShoppingBag className="h-7 w-7 text-muted-foreground" />}
            title="153 마켓은 준비 중이에요"
            line={user ? "문을 열면 전체 메뉴에서 만날 수 있어요" : "153복싱짐 회원이시면 로그인해 주세요"}
          />
          {!user && (
            <button
              type="button"
              onClick={memberLogin}
              className="flex h-12 w-full items-center justify-center rounded-2xl bg-foreground text-body font-bold text-background active:scale-[0.98]"
            >
              153복싱짐 회원 로그인
            </button>
          )}
        </div>
      )}

      {home?.on && (
        <div className={cn("space-y-4", count > 0 && "pb-20")}>
          {demo && (
            <p className="rounded-xl border border-dashed border-border bg-secondary/60 px-3.5 py-2.5 text-label leading-snug text-muted-foreground">
              <b className="font-bold text-foreground">예시 화면 (비회원)</b> · 가격은 지어낸 숫자예요. 주문 · 결제는 이 화면에서만 흉내 내요
            </p>
          )}
          {home.preview && (
            <p className="rounded-xl border border-dashed border-border bg-secondary/60 px-3.5 py-2.5 text-label leading-snug text-muted-foreground">
              <b className="font-bold text-foreground">비회원 공개 미리 보기</b> · 스위치가 꺼져 있어 손님은 아직 못 봐요. 주문은 안 돼요
            </p>
          )}

          <ol className="grid grid-cols-3 gap-1.5 rounded-2xl bg-secondary/60 p-2" aria-label="주문 방법">
            {GUEST_FLOW.map((label, i) => (
              <li key={label} className="flex flex-col items-center gap-1 rounded-xl bg-card px-1.5 py-2.5 text-center">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-micro font-black text-primary-foreground" aria-hidden>
                  {i + 1}
                </span>
                <span className="text-micro font-bold leading-tight text-foreground">{label}</span>
              </li>
            ))}
          </ol>

          <button
            type="button"
            onClick={openGuide}
            className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left shadow-elev-1 active:scale-[0.99]"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10" aria-hidden>
              <Store className="h-5 w-5 text-primary" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-body font-bold leading-snug text-foreground">{GUEST_SOURCE.line}</span>
              <span className="mt-0.5 block text-label text-muted-foreground">
                {GUEST_SOURCE.sub} · 택배비 {won(home.shipFee)} · {won(home.freeShipOver)} 이상 무료
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>

          <MarketShareRow product={null} home={home} inviteCode={null} />

          {cats.length > 1 && (
            <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="분류">
              {[{ key: "all" as const, label: "전체" }, ...cats].map((c) => (
                <button
                  key={c.key}
                  type="button"
                  role="tab"
                  aria-selected={cat === c.key}
                  onClick={() => setCat(c.key)}
                  className={cn(
                    "h-10 shrink-0 rounded-full px-4 text-label font-bold transition-colors",
                    cat === c.key ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground",
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}

          {shown.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3">
              {shown.map((p) => (
                <GuestTile key={p.id} product={p} home={home} onOpen={openProduct} />
              ))}
            </ul>
          ) : (
            <OsEmpty icon={<ShoppingBag className="h-7 w-7 text-muted-foreground" />} title="지금은 올라온 상품이 없어요" />
          )}

          {!user && (
            <button
              type="button"
              onClick={memberLogin}
              className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-4 py-3.5 text-left active:scale-[0.99]"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-body font-bold text-foreground">153복싱짐 회원이세요?</span>
                <span className="mt-0.5 block text-label text-muted-foreground">로그인하면 회원가로 살 수 있어요</span>
              </span>
              <span className="shrink-0 text-label font-bold text-primary">로그인</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          )}

          <section ref={guideRef} className="scroll-mt-20 overflow-hidden rounded-2xl border border-border bg-card">
            <button
              type="button"
              aria-expanded={guideOpen}
              onClick={() => setGuideOpen((v) => !v)}
              className="flex h-14 w-full items-center gap-2 px-4 text-left"
            >
              <span className="min-w-0 flex-1 text-body font-bold text-foreground">판매 안내</span>
              <span className="shrink-0 text-label text-muted-foreground">결제 · 배송 · 반품</span>
              <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", guideOpen && "rotate-180")} aria-hidden />
            </button>
            {guideOpen && (
              <div className="space-y-3 border-t border-border px-4 py-4">
                <dl className="space-y-3">
                  {guestGuide(home).map((g) => (
                    <div key={g.title}>
                      <dt className="text-label font-bold text-foreground">{g.title}</dt>
                      <dd className="mt-0.5 text-label leading-relaxed text-muted-foreground">{g.body}</dd>
                    </div>
                  ))}
                </dl>
                {seller.length > 0 && (
                  <div className="border-t border-border pt-3">
                    <p className="text-label font-bold text-foreground">판매자 정보</p>
                    <ul className="mt-0.5 space-y-0.5">
                      {seller.map((line) => (
                        <li key={line} className="text-label leading-relaxed text-muted-foreground">
                          {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 장바구니 띠 — 담은 게 있으면 화면 아래에 늘 */}
      {home?.on && count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-lg px-4 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] pt-2">
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            className="flex h-14 w-full items-center gap-3 rounded-2xl bg-primary px-4 text-left text-primary-foreground shadow-elev-2 active:scale-[0.99]"
          >
            <span className="relative">
              <ShoppingCart className="h-5 w-5" aria-hidden />
              <span className="absolute -right-2.5 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-background px-1 text-micro font-black tabular-nums text-foreground">
                {count}
              </span>
            </span>
            <span className="min-w-0 flex-1 pl-1 text-body font-black">주문하기</span>
            <span className="shrink-0 text-body font-black tabular-nums">{won(totals.goods)}</span>
          </button>
        </div>
      )}

      {home?.on && (
        <>
          <MarketProductSheet
            open={productOpen}
            onOpenChange={setProductOpen}
            product={live}
            home={home}
            mode="guest"
            onAddToCart={add}
            onBuyNow={buyNow}
            onMemberLogin={user ? undefined : memberLogin}
            share={{ inviteCode: null }}
          />
          <MarketCheckoutSheet
            open={checkoutOpen}
            onOpenChange={setCheckoutOpen}
            home={home}
            cart={cart}
            onCartChange={setCart}
            refCode={refCode}
            onPlaced={() => setCart([])}
            onSeeOrders={() => window.setTimeout(() => setOrdersOpen(true), 250)}
          />
        </>
      )}
      <MarketGuestOrdersSheet open={ordersOpen} onOpenChange={setOrdersOpen} initialOrderNo={paidNo} paidReturn={!!paidNo} />
    </AppPage>
  );
};

export default MarketGuestView;

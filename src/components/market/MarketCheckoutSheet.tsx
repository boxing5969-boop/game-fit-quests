/**
 * 🛍 153 마켓 — 비회원 주문서 (2026-12-07 대표님 「153마켓은 회원가입없이 쇼핑가능하게 하자」)
 *   담은 상품 → 받는 방법(택배 · 지점에서 받기) → 주소 → 주문하시는 분(휴대폰 인증) → 동의 → 금액 → 주문하기.
 *   주문은 「주문 접수」로 들어가고, 운영진이 확인하면 카카오톡으로 결제 링크(결제선생)가 간다.
 *   검사는 서버(_market_guest_order_create)와 같은 말 — lib/marketGuest checkoutError. 휴대폰 인증 · 주문은 Edge market-guest.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Minus, Plus, Truck, Store, X } from "lucide-react";

import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { ProductThumb } from "@/components/market/MarketParts";
import { won } from "@/lib/market153";
import {
  GUEST_NOTE_MAX,
  GUEST_PRIVACY_TEXT,
  GUEST_TERMS_TEXT,
  cartRows,
  cartTotals,
  checkoutError,
  digitsOf,
  emptyCheckout,
  isMobilePhone,
  phoneLabel,
  removeFromCart,
  setCartQty,
  shipBlocked,
  shortBranchName,
  type CartLine,
  type CheckoutForm,
  type GuestOrder,
  type MarketPublicHome,
} from "@/lib/marketGuest";
import { provedPhone, useGuestCheckout } from "@/services/marketGuestService";
import { cn } from "@/lib/utils";

const inputCls =
  "h-12 w-full rounded-xl border border-border bg-card px-4 text-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";

const Section = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
  <section className="space-y-2.5">
    <p className="text-label font-bold text-foreground">
      {title}
      {hint && <span className="ml-1.5 font-medium text-muted-foreground">{hint}</span>}
    </p>
    {children}
  </section>
);

const AgreeRow = ({
  checked,
  onChange,
  label,
  body,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  body: string;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          onClick={() => onChange(!checked)}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
        >
          <span
            className={cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border",
              checked ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
            )}
            aria-hidden
          >
            {checked && <Check className="h-4 w-4" strokeWidth={3} />}
          </span>
          <span className="text-label font-bold text-foreground">{label}</span>
        </button>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="flex h-8 shrink-0 items-center gap-0.5 rounded-lg px-2 text-micro font-bold text-muted-foreground"
        >
          보기 <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      {open && <p className="border-t border-border px-3 py-2.5 text-micro leading-relaxed text-muted-foreground">{body}</p>}
    </div>
  );
};

export interface MarketCheckoutSheetProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  home: MarketPublicHome;
  cart: CartLine[];
  onCartChange: (cart: CartLine[]) => void;
  /** 공유 링크를 보낸 회원 코드(이 기기에 남은 초대 코드) */
  refCode: string | null;
  /** 주문이 들어갔다 — 장바구니를 비우고 주문 조회로 */
  onPlaced: (order: GuestOrder) => void;
  onSeeOrders: () => void;
}

const MarketCheckoutSheet = ({ open, onOpenChange, home, cart, onCartChange, refCode, onPlaced, onSeeOrders }: MarketCheckoutSheetProps) => {
  const { sendCode, place, demo } = useGuestCheckout();
  const [f, setF] = useState<CheckoutForm>(() => emptyCheckout(home.pickup[0] ?? null));
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [done, setDone] = useState<GuestOrder | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDone(null);
    setF((prev) => ({ ...prev, code: "", pickup: prev.pickup || home.pickup[0] || "" }));
  }, [open, home.pickup]);

  useEffect(() => {
    if (!sentAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [sentAt]);

  const rows = useMemo(() => cartRows(cart, home.products), [cart, home.products]);
  const blocked = useMemo(() => shipBlocked(rows), [rows]);
  // 큰 기구가 있으면 지점에서 받기로
  useEffect(() => {
    if (blocked.length > 0 && f.method === "ship" && home.pickup.length > 0) setF((p) => ({ ...p, method: "pickup" }));
  }, [blocked.length, f.method, home.pickup.length]);
  const totals = cartTotals(rows, f.method, home);
  const phoneDigits = digitsOf(f.phone);
  const proved = !demo && provedPhone() === phoneDigits && isMobilePhone(f.phone);
  const waitLeft = sentAt ? Math.max(0, 60 - Math.floor((now - sentAt) / 1000)) : 0;

  const set = <K extends keyof CheckoutForm>(k: K, v: CheckoutForm[K]) => {
    setF((p) => ({ ...p, [k]: v }));
    setError(null);
  };

  const askCode = async () => {
    if (!isMobilePhone(f.phone)) {
      setError("휴대폰 번호를 다시 확인해 주세요");
      return;
    }
    try {
      await sendCode.mutateAsync(phoneDigits);
      setSentAt(Date.now());
      setNow(Date.now());
      window.setTimeout(() => codeRef.current?.focus(), 50);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const submit = async () => {
    const e = checkoutError(f, rows, home);
    if (e) {
      setError(e);
      return;
    }
    if (!proved && digitsOf(f.code).length !== 6) {
      setError(sentAt ? "휴대폰으로 받은 인증번호 6자리를 넣어 주세요" : "휴대폰 번호 옆 「인증번호 받기」를 눌러 주세요");
      return;
    }
    try {
      const r = await place.mutateAsync({ form: f, cart, ref: refCode, home });
      setDone(r.order);
      onPlaced(r.order);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[94vh]">
        <DrawerHeader className="pb-2 text-left">
          <DrawerTitle className="text-heading">{done ? "주문했어요" : "주문서"}</DrawerTitle>
          <DrawerDescription className="text-label">
            {done ? "주문을 확인하고 카카오톡으로 결제 링크를 보내 드려요" : "주문 → 카톡으로 결제 → 택배 · 지점에서 받기"}
          </DrawerDescription>
        </DrawerHeader>

        {done ? (
          <div className="space-y-4 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom,0px)+16px)]">
            <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Check className="h-6 w-6" strokeWidth={3} />
              </span>
              <p className="mt-3 text-label text-muted-foreground">주문 번호</p>
              <p className="text-title font-black tabular-nums tracking-tight text-foreground">{done.orderNo}</p>
              <p className="mt-1 text-body font-bold tabular-nums text-foreground">{won(done.amount)}</p>
            </div>
            <p className="text-label leading-relaxed text-muted-foreground">
              주문 번호와 휴대폰 번호로 언제든 「주문 조회」에서 볼 수 있어요. 결제 전에는 거기서 취소할 수도 있어요.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="flex h-14 flex-1 items-center justify-center rounded-2xl bg-secondary text-body font-bold text-secondary-foreground active:scale-[0.98]"
              >
                닫기
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onSeeOrders();
                }}
                className="flex h-14 flex-[1.4] items-center justify-center rounded-2xl bg-primary text-body font-black text-primary-foreground active:scale-[0.98]"
              >
                주문 조회
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 pb-4">
              {demo && (
                <p className="rounded-xl border border-dashed border-border bg-secondary/60 px-3.5 py-2.5 text-label leading-snug text-muted-foreground">
                  <b className="font-bold text-foreground">예시 화면</b> · 인증번호는 아무 6자리나 넣어도 돼요. 실제로 주문 · 결제되지 않아요
                </p>
              )}

              <Section title="담은 상품" hint={`${rows.length}가지`}>
                {rows.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-label text-muted-foreground">장바구니가 비어 있어요</p>
                ) : (
                  <ul className="space-y-2">
                    {rows.map((r) => (
                      <li key={`${r.line.productId}|${r.line.option ?? ""}`} className="flex gap-3 rounded-xl border border-border bg-card p-3">
                        <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-border">
                          {r.product ? <ProductThumb product={r.product} /> : <span className="block h-full w-full bg-secondary" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start gap-2">
                            <span className="min-w-0 flex-1 text-label font-bold leading-snug text-foreground">
                              {r.product ? `${r.product.brand ? `${r.product.brand} ` : ""}${r.product.name}` : "팔지 않는 상품"}
                            </span>
                            <button
                              type="button"
                              aria-label="빼기"
                              onClick={() => onCartChange(removeFromCart(cart, r.line))}
                              className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground active:bg-muted"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </span>
                          {r.line.option && <span className="block text-micro text-muted-foreground">{r.line.option}</span>}
                          {r.problem ? (
                            <span className="mt-1 block text-micro font-bold text-destructive">{r.problem}</span>
                          ) : (
                            <span className="mt-1.5 flex items-center justify-between gap-2">
                              <span className="flex items-center gap-0.5 rounded-lg border border-border">
                                <button
                                  type="button"
                                  aria-label="하나 줄이기"
                                  disabled={r.line.qty <= 1}
                                  onClick={() => onCartChange(setCartQty(cart, r.line, r.line.qty - 1, r.product?.maxQty ?? 1))}
                                  className="flex h-8 w-8 items-center justify-center text-foreground disabled:opacity-30"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-6 text-center text-label font-black tabular-nums">{r.line.qty}</span>
                                <button
                                  type="button"
                                  aria-label="하나 늘리기"
                                  disabled={r.line.qty >= (r.product?.maxQty ?? 1)}
                                  onClick={() => onCartChange(setCartQty(cart, r.line, r.line.qty + 1, r.product?.maxQty ?? 1))}
                                  className="flex h-8 w-8 items-center justify-center text-foreground disabled:opacity-30"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </span>
                              <span className="text-label font-black tabular-nums text-foreground">{won(r.amount)}</span>
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>

              <Section title="받는 방법">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={f.method === "ship"}
                    disabled={blocked.length > 0}
                    onClick={() => set("method", "ship")}
                    className={cn(
                      "flex flex-col items-start gap-1 rounded-xl border p-3 text-left disabled:opacity-40",
                      f.method === "ship" ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground",
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-label font-bold">
                      <Truck className="h-4 w-4" aria-hidden /> 택배
                    </span>
                    <span className={cn("text-micro", f.method === "ship" ? "text-background/80" : "text-muted-foreground")}>
                      {won(home.shipFee)} · {won(home.freeShipOver)} 이상 무료
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={f.method === "pickup"}
                    disabled={home.pickup.length === 0}
                    onClick={() => set("method", "pickup")}
                    className={cn(
                      "flex flex-col items-start gap-1 rounded-xl border p-3 text-left disabled:opacity-40",
                      f.method === "pickup" ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground",
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-label font-bold">
                      <Store className="h-4 w-4" aria-hidden /> 지점에서 받기
                    </span>
                    <span className={cn("text-micro", f.method === "pickup" ? "text-background/80" : "text-muted-foreground")}>
                      {home.pickup.length > 0 ? `${home.pickup.map(shortBranchName).join(" · ")} · 무료` : "지금은 없어요"}
                    </span>
                  </button>
                </div>
                {blocked.length > 0 && (
                  <p className="text-micro font-bold text-muted-foreground">큰 기구가 있어서 지점에서 받기만 할 수 있어요</p>
                )}
                {f.method === "pickup" && home.pickup.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    {home.pickup.map((b) => (
                      <button
                        key={b}
                        type="button"
                        aria-pressed={f.pickup === b}
                        onClick={() => set("pickup", b)}
                        className={cn(
                          "h-10 rounded-full px-3.5 text-label font-bold",
                          f.pickup === b ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground",
                        )}
                      >
                        {shortBranchName(b)}
                      </button>
                    ))}
                  </div>
                )}
              </Section>

              {f.method === "ship" && (
                <Section title="받으실 주소">
                  <input
                    value={f.zip}
                    onChange={(e) => set("zip", e.target.value)}
                    inputMode="numeric"
                    maxLength={5}
                    autoComplete="postal-code"
                    placeholder="우편번호 (선택)"
                    className={inputCls}
                  />
                  <input
                    value={f.addr1}
                    onChange={(e) => set("addr1", e.target.value)}
                    autoComplete="address-line1"
                    placeholder="주소 (예: 서울 강남구 테헤란로 123)"
                    className={inputCls}
                  />
                  <input
                    value={f.addr2}
                    onChange={(e) => set("addr2", e.target.value)}
                    autoComplete="address-line2"
                    placeholder="상세 주소 (동 · 호수)"
                    className={inputCls}
                  />
                  <input
                    value={f.shipMemo}
                    onChange={(e) => set("shipMemo", e.target.value)}
                    maxLength={70}
                    placeholder="배송 메모 (예: 문 앞에 놓아 주세요)"
                    className={inputCls}
                  />
                </Section>
              )}

              <Section title="주문하시는 분">
                <input
                  value={f.name}
                  onChange={(e) => set("name", e.target.value)}
                  autoComplete="name"
                  placeholder="이름"
                  className={inputCls}
                />
                <div className="flex gap-2">
                  <input
                    value={f.phone}
                    onChange={(e) => set("phone", phoneLabel(e.target.value))}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="휴대폰 번호"
                    className={cn(inputCls, "flex-1")}
                  />
                  {proved ? (
                    <span className="flex h-12 shrink-0 items-center gap-1 rounded-xl bg-primary/10 px-3 text-label font-bold text-primary">
                      <Check className="h-4 w-4" aria-hidden /> 인증됨
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void askCode()}
                      disabled={sendCode.isPending || waitLeft > 0 || !isMobilePhone(f.phone)}
                      className="h-12 shrink-0 rounded-xl bg-secondary px-3.5 text-label font-bold text-secondary-foreground active:scale-95 disabled:opacity-50"
                    >
                      {sendCode.isPending ? "보내는 중" : waitLeft > 0 ? `${waitLeft}초 뒤 다시` : sentAt ? "다시 받기" : "인증번호 받기"}
                    </button>
                  )}
                </div>
                {!proved && sentAt && (
                  <input
                    ref={codeRef}
                    value={f.code}
                    onChange={(e) => set("code", digitsOf(e.target.value).slice(0, 6))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="인증번호 6자리 (5분 안에)"
                    className={cn(inputCls, "tracking-[0.3em]")}
                  />
                )}
                <p className="text-micro leading-snug text-muted-foreground">이 번호로 카카오톡 결제 링크가 가요</p>
              </Section>

              <Section title="전할 말" hint="선택">
                <input
                  value={f.note}
                  onChange={(e) => set("note", e.target.value)}
                  maxLength={GUEST_NOTE_MAX + 20}
                  placeholder="예: 선물 포장이 되면 좋겠어요"
                  className={inputCls}
                />
              </Section>

              <Section title="동의">
                <button
                  type="button"
                  onClick={() => {
                    const all = !(f.agreePrivacy && f.agreeTerms);
                    setF((p) => ({ ...p, agreePrivacy: all, agreeTerms: all }));
                    setError(null);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl bg-secondary/60 px-3 py-3 text-left"
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border",
                      f.agreePrivacy && f.agreeTerms ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
                    )}
                    aria-hidden
                  >
                    {f.agreePrivacy && f.agreeTerms && <Check className="h-4 w-4" strokeWidth={3} />}
                  </span>
                  <span className="text-label font-bold text-foreground">모두 동의해요</span>
                </button>
                <AgreeRow
                  checked={f.agreePrivacy}
                  onChange={(v) => set("agreePrivacy", v)}
                  label="[필수] 개인정보 수집 · 이용"
                  body={GUEST_PRIVACY_TEXT}
                />
                <AgreeRow checked={f.agreeTerms} onChange={(v) => set("agreeTerms", v)} label="[필수] 구매 조건 확인" body={GUEST_TERMS_TEXT} />
              </Section>

              <Section title="결제할 금액">
                <dl className="space-y-1.5 rounded-2xl bg-secondary/60 px-4 py-3.5">
                  <div className="flex justify-between text-label text-muted-foreground">
                    <dt>상품</dt>
                    <dd className="tabular-nums">{won(totals.goods)}</dd>
                  </div>
                  <div className="flex justify-between text-label text-muted-foreground">
                    <dt>택배비</dt>
                    <dd className="tabular-nums">{totals.shipFee > 0 ? won(totals.shipFee) : "무료"}</dd>
                  </div>
                  <div className="flex justify-between border-t border-border/70 pt-2 text-body font-black text-foreground">
                    <dt>합계</dt>
                    <dd className="tabular-nums">{won(totals.total)}</dd>
                  </div>
                  {totals.freeLeft > 0 && (
                    <p className="text-micro font-bold text-primary">{won(totals.freeLeft)} 더 담으면 택배비가 무료예요</p>
                  )}
                </dl>
              </Section>
            </div>

            <div className="space-y-2 border-t border-border px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+16px)]">
              {error && (
                <p role="alert" className="text-label font-bold text-destructive">
                  {error}
                </p>
              )}
              <button
                type="button"
                onClick={() => void submit()}
                disabled={place.isPending || rows.length === 0 || home.preview}
                className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-body font-black text-primary-foreground active:scale-[0.98] disabled:opacity-50"
              >
                {home.preview ? "미리 보기 중이에요" : place.isPending ? "주문하는 중" : `주문하기 · ${won(totals.total)}`}
              </button>
              <p className="text-center text-micro text-muted-foreground">주문을 확인하면 카카오톡으로 결제 링크가 가요 · 결제 전엔 언제든 취소돼요</p>
            </div>
          </>
        )}
      </DrawerContent>
    </Drawer>
  );
};

export default MarketCheckoutSheet;

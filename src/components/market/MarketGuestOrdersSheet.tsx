/**
 * 🛍 153 마켓 — 비회원 주문 조회 (2026-12-07)
 *   주문 번호 + 휴대폰 번호로 찾는다. 이 창에서 휴대폰 인증을 했으면(30분) 그 번호의 주문을 모두 바로 보여 준다.
 *   결제 기다림이면 결제 단추(카톡으로 받은 링크와 같은 결제 페이지) · 결제 전이면 취소(두 번 눌러서) · 택배면 송장 조회.
 */
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { toast } from "sonner";

import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { GuestStatusChip, GuestSteps } from "@/components/market/MarketParts";
import { mdOfTime, won } from "@/lib/market153";
import {
  guestOrderLine,
  guestOrderTitle,
  isMobilePhone,
  isOpenGuestOrder,
  phoneLabel,
  shortBranchName,
  trackingSearchUrl,
  type GuestOrder,
} from "@/lib/marketGuest";
import { cancelGuestOrder, lookupGuestOrders, provedPhone, readMyOrderNos } from "@/services/marketGuestService";
import { cn } from "@/lib/utils";

const inputCls =
  "h-12 w-full rounded-xl border border-border bg-card px-4 text-body text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";

const GuestOrderCard = ({ order, phone, onChanged }: { order: GuestOrder; phone: string; onChanged: (o: GuestOrder) => void }) => {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const open = isOpenGuestOrder(order);
  const track = trackingSearchUrl(order.shipCompany, order.shipTrack);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);

  const cancel = async () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    try {
      const o = await cancelGuestOrder(order.orderNo, phone);
      if (o) onChanged(o);
      toast.success("주문을 취소했어요");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      setArmed(false);
    }
  };

  return (
    <li className={cn("rounded-2xl border border-border bg-card p-4", open && "shadow-elev-1")}>
      <div className="flex items-start gap-2">
        <p className={cn("min-w-0 flex-1 text-body font-bold leading-snug", open ? "text-foreground" : "text-muted-foreground")}>
          {guestOrderTitle(order)}
        </p>
        <GuestStatusChip status={order.status} />
      </div>
      <p className="mt-1 text-label tabular-nums text-muted-foreground">
        {won(order.amount)}
        {order.shipFee > 0 ? ` (택배비 ${won(order.shipFee)} 포함)` : ""} · {mdOfTime(order.createdAt)} · {order.orderNo}
      </p>
      {open && (
        <div className="mt-3">
          <GuestSteps order={order} />
        </div>
      )}
      <p className={cn("mt-3 text-label font-bold", order.status === "billed" || order.status === "arrived" ? "text-primary" : "text-foreground")}>
        {guestOrderLine(order)}
      </p>

      {order.items.length > 1 && (
        <ul className="mt-2 space-y-0.5 border-t border-border pt-2">
          {order.items.map((it) => (
            <li key={`${it.productId}|${it.option ?? ""}`} className="flex justify-between gap-2 text-micro text-muted-foreground">
              <span className="min-w-0 truncate">
                {it.name}
                {it.option ? ` · ${it.option}` : ""} × {it.qty}
              </span>
              <span className="shrink-0 tabular-nums">{won(it.amount)}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-2 text-micro text-muted-foreground">
        {order.method === "pickup" ? `받는 곳 ${shortBranchName(order.pickupBranch)}` : `받는 곳 ${order.shipAddr ?? "택배"}`}
      </p>

      {order.status === "billed" && order.payUrl && (
        <a
          href={order.payUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-primary text-body font-black text-primary-foreground active:scale-[0.98]"
        >
          {won(order.amount)} 결제하기 <ExternalLink className="h-4 w-4" aria-hidden />
        </a>
      )}
      {track && (
        <a
          href={track}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-secondary text-label font-bold text-secondary-foreground"
        >
          택배 조회 · {order.shipCompany} {order.shipTrack} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      )}
      {(order.status === "applied" || order.status === "billed") && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void cancel()}
          className={cn(
            "mt-3 h-10 w-full rounded-xl text-label font-bold transition-colors disabled:opacity-50",
            armed ? "bg-destructive text-destructive-foreground" : "bg-secondary text-muted-foreground",
          )}
        >
          {busy ? "취소하는 중" : armed ? "한 번 더 누르면 취소돼요" : "결제 전 주문 취소"}
        </button>
      )}
    </li>
  );
};

export interface MarketGuestOrdersSheetProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** 결제선생에서 돌아왔을 때(?paid=1&no=…) 처음부터 찾을 주문 번호 */
  initialOrderNo?: string | null;
  paidReturn?: boolean;
}

const MarketGuestOrdersSheet = ({ open, onOpenChange, initialOrderNo, paidReturn }: MarketGuestOrdersSheetProps) => {
  const [orderNo, setOrderNo] = useState("");
  const [phone, setPhone] = useState("");
  const [orders, setOrders] = useState<GuestOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const find = useCallback(
    async (q: { orderNo?: string; phone?: string; useProof?: boolean }) => {
      setBusy(true);
      setError(null);
      try {
        const list = await lookupGuestOrders(q);
        setOrders(list);
        if (list.length === 0) setError("주문을 찾지 못했어요. 주문 번호와 휴대폰 번호를 다시 확인해 주세요");
      } catch (e) {
        setError((e as Error).message);
        setOrders(null);
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const no = (initialOrderNo ?? readMyOrderNos()[0] ?? "").toUpperCase();
    const ph = provedPhone();
    setOrderNo(no);
    setPhone(ph ? phoneLabel(ph) : "");
    setOrders(null);
    setError(null);
    // 이 창에서 인증한 번호가 있으면 그 번호의 주문을 모두 바로
    if (ph) void find({ useProof: true });
  }, [open, initialOrderNo, find]);

  const submit = () => {
    const no = orderNo.trim().toUpperCase();
    if (!/^G\d{6}-[0-9A-F]{4}$/.test(no)) {
      setError("주문 번호를 다시 확인해 주세요 (예: G261207-1A2B)");
      return;
    }
    if (!isMobilePhone(phone)) {
      setError("휴대폰 번호를 다시 확인해 주세요");
      return;
    }
    void find({ orderNo: no, phone: phone.replace(/[^0-9]/g, "") });
  };

  const replace = (o: GuestOrder) => setOrders((list) => (list ? list.map((x) => (x.id === o.id ? o : x)) : list));
  const myNos = readMyOrderNos();

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[92vh]">
        <DrawerHeader className="pb-2 text-left">
          <DrawerTitle className="text-heading">주문 조회</DrawerTitle>
          <DrawerDescription className="text-label">주문 번호와 주문할 때 쓴 휴대폰 번호로 찾아요</DrawerDescription>
        </DrawerHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom,0px)+16px)]">
          {paidReturn && (
            <p className="rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5 text-label leading-snug text-foreground">
              결제를 마치셨다면 잠시 뒤 「결제 완료」로 바뀌어요. 그다음 상품 준비를 시작해요
            </p>
          )}
          <div className="space-y-2">
            <input
              value={orderNo}
              onChange={(e) => setOrderNo(e.target.value.toUpperCase())}
              placeholder="주문 번호 (예: G261207-1A2B)"
              autoCapitalize="characters"
              className={cn(inputCls, "tabular-nums")}
            />
            {myNos.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {myNos.slice(0, 4).map((no) => (
                  <button
                    key={no}
                    type="button"
                    onClick={() => setOrderNo(no)}
                    className={cn(
                      "h-8 rounded-full px-3 text-micro font-bold tabular-nums",
                      orderNo === no ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground",
                    )}
                  >
                    {no}
                  </button>
                ))}
              </div>
            )}
            <input
              value={phone}
              onChange={(e) => setPhone(phoneLabel(e.target.value))}
              inputMode="tel"
              autoComplete="tel"
              placeholder="휴대폰 번호"
              className={inputCls}
            />
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-foreground text-body font-bold text-background active:scale-[0.98] disabled:opacity-60"
            >
              <Search className="h-4 w-4" aria-hidden /> {busy ? "찾는 중" : "주문 찾기"}
            </button>
          </div>
          {error && (
            <p role="alert" className="text-label font-bold text-destructive">
              {error}
            </p>
          )}
          {orders && orders.length > 0 && (
            <ul className="space-y-3" aria-label="비회원 주문">
              {orders.map((o) => (
                <GuestOrderCard key={o.id} order={o} phone={phone.replace(/[^0-9]/g, "") || (provedPhone() ?? "")} onChanged={replace} />
              ))}
            </ul>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
};

export default MarketGuestOrdersSheet;

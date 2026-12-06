/**
 * 🛍 153 마켓 — 운영진 「비회원」 칸 (2026-12-07 대표님 「153마켓은 회원가입없이 쇼핑가능하게 … 상품마다 홍보를통해 전국민에게판매하자」)
 *   ① 비회원 판매 스위치 — 켜기 조건(골든챔스 확인 · 판매자 정보 · 통신판매업 신고번호 또는 면제 확인)이 다 맞아야 켜진다(대표님 · 관리자만).
 *   ② 비회원 주문 — 확인할 주문(카톡 결제 링크 보내기) → 결제 기다림 → 발주할 것 → 도착 · 보낼 것(송장) → 택배 간 것 → 끝.
 *   ③ 상품마다 홍보 — 30일 동안 공유 · 공유 링크로 열어 봄 · 비회원 주문.
 *   읽고 쓰기 services/marketGuestService · 계산 · 글 lib/marketGuest.
 */
import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Phone, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { GuestStatusChip } from "@/components/market/MarketParts";
import { mdOfTime, won, type MarketProduct } from "@/lib/market153";
import {
  SHIP_COMPANIES,
  canSendBill,
  canStaffCancel,
  guestBoardGroups,
  guestOrderTitle,
  guestStaffActions,
  phoneLabel,
  shareRanking,
  shortBranchName,
  trackingSearchUrl,
  type GuestBoard,
  type GuestOrder,
  type GuestStaffAction,
} from "@/lib/marketGuest";
import { useGuestAdminActions, useGuestBoard } from "@/services/marketGuestService";
import { cn } from "@/lib/utils";

const inputCls =
  "h-11 w-full rounded-xl border border-border bg-card px-3.5 text-label text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40";

type Actions = ReturnType<typeof useGuestAdminActions>;

// ── ① 스위치 ─────────────────────────────────────────────

const CheckRow = ({ ok, title, line, onToggle, busy }: { ok: boolean; title: string; line: string; onToggle?: () => void; busy?: boolean }) => (
  <li className="flex items-start gap-3 py-2.5">
    <span
      className={cn(
        "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-micro font-black",
        ok ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
      )}
      aria-hidden
    >
      {ok ? "✓" : "!"}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block text-label font-bold text-foreground">{title}</span>
      <span className="mt-0.5 block text-micro leading-snug text-muted-foreground">{line}</span>
    </span>
    {onToggle && (
      <button
        type="button"
        onClick={onToggle}
        disabled={busy}
        className={cn(
          "h-9 shrink-0 rounded-full px-3 text-micro font-bold disabled:opacity-50",
          ok ? "bg-secondary text-muted-foreground" : "bg-foreground text-background",
        )}
      >
        {ok ? "취소" : "확인했어요"}
      </button>
    )}
  </li>
);

const SwitchCard = ({ board, actions }: { board: GuestBoard; actions: Actions }) => {
  const c = board.conf;
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);

  const save = async (p: Record<string, unknown>, done: string) => {
    try {
      await actions.savePublic.mutateAsync(p);
      toast.success(actions.demo ? `${done} (예시)` : done);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const busy = actions.savePublic.isPending;

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-label font-bold text-muted-foreground">비회원 판매 · 로그인 없이 보고 주문</p>
          <p className="mt-0.5 text-heading font-black text-foreground">{c.on ? "켜져 있어요" : "꺼져 있어요"}</p>
          <p className="mt-0.5 text-label leading-snug text-muted-foreground">
            일반가 = 인터넷 최저가 −{c.offPct}% · 택배비 {won(c.shipFee)}({won(c.freeShipOver)} 이상 무료)
            {c.pickup.length > 0 ? ` · 지점 수령 ${c.pickup.map(shortBranchName).join(" · ")}` : ""}
          </p>
        </div>
        <span
          className={cn(
            "mt-1 inline-flex h-7 shrink-0 items-center rounded-full px-3 text-micro font-black",
            c.on ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
          )}
        >
          {c.on ? "ON" : "OFF"}
        </span>
      </div>

      <ul className="mt-2 divide-y divide-border border-t border-border">
        <CheckRow
          ok={c.supplierOk}
          title="골든챔스 확인"
          line="관장 도매가로 산 상품을 일반인에게 인터넷으로 팔고 사진을 공개로 써도 되는지(직배송 가능 여부도)"
          onToggle={board.boss ? () => void save({ supplier_ok: !c.supplierOk }, c.supplierOk ? "골든챔스 확인을 지웠어요" : "골든챔스 확인을 표시했어요") : undefined}
          busy={busy}
        />
        <CheckRow
          ok={c.sellerOk}
          title="판매자 정보"
          line={c.sellerOk ? "상호 · 대표자 · 사업자등록번호 · 주소 · 전화가 있어요(판매 안내에 보여요)" : "상호 · 대표자 · 사업자등록번호 · 주소 · 전화 중 빈 칸이 있어요"}
        />
        <CheckRow
          ok={c.mailOrderOk}
          title="통신판매업 신고"
          line={
            c.mailOrderNo
              ? `신고번호 ${c.mailOrderNo}`
              : c.mailOrderExempt
                ? "신고 면제를 확인했어요(세무사). 신고번호가 나오면 판매자 정보에 넣어요"
                : "신고번호가 없어요. 신고하거나 세무사에게 면제를 확인받아 주세요"
          }
          onToggle={
            board.boss && !c.mailOrderNo
              ? () => void save({ mail_order_exempt: !c.mailOrderExempt }, c.mailOrderExempt ? "면제 확인을 지웠어요" : "면제 확인을 표시했어요")
              : undefined
          }
          busy={busy}
        />
      </ul>

      {board.boss ? (
        <button
          type="button"
          disabled={busy || (!c.on && !c.ready)}
          onClick={() => {
            if (!armed) {
              setArmed(true);
              return;
            }
            setArmed(false);
            void save({ on: !c.on }, c.on ? "비회원 판매를 껐어요" : "비회원 판매를 켰어요 · 이제 로그인 없이 보고 주문해요");
          }}
          className={cn(
            "mt-3 flex h-12 w-full items-center justify-center rounded-xl text-body font-black active:scale-[0.98] disabled:opacity-40",
            c.on ? "bg-secondary text-foreground" : armed ? "bg-primary text-primary-foreground" : "bg-foreground text-background",
          )}
        >
          {c.on ? (armed ? "한 번 더 누르면 꺼져요" : "비회원 판매 끄기") : !c.ready ? "켜기 조건을 먼저 채워 주세요" : armed ? "한 번 더 누르면 켜져요" : "비회원 판매 켜기"}
        </button>
      ) : (
        <p className="mt-3 text-micro text-muted-foreground">스위치는 대표님 · 관리자가 켜고 꺼요</p>
      )}
      <a
        href="/market?guest=1"
        className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-secondary text-label font-bold text-secondary-foreground"
      >
        비회원 화면 보기 <ExternalLink className="h-3.5 w-3.5" aria-hidden />
      </a>
    </div>
  );
};

// ── ② 주문 ──────────────────────────────────────────────

const GuestOrderRow = ({ order, showBranch, actions }: { order: GuestOrder; showBranch: boolean; actions: Actions }) => {
  const [mode, setMode] = useState<null | "cancel" | "memo" | "ship">(null);
  const [reason, setReason] = useState("");
  const [memo, setMemo] = useState(order.staffMemo ?? "");
  const [company, setCompany] = useState<string>(SHIP_COMPANIES[0]);
  const [track, setTrack] = useState("");
  const [busy, setBusy] = useState(false);
  const steps = guestStaffActions(order);
  const primary = steps.filter((a) => a.kind === "primary");
  const backs = steps.filter((a) => a.kind === "back");
  const trackUrl = trackingSearchUrl(order.shipCompany, order.shipTrack);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(actions.demo ? `${done} (예시)` : done);
      setMode(null);
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const step = (a: GuestStaffAction) => {
    if (a.needsTrack) {
      setMode("ship");
      return;
    }
    void run(() => actions.setOrder.mutateAsync({ id: order.id, status: a.to }), `${a.label}`);
  };

  return (
    <li className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-body font-bold leading-snug text-foreground">{guestOrderTitle(order)}</p>
        <GuestStatusChip status={order.status} />
      </div>
      <p className="mt-1 text-label tabular-nums text-muted-foreground">
        {won(order.amount)}
        {order.shipFee > 0 ? ` (택배비 ${won(order.shipFee)})` : ""} · {mdOfTime(order.createdAt)} · {order.orderNo}
        {showBranch && order.branch ? ` · ${shortBranchName(order.branch)}` : ""}
      </p>

      <div className="mt-3 space-y-1.5 rounded-xl bg-secondary/60 px-3 py-2.5 text-label">
        <p className="flex items-center gap-2 font-bold text-foreground">
          {order.buyerName}
          <a href={`tel:${order.buyerPhone}`} className="inline-flex items-center gap-1 font-medium tabular-nums text-primary">
            <Phone className="h-3.5 w-3.5" aria-hidden /> {phoneLabel(order.buyerPhone)}
          </a>
        </p>
        <p className="text-muted-foreground">
          {order.method === "pickup"
            ? `지점에서 받기 · ${shortBranchName(order.pickupBranch)}`
            : `택배 · ${[order.shipZip ? `(${order.shipZip})` : null, order.shipAddr1, order.shipAddr2].filter(Boolean).join(" ")}`}
        </p>
        {order.shipMemo && <p className="text-muted-foreground">배송 메모 · {order.shipMemo}</p>}
        {order.note && <p className="text-muted-foreground">전할 말 · {order.note}</p>}
        {order.refName && <p className="text-muted-foreground">공유한 회원 · {order.refName}</p>}
        {order.paidAt && (
          <p className="text-muted-foreground">
            결제 {mdOfTime(order.paidAt)} · {order.paidVia === "link" ? "카톡 결제" : "운영진 확인"}
            {order.paidAmount != null ? ` · ${won(order.paidAmount)}` : ""}
          </p>
        )}
        {trackUrl && (
          <a href={trackUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-primary">
            송장 {order.shipCompany} {order.shipTrack} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        )}
        {order.staffMemo && mode !== "memo" && <p className="font-bold text-foreground">메모 · {order.staffMemo}</p>}
      </div>

      {order.items.length > 1 && (
        <ul className="mt-2 space-y-0.5">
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

      {/* 다음 단계 큰 단추 */}
      <div className="mt-3 space-y-2">
        {canSendBill(order) && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(
                () => actions.sendBill.mutateAsync(order.id),
                order.status === "billed" ? "카톡 결제 링크를 다시 보냈어요" : "카톡 결제 링크를 보냈어요",
              )
            }
            className="flex h-12 w-full items-center justify-center rounded-xl bg-primary text-body font-black text-primary-foreground active:scale-[0.98] disabled:opacity-50"
          >
            {order.status === "billed" ? `결제 링크 다시 보내기${order.billCount ? ` (${order.billCount}번 보냄)` : ""}` : "확인했어요 · 카톡 결제 링크 보내기"}
          </button>
        )}
        {primary.map((a) => (
          <button
            key={a.to}
            type="button"
            disabled={busy}
            onClick={() => step(a)}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-foreground text-body font-black text-background active:scale-[0.98] disabled:opacity-50"
          >
            {a.label}
          </button>
        ))}
      </div>

      {mode === "ship" && (
        <div className="mt-3 space-y-2 rounded-xl border border-border p-3">
          <div className="flex flex-wrap gap-1.5">
            {SHIP_COMPANIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCompany(c)}
                className={cn(
                  "h-8 rounded-full px-3 text-micro font-bold",
                  company === c ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground",
                )}
              >
                {c}
              </button>
            ))}
          </div>
          <input value={track} onChange={(e) => setTrack(e.target.value)} inputMode="numeric" placeholder="송장 번호" className={inputCls} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setMode(null)} className="h-10 flex-1 rounded-xl bg-secondary text-label font-bold text-secondary-foreground">
              닫기
            </button>
            <button
              type="button"
              disabled={busy || track.replace(/\s+/g, "").length < 6}
              onClick={() => void run(() => actions.setOrder.mutateAsync({ id: order.id, status: "shipped", company, track }), "택배 보냄으로 바꿨어요")}
              className="h-10 flex-[1.4] rounded-xl bg-primary text-label font-black text-primary-foreground disabled:opacity-50"
            >
              택배 보냈어요
            </button>
          </div>
        </div>
      )}

      {mode === "cancel" && (
        <div className="mt-3 space-y-2 rounded-xl border border-destructive/40 p-3">
          {order.paidAt && (
            <p className="text-micro font-bold text-destructive">
              {order.paidVia === "link" ? "결제선생에서 카드 결제를 꼭 취소해 주세요 (앱 취소만으로는 환불되지 않아요)" : "받은 돈을 돌려드렸는지 꼭 확인해 주세요"}
            </p>
          )}
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={100} placeholder="취소 사유 (손님 주문 조회에 보여요)" className={inputCls} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setMode(null)} className="h-10 flex-1 rounded-xl bg-secondary text-label font-bold text-secondary-foreground">
              닫기
            </button>
            <button
              type="button"
              disabled={busy || !reason.trim()}
              onClick={() => void run(() => actions.staffCancel.mutateAsync({ id: order.id, reason }), "주문을 취소했어요")}
              className="h-10 flex-[1.4] rounded-xl bg-destructive text-label font-black text-destructive-foreground disabled:opacity-50"
            >
              취소하기
            </button>
          </div>
        </div>
      )}

      {mode === "memo" && (
        <div className="mt-3 space-y-2">
          <input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={200} placeholder="운영진 메모 (손님에게는 안 보여요)" className={inputCls} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setMode(null)} className="h-10 flex-1 rounded-xl bg-secondary text-label font-bold text-secondary-foreground">
              닫기
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => actions.setOrder.mutateAsync({ id: order.id, status: null, memo }), "메모를 저장했어요")}
              className="h-10 flex-[1.4] rounded-xl bg-foreground text-label font-black text-background disabled:opacity-50"
            >
              저장
            </button>
          </div>
        </div>
      )}

      {/* 작은 단추 — 결제 확인(계좌 · 현장) · 되돌리기 · 메모 · 취소 */}
      {mode === null && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {backs.map((a) => (
            <button
              key={a.to}
              type="button"
              disabled={busy}
              onClick={() => step(a)}
              className="h-8 text-micro font-bold text-muted-foreground underline-offset-2 active:underline disabled:opacity-50"
            >
              {a.label}
            </button>
          ))}
          <button type="button" onClick={() => setMode("memo")} className="h-8 text-micro font-bold text-muted-foreground">
            메모
          </button>
          {canStaffCancel(order) && (
            <button type="button" onClick={() => setMode("cancel")} className="h-8 text-micro font-bold text-destructive">
              취소
            </button>
          )}
        </div>
      )}
    </li>
  );
};

// ── ③ 상품마다 홍보 ──────────────────────────────────────

const PromoStats = ({ board, products }: { board: GuestBoard; products: readonly MarketProduct[] }) => {
  const rows = useMemo(() => shareRanking(board.stats, products).slice(0, 10), [board.stats, products]);
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-5 text-center">
        <p className="text-body font-bold text-foreground">아직 공유가 없어요</p>
        <p className="mt-1 text-label text-muted-foreground">상품 창의 「상품 공유」 · 「홍보 이미지」로 퍼지면 여기에 쌓여요</p>
      </div>
    );
  }
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-label font-bold text-foreground">상품마다 홍보 · 30일</p>
      <p className="mt-0.5 text-micro text-muted-foreground">공유 · 공유 링크로 열어 봄 · 비회원 주문 숫자예요. 잘 퍼지는 상품은 홍보 이미지 · 릴스로 더 밀어 주세요</p>
      <ul className="mt-3 divide-y divide-border">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-2 py-2">
            <span className="min-w-0 flex-1 truncate text-label font-bold text-foreground">{r.name}</span>
            <span className="shrink-0 text-micro tabular-nums text-muted-foreground">
              공유 {r.share} · 열어 봄 {r.open} · <b className="font-black text-foreground">주문 {r.orders}</b>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

// ── 칸 전체 ─────────────────────────────────────────────

export interface MarketGuestPanelProps {
  branch: string | null;
  products: readonly MarketProduct[];
  showBranch: boolean;
}

const MarketGuestPanel = ({ branch, products, showBranch }: MarketGuestPanelProps) => {
  const q = useGuestBoard(branch);
  const actions = useGuestAdminActions(branch);
  const board = q.data;
  const groups = useMemo(() => (board ? guestBoardGroups(board.orders) : []), [board]);

  if (q.isLoading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="비회원 주문 불러오는 중">
        {[0, 1].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    );
  }
  if (q.isError || !board) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-6 text-center">
        <p className="text-body font-bold text-foreground">비회원 주문을 불러오지 못했어요</p>
        <button type="button" onClick={() => q.refetch()} className="mt-3 h-10 rounded-xl bg-secondary px-4 text-label font-bold text-secondary-foreground">
          다시 불러오기
        </button>
      </div>
    );
  }
  if (!board.available) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-6 text-center">
        <p className="text-body font-bold text-foreground">비회원 판매는 아직 준비 중이에요</p>
        <p className="mt-1 text-label leading-relaxed text-muted-foreground">운영 DB 에 적용하면 여기에서 스위치 · 비회원 주문 · 공유 숫자를 봐요.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SwitchCard board={board} actions={actions} />
      <div className="flex items-center justify-between">
        <p className="text-body font-bold text-foreground">비회원 주문</p>
        <button
          type="button"
          onClick={() => q.refetch()}
          aria-label="새로고침"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-secondary-foreground active:scale-95"
        >
          <RefreshCw className={cn("h-4 w-4", q.isFetching && "animate-spin")} />
        </button>
      </div>
      {groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-center">
          <p className="text-body font-bold text-foreground">아직 비회원 주문이 없어요</p>
          <p className="mt-1 text-label text-muted-foreground">손님이 주문하면 알림이 오고 여기에 떠요</p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="space-y-2.5">
            <div>
              <p className="text-label font-bold text-foreground">
                {g.title} <span className="tabular-nums text-muted-foreground">{g.orders.length}</span>
              </p>
              <p className="text-micro text-muted-foreground">{g.hint}</p>
            </div>
            <ul className="space-y-2.5">
              {g.orders.map((o) => (
                <GuestOrderRow key={o.id} order={o} showBranch={showBranch} actions={actions} />
              ))}
            </ul>
          </section>
        ))
      )}
      <PromoStats board={board} products={products} />
    </div>
  );
};

export default MarketGuestPanel;

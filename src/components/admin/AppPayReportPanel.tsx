/**
 * 💳 관리자 대시보드 「앱 결제」 칸 — 마이복서153 앱에서 결제한 회원 · 결제 시각 · 상품 · 금액
 *   (2026-12-02 대표님 「마이복서 153에서 결제한 회원정보와 언제 결제했는지 정보들을 볼수있게 해줘 관리자가」)
 *   글 · 계산은 lib/appPayReport.ts. 데이터는 payment_orders(+ items) · profiles — RLS 가 admin · super_admin 에게 전 지점을 읽게 한다.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ChevronRight, CreditCard, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { translateError } from "@/lib/errorMessages";
import { cn } from "@/lib/utils";
import { brojEntryView, type BrojEntryLite, type BrojTone } from "@/lib/brojEntry";
import {
  APP_PAY_PERIODS,
  APP_PAY_STATUS,
  appPayFrom,
  appPayTo,
  appPayWhen,
  itemLine,
  phoneTail,
  sumAppPay,
  won,
  type AppPayPeriod,
  type AppPayRow,
  type AppPayStatus,
} from "@/lib/appPayReport";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

type OrderRaw = {
  id: string;
  user_id: string;
  paid_by: string | null;
  branch_name: string | null;
  product_name: string | null;
  amount: number | null;
  list_price: number | null;
  mileage_used: number | null;
  status: AppPayStatus;
  paid_at: string | null;
  created_at: string;
  appr_card: string | null;
  appr_num: string | null;
  bill_id: string | null;
};

const STATUS_CLS: Record<AppPayStatus, string> = {
  paid: "bg-primary/10 text-primary",
  canceled: "bg-destructive/10 text-destructive",
  sent: "bg-muted text-muted-foreground",
};

// 브로제이 자동 입력 한 줄 (2026-12-08 · lib/brojEntry.ts)
const BROJ_CLS: Record<BrojTone, string> = {
  ok: "text-primary",
  wait: "text-muted-foreground",
  warn: "text-amber-600",
  bad: "text-destructive",
  muted: "text-muted-foreground",
};

async function loadAppPays(period: AppPayPeriod): Promise<AppPayRow[]> {
  const from = appPayFrom(period);
  const to = appPayTo(period);
  // 결제 완료 · 취소는 결제 시각, 대기는 만든 시각으로 기간을 본다 — 둘 다 받아 화면에서 고른다
  let q = sb
    .from("payment_orders")
    .select("id, user_id, paid_by, branch_name, product_name, amount, list_price, mileage_used, status, paid_at, created_at, appr_card, appr_num, bill_id")
    .order("created_at", { ascending: false })
    .limit(500);
  if (from) q = q.gte("created_at", new Date(Date.parse(from) - 40 * 86_400_000).toISOString());
  const { data, error } = await q;
  if (error) throw new Error(translateError(error));
  const orders = ((data ?? []) as OrderRaw[])
    .filter((o) => !(o.bill_id ?? "").startsWith("TEST-"))
    .filter((o) => {
      const at = o.paid_at ?? o.created_at;
      return (!from || at >= from) && (!to || at < to);
    });
  const ids = orders.map((o) => o.id);
  const users = [...new Set(orders.map((o) => o.user_id))];
  const [itemsRes, profRes, brojRes] = await Promise.all([
    ids.length
      ? sb.from("payment_order_items").select("order_id, kind, product_name, months, amount, start_date, end_date, reverted_at").in("order_id", ids)
      : Promise.resolve({ data: [] }),
    users.length
      ? supabase.from("profiles").select("user_id, name, nickname, phone_number").in("user_id", users)
      : Promise.resolve({ data: [] }),
    // 브로제이 자동 입력 결과 — 관리자만 읽힌다(RLS) · 못 읽으면 그 줄은 비워 둔다
    ids.length
      ? sb.from("broj_entries").select("order_id, status, note, entered_at, attempts, cancel_noticed_at, refund_status").in("order_id", ids)
      : Promise.resolve({ data: [] }),
  ]);
  const broj = new Map<string, BrojEntryLite>();
  for (const e of (brojRes.data ?? []) as (BrojEntryLite & { order_id: string })[]) broj.set(e.order_id, e);
  const prof = new Map<string, { name: string | null; nickname: string | null; phone_number: string | null }>();
  for (const p of (profRes.data ?? []) as { user_id: string; name: string | null; nickname: string | null; phone_number: string | null }[]) prof.set(p.user_id, p);
  const items = (itemsRes.data ?? []) as {
    order_id: string; kind: string; product_name: string | null; months: number | null; amount: number | null;
    start_date: string | null; end_date: string | null; reverted_at: string | null;
  }[];
  const order = { membership: 0, sportswear: 1, locker: 2 } as Record<string, number>;
  return orders.map((o) => {
    const p = prof.get(o.user_id);
    return {
      id: o.id,
      userId: o.user_id,
      memberName: p?.name || p?.nickname || "이름 없음",
      phoneTail: phoneTail(p?.phone_number),
      branch: o.branch_name ?? "",
      productName: o.product_name ?? "",
      amount: Number(o.amount ?? 0),
      listPrice: Number(o.list_price ?? o.amount ?? 0),
      mileageUsed: Number(o.mileage_used ?? 0),
      status: o.status,
      at: o.paid_at ?? o.created_at,
      paidAt: o.paid_at,
      card: o.appr_card,
      approval: o.appr_num,
      paidByOther: !!o.paid_by && o.paid_by !== o.user_id,
      broj: broj.get(o.id) ?? null,
      items: items
        .filter((i) => i.order_id === o.id)
        .sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9))
        .map((i) => ({
          kind: i.kind,
          productName: i.product_name ?? "",
          months: i.months,
          amount: Number(i.amount ?? 0),
          startDate: i.start_date,
          endDate: i.end_date,
          reverted: !!i.reverted_at,
        })),
    };
  }).sort((a, b) => (a.at < b.at ? 1 : -1));
}

const AppPayReportPanel = () => {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<AppPayPeriod>("month");
  const [branch, setBranch] = useState<string>("all");
  const [showPending, setShowPending] = useState(false);
  const [resolving, setResolving] = useState<string | null>(null);

  const q = useQuery({ queryKey: ["admin-app-pays", period], queryFn: () => loadAppPays(period), staleTime: 30_000 });

  // 데스크가 브로제이에 직접 넣었을 때 — 그 줄을 「입력 끝」으로 (DB broj_entry_resolve · 관리자만)
  const resolveBroj = async (orderId: string) => {
    setResolving(orderId);
    const { data, error } = await sb.rpc("broj_entry_resolve", { p_order: orderId });
    setResolving(null);
    if (error || !data?.ok) {
      toast.error(error ? translateError(error) : "이미 바뀐 줄이에요 · 새로고침해 주세요");
      return;
    }
    toast.success("브로제이 입력 끝으로 바꿨어요");
    void q.refetch();
  };

  const branches = useMemo(() => [...new Set((q.data ?? []).map((r) => r.branch).filter(Boolean))].sort(), [q.data]);
  // 기간을 바꿔 고른 지점이 목록에서 빠지면 「전 지점」으로 (2026-12-03 검수 — 선택칸이 숨으면 빠져나올 수 없던 것)
  const b = branches.includes(branch) ? branch : "all";
  const inBranch = useMemo(() => (q.data ?? []).filter((r) => b === "all" || r.branch === b), [q.data, b]);
  const sum = useMemo(() => sumAppPay(inBranch), [inBranch]);
  const rows = useMemo(() => inBranch.filter((r) => showPending || r.status !== "sent"), [inBranch, showPending]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="flex items-center gap-1.5 text-body font-black text-foreground">
            <CreditCard className="h-4 w-4 text-primary" /> 앱 결제
          </h2>
          <p className="text-micro text-muted-foreground">마이복서153에서 회원님이 직접 결제한 내역이에요 · 데스크 결제는 「등록」 칸</p>
        </div>
        <button
          onClick={() => q.refetch()}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-secondary px-3 py-1.5 text-micro font-bold text-secondary-foreground active:scale-95"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", q.isFetching && "animate-spin")} /> 새로고침
        </button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {APP_PAY_PERIODS.map((p) => (
          <button
            key={p.key}
            onClick={() => setPeriod(p.key)}
            className={cn(
              "shrink-0 rounded-full px-3 py-1.5 text-micro font-bold active:scale-95",
              period === p.key ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {branches.length > 1 && (
        <select
          value={b}
          onChange={(e) => setBranch(e.target.value)}
          className="w-full rounded-xl border border-border bg-card px-3 py-2 text-label text-foreground"
        >
          <option value="all">전 지점</option>
          {branches.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-card p-3 shadow-elev-1">
          <p className="text-micro font-bold text-muted-foreground">결제 금액</p>
          <p className="mt-0.5 text-title font-black text-foreground">{won(sum.paidAmount)}</p>
          <p className="text-micro text-muted-foreground">{sum.paidCount}건 · 회원 {sum.members}명</p>
        </div>
        <div className="rounded-2xl bg-card p-3 shadow-elev-1">
          <p className="text-micro font-bold text-muted-foreground">마일리지 사용 · 취소</p>
          <p className="mt-0.5 text-body font-black text-foreground">{won(sum.mileage)}</p>
          <p className="text-micro text-muted-foreground">
            취소 {sum.canceledCount}건{sum.canceledCount ? ` · ${won(sum.canceledAmount)}` : ""}
          </p>
        </div>
      </div>

      {sum.pendingCount > 0 && (
        <label className="flex items-center gap-2 px-1 text-micro text-muted-foreground">
          <input type="checkbox" checked={showPending} onChange={(e) => setShowPending(e.target.checked)} />
          결제 대기(링크만 만들고 아직 결제 안 함) {sum.pendingCount}건도 보기
        </label>
      )}

      {q.isLoading ? (
        <p className="py-8 text-center text-label text-muted-foreground">불러오는 중...</p>
      ) : q.error ? (
        <p className="py-8 text-center text-label text-destructive">{(q.error as Error).message}</p>
      ) : rows.length === 0 ? (
        <p className="py-8 text-center text-label text-muted-foreground">이 기간에 앱 결제가 없어요</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => {
            const bv = brojEntryView(r.broj, { status: r.status, branch: r.branch, paidAt: r.paidAt });
            return (
            <li key={r.id}>
              <button
                onClick={() => navigate(`/manager/member/${r.userId}`)}
                className="w-full rounded-2xl bg-card p-3 text-left shadow-elev-1 transition-all active:scale-[0.99]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-body font-black text-foreground">
                      {r.memberName}
                      {r.phoneTail && <span className="ml-1 text-micro font-bold text-muted-foreground">({r.phoneTail})</span>}
                    </p>
                    <p className="text-micro text-muted-foreground">
                      {appPayWhen(r.at)} · {r.branch.replace("153복싱짐 ", "")}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={cn("text-body font-black", r.status === "canceled" ? "text-muted-foreground line-through" : "text-foreground")}>
                      {won(r.amount)}
                    </p>
                    <span className={cn("inline-block rounded-full px-2 py-0.5 text-micro font-bold", STATUS_CLS[r.status])}>
                      {APP_PAY_STATUS[r.status]}
                    </span>
                  </div>
                </div>
                <div className="mt-2 space-y-0.5 border-t border-border pt-2">
                  {(r.items.length ? r.items.map(itemLine) : [r.productName]).map((line, i) => (
                    <p key={i} className="text-label text-foreground">{line}</p>
                  ))}
                  {bv && (
                    <p className={cn("text-micro font-bold", BROJ_CLS[bv.tone])}>
                      {bv.label}
                      {bv.note && <span className="block font-normal text-muted-foreground">{bv.note}</span>}
                    </p>
                  )}
                  <p className="flex items-center justify-between text-micro text-muted-foreground">
                    <span>
                      {r.mileageUsed > 0 ? `마일리지 ${won(r.mileageUsed)} 사용 · ` : ""}
                      {r.listPrice > r.amount + r.mileageUsed ? `정가 ${won(r.listPrice)} · ` : ""}
                      {r.card ?? ""}
                      {r.approval ? ` 승인 ${r.approval}` : ""}
                      {r.paidByOther ? " · 보호자 결제" : ""}
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  </p>
                </div>
              </button>
              {bv?.canResolve && (
                <button
                  onClick={() => void resolveBroj(r.id)}
                  disabled={resolving === r.id}
                  className="mt-1 w-full rounded-xl bg-secondary px-3 py-2 text-micro font-bold text-secondary-foreground active:scale-[0.99] disabled:opacity-60"
                >
                  {resolving === r.id ? "바꾸는 중..." : "데스크가 브로제이에 넣었어요"}
                </button>
              )}
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default AppPayReportPanel;

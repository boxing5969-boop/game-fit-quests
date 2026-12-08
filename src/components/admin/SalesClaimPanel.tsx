/**
 * 🏷 「이 매출은 이 회원 것」 — 동명이인 매출 가리기 (2026-12-08 대표님 「그래 그렇게 하자」 → 「응」)
 *
 * 브로제이 매출에는 회원 식별자가 없어 같은 지점 · 같은 이름으로만 찾는다. 성함이 같은 회원이 있으면
 * 결제 확인서(내정보)가 남의 결제를 섞을 수 있어 발급을 막아 둔다. 여기서 한 번 가려 주면 그 뒤로는 바로 발급된다.
 *
 * 가릴 거리 — 번호 끝 4자리 · 등록일 · **결제일(±1일) 그 사람이 왔는지**. 그날 이 회원만 왔으면 거의 이 회원 것이다.
 * 찍는 것은 '보고 있는 그 회원' 아니면 비우기 둘뿐 — 다른 분 것으로 돌리려면 그 회원 상세에서 찍는다.
 * 통로: Edge Function member-sales-claim → 153OS sales_entry_claim (같은 지점 · 같은 이름 검사는 서버가 다시 한다).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, Tag, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ymdText } from "@/lib/gymTicketInfo";
import { cn } from "@/lib/utils";

interface ClaimRow {
  id: string;
  day: string;
  category: string | null;
  product: string | null;
  amount: number;
  method: string | null;
  state: "open" | "mine" | "other";
  me_came: boolean;
  others: { phone_tail: string; joined_on: string | null; came: boolean }[];
}
interface ClaimList {
  ok?: boolean;
  why?: string;
  me?: { name: string; phone_tail: string; joined_on: string | null };
  same_name?: number;
  rows?: ClaimRow[];
}

const won = (n: number) => `${n < 0 ? "-" : ""}${Math.abs(Math.round(n)).toLocaleString("ko-KR")}원`;
const dot = (ymd: string) => ymdText(ymd.slice(0, 10));

const WHY: Record<string, string> = {
  not_linked: "이 회원은 153OS 회원과 아직 이어지지 않았어요 — 데스크에서 앱 계정을 이어 주면 찍을 수 있어요.",
};

const SalesClaimPanel = ({ userId }: { userId: string }) => {
  const qc = useQueryClient();

  const list = useQuery({
    queryKey: ["member-sales-claim", userId],
    staleTime: 60_000,
    retry: 1,
    queryFn: async (): Promise<ClaimList> => {
      const { data, error } = await supabase.functions.invoke("member-sales-claim", { body: { user_id: userId, action: "list" } });
      if (error) throw error;
      if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
      return (data ?? {}) as ClaimList;
    },
  });

  const claim = useMutation({
    mutationFn: async (v: { entryId: string; clear?: boolean }) => {
      const { data, error } = await supabase.functions.invoke("member-sales-claim", {
        body: { user_id: userId, action: "claim", entry_id: v.entryId, clear: v.clear === true },
      });
      if (error) throw error;
      const r = (data ?? {}) as { ok?: boolean; why?: string; error?: string };
      if (r.error) throw new Error(r.error);
      if (r.ok !== true) throw new Error(r.why || "찍지 못했어요");
      return v;
    },
    onSuccess: (v) => {
      toast.success(v.clear ? "가린 것을 풀었어요" : "이 회원 것으로 찍었어요");
      qc.invalidateQueries({ queryKey: ["member-sales-claim", userId] });
      qc.invalidateQueries({ queryKey: ["member-pass-sales", userId] });
    },
    onError: (e: Error) => toast.error(e.message || "찍지 못했어요"),
  });

  if (list.isLoading) return <p className="px-4 py-3 text-[13px] text-muted-foreground">가릴 줄을 찾는 중…</p>;
  if (list.isError) return <p className="px-4 py-3 text-[13px] text-destructive">가릴 줄을 불러오지 못했어요</p>;

  const d = list.data ?? {};
  if (d.ok !== true) return <p className="px-4 py-3 text-[13px] text-muted-foreground">{WHY[d.why ?? ""] ?? "지금은 가릴 수 없어요."}</p>;

  const rows = d.rows ?? [];
  const open = rows.filter((r) => r.state === "open").length;
  const mine = rows.filter((r) => r.state === "mine").length;

  return (
    <div>
      <div className="border-b border-border bg-muted/30 px-4 py-2.5">
        <p className="text-[12px] font-bold text-foreground">
          같은 이름 {d.same_name ?? 2}명 · 가릴 줄 {open}줄
          {mine ? <span className="ml-1 font-semibold text-primary">· 찍은 줄 {mine}</span> : null}
        </p>
        <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
          이 회원 {d.me?.phone_tail ? `****${d.me.phone_tail}` : "번호 없음"}
          {d.me?.joined_on ? ` · ${dot(d.me.joined_on)} 등록` : ""} — 결제일에 이 회원만 왔으면 거의 이 회원 것이에요.
          {open ? " 남은 줄은 다른 분 상세에서 찍어 주세요." : ""}
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="px-4 py-3 text-[13px] text-muted-foreground">이 이름으로 걸린 매출이 없어요</p>
      ) : (
        <div className="divide-y divide-border">
          {rows.map((r) => {
            const busy = claim.isPending && claim.variables?.entryId === r.id;
            const otherCame = r.others.some((o) => o.came);
            return (
              <div key={r.id} className="px-4 py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12px] text-muted-foreground">
                      {dot(r.day)}
                      {r.category ? ` · ${r.category}` : ""}
                      {r.method ? ` · ${r.method}` : ""}
                    </p>
                    <p className="text-[13px] font-bold text-foreground">{r.product || "-"}</p>
                  </div>
                  <span className={cn("shrink-0 text-[13px] font-black tabular-nums", r.amount < 0 ? "text-destructive" : "text-foreground")}>
                    {won(r.amount)}
                  </span>
                </div>

                {/* 가릴 거리 */}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {r.me_came && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">이 회원 그날 왔어요</span>
                  )}
                  {otherCame && (
                    <span className="rounded-full bg-status-pending/15 px-2 py-0.5 text-[11px] font-bold text-status-pending">다른 분도 그날 왔어요</span>
                  )}
                  {!r.me_came && !otherCame && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">그날 출석 기록 없음</span>
                  )}
                  {r.others.map((o, i) => (
                    <span key={i} className="text-[11px] text-muted-foreground">
                      다른 분 {o.phone_tail ? `****${o.phone_tail}` : "번호 없음"}
                      {o.joined_on ? ` · ${dot(o.joined_on)} 등록` : ""}
                    </span>
                  ))}
                </div>

                {/* 단추 */}
                <div className="mt-2">
                  {r.state === "mine" ? (
                    <div className="flex items-center gap-2">
                      <span className="flex items-center gap-1 text-[12px] font-bold text-primary">
                        <Check className="h-3.5 w-3.5" aria-hidden /> 이 회원 것으로 찍었어요
                      </span>
                      <button
                        type="button"
                        disabled={claim.isPending}
                        onClick={() => claim.mutate({ entryId: r.id, clear: true })}
                        className="h-8 rounded-lg border border-border px-2.5 text-[12px] font-bold text-muted-foreground active:scale-[0.98] disabled:opacity-50"
                      >
                        {busy ? "..." : "해제"}
                      </button>
                    </div>
                  ) : r.state === "other" ? (
                    <span className="text-[12px] text-muted-foreground">다른 분 것으로 찍혀 있어요</span>
                  ) : (
                    <button
                      type="button"
                      disabled={claim.isPending}
                      onClick={() => claim.mutate({ entryId: r.id })}
                      className="flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-bold text-primary-foreground active:scale-[0.98] disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <UserCheck className="h-3.5 w-3.5" aria-hidden />}
                      이 회원 것
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="border-t border-border px-4 py-2 text-[11px] leading-relaxed text-muted-foreground">
        <Tag className="mr-1 inline h-3 w-3" aria-hidden />
        찍으면 그 줄은 이 회원의 결제 확인서 · 수강 기록에만 들어가요. 안 찍힌 줄은 같은 이름 회원 모두에게 보여요.
      </p>
    </div>
  );
};

export default SalesClaimPanel;

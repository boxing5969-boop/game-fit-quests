/**
 * 「브로제이」 칸 아래 — 자동 대상 결제 줄(상태 · 다시 시도 · 건너뛰기 · 환불 진행) + 자동 시작 전 지난 결제 골라 넣기
 *   (2026-12-08 대표님 · 문서 82) · 글은 lib/brojControl.ts
 */
import { useState } from "react";
import { cn } from "@/lib/utils";
import { BROJ_ACTION_LABEL, brojAt, brojRowView, won, type BrojAction, type BrojControl } from "@/lib/brojControl";

const TONE: Record<string, string> = {
  ok: "text-primary",
  wait: "text-muted-foreground",
  warn: "text-amber-600",
  bad: "text-destructive",
  muted: "text-muted-foreground",
};

const OK_MSG: Record<BrojAction | "queue" | "unqueue", string> = {
  retry: "다음 회차에 다시 넣어요",
  skip: "건너뛰었어요",
  refund_ok: "로봇은 환불을 넣지 않아요 — 브로제이에서 환불한 뒤 「데스크가 환불했어요」를 눌러 주세요",
  refund_desk: "환불 끝으로 바꿨어요",
  queue: "다음 회차에 브로제이에 넣어요 · 이미 있으면 건너뛰어요",
  unqueue: "넣기 목록에서 뺐어요",
};

interface Props {
  control: BrojControl;
  admin: boolean;
  busy: string | null;
  onAction: (order: string, action: BrojAction | "queue" | "unqueue", ok: string) => Promise<boolean>;
}

const BrojOrderList = ({ control, admin, busy, onAction }: Props) => {
  const [showPast, setShowPast] = useState(false);
  const mode = control.settings.refund_mode;

  return (
    <>
      <div className="rounded-2xl bg-card p-3 shadow-elev-1">
        <p className="text-label font-bold text-foreground">앱 결제 → 브로제이</p>
        {control.orders.length === 0 ? (
          <p className="py-3 text-center text-micro text-muted-foreground">자동 대상 결제가 아직 없어요</p>
        ) : (
          <ul className="mt-1 divide-y divide-border">
            {control.orders.map((o) => {
              const v = brojRowView(o, mode);
              const canceled = o.order_status === "canceled" || o.order_status === "refunded";
              return (
                <li key={o.order_id} className="py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-label font-bold text-foreground">
                        {o.name}{o.tail && <span className="ml-1 text-micro text-muted-foreground">({o.tail})</span>}
                      </p>
                      <p className="truncate text-micro text-muted-foreground">{brojAt(o.paid_at)} · {o.product ?? ""}</p>
                    </div>
                    <p className={cn("shrink-0 text-label font-black", canceled ? "text-muted-foreground line-through" : "text-foreground")}>{won(o.amount)}</p>
                  </div>
                  <p className={cn("mt-0.5 text-micro font-bold", TONE[v.tone])}>
                    {v.label}
                    {v.note && <span className="block font-normal text-muted-foreground">{v.note}</span>}
                  </p>
                  {admin && (v.actions.length > 0 || (o.backfill && !o.entry)) && (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {v.actions.map((a) => (
                        <button key={a} disabled={busy === o.order_id + a}
                          onClick={() => void onAction(o.order_id, a, OK_MSG[a])}
                          className={cn("rounded-full px-3 py-1 text-micro font-bold active:scale-95 disabled:opacity-60",
                            a === "refund_ok" ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground")}>
                          {BROJ_ACTION_LABEL[a]}
                        </button>
                      ))}
                      {o.backfill && !o.entry && (
                        <button disabled={busy === o.order_id + "unqueue"}
                          onClick={() => void onAction(o.order_id, "unqueue", OK_MSG.unqueue)}
                          className="rounded-full bg-secondary px-3 py-1 text-micro font-bold text-secondary-foreground active:scale-95 disabled:opacity-60">
                          넣기 목록에서 빼기
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {admin && control.past.length > 0 && (
        <div className="rounded-2xl bg-card p-3 shadow-elev-1">
          <button onClick={() => setShowPast((v) => !v)} className="flex w-full items-center justify-between text-left">
            <span>
              <span className="block text-label font-bold text-foreground">지난 결제 골라 넣기 ({control.past.length})</span>
              <span className="block text-micro text-muted-foreground">자동 시작({brojAt(control.settings.go_live_at)}) 전 앱 결제 · 브로제이에 이미 있으면 건너뛰어요</span>
            </span>
            <span className="text-micro font-bold text-primary">{showPast ? "접기" : "보기"}</span>
          </button>
          {showPast && (
            <ul className="mt-1 divide-y divide-border">
              {control.past.map((p) => (
                <li key={p.order_id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-label font-bold text-foreground">
                      {p.name}{p.tail && <span className="ml-1 text-micro text-muted-foreground">({p.tail})</span>}
                    </p>
                    <p className="truncate text-micro text-muted-foreground">{brojAt(p.paid_at)} · {p.product ?? ""} · {won(p.amount)}</p>
                  </div>
                  <button disabled={busy === p.order_id + "queue"}
                    onClick={() => void onAction(p.order_id, "queue", OK_MSG.queue)}
                    className="shrink-0 rounded-full bg-primary px-3 py-1 text-micro font-bold text-primary-foreground active:scale-95 disabled:opacity-60">
                    브로제이에 넣기
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
};

export default BrojOrderList;

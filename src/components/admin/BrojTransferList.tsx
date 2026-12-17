/**
 * 「브로제이」 칸 — 앱에서 승인한 양도 → 브로제이 양도 줄(상태 · 다시 시도 · 데스크가 넣었어요 · 넣지 않기)
 *   (2026-12-17 대표님 「양도도 가능하게 해주고」 → 「만들기 · 수수료는 데스크」 · 문서 82 「양도 자동 입력」)
 *   글은 lib/brojControl.ts(brojTransferView) · DB broj_control_get.transfers · broj_transfer_action. 사유는 이 화면에 안 보낸다.
 */
import { cn } from "@/lib/utils";
import { BROJ_HOLD_ACTION_LABEL, brojAt, brojTransferView, type BrojHoldAction, type BrojTransfer } from "@/lib/brojControl";

const TONE: Record<string, string> = {
  ok: "text-primary",
  wait: "text-muted-foreground",
  warn: "text-amber-600",
  bad: "text-destructive",
  muted: "text-muted-foreground",
};

const OK_MSG: Record<BrojHoldAction, string> = {
  retry: "다음 회차에 다시 넣어요",
  resolve: "브로제이 양도 끝으로 바꿨어요",
  skip: "브로제이에 넣지 않기로 했어요",
};

interface Props {
  transfers: BrojTransfer[];
  admin: boolean;
  busy: string | null;
  onAction: (request: string, action: BrojHoldAction, ok: string) => Promise<boolean>;
}

const BrojTransferList = ({ transfers, admin, busy, onAction }: Props) => (
  <div className="rounded-2xl bg-card p-3 shadow-elev-1">
    <p className="text-label font-bold text-foreground">양도 승인 → 브로제이</p>
    {transfers.length === 0 ? (
      <p className="py-3 text-center text-micro text-muted-foreground">자동으로 넣을 양도가 아직 없어요</p>
    ) : (
      <ul className="mt-1 divide-y divide-border">
        {transfers.map((t) => {
          const v = brojTransferView(t);
          return (
            <li key={t.request_id} className="py-2">
              <p className="truncate text-label font-bold text-foreground">
                {t.name}{t.tail && <span className="ml-1 text-micro text-muted-foreground">({t.tail})</span>}
                <span className="mx-1 text-muted-foreground">→</span>
                {t.to_name ?? "받는 분"}{t.to_tail && <span className="ml-1 text-micro text-muted-foreground">({t.to_tail})</span>}
              </p>
              <p className="truncate text-micro text-muted-foreground">승인 {brojAt(t.approved_at)} · 수강권 남은 기간 전부</p>
              <p className={cn("mt-0.5 text-micro font-bold", TONE[v.tone])}>
                {v.label}
                {v.note && <span className="block font-normal text-muted-foreground">{v.note}</span>}
              </p>
              {admin && v.actions.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {v.actions.map((a) => (
                    <button key={a} disabled={busy === t.request_id + a}
                      onClick={() => void onAction(t.request_id, a, OK_MSG[a])}
                      className="rounded-full bg-secondary px-3 py-1 text-micro font-bold text-secondary-foreground active:scale-95 disabled:opacity-60">
                      {BROJ_HOLD_ACTION_LABEL[a]}
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    )}
  </div>
);

export default BrojTransferList;

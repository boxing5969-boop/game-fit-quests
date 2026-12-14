/**
 * 「브로제이」 칸 — 앱에서 승인한 홀딩 → 브로제이 홀딩 줄(상태 · 다시 시도 · 데스크가 넣었어요 · 넣지 않기)
 *   (2026-12-15 대표님 「내가 승인하면 브로제이에서도 니가 직접 홀딩 해줘 메모에 이유도 적어주고」 · 문서 82)
 *   글은 lib/brojControl.ts(brojHoldView) · DB broj_control_get.holds · broj_hold_action. 사유는 이 화면에 안 보낸다.
 */
import { cn } from "@/lib/utils";
import {
  BROJ_HOLD_ACTION_LABEL,
  brojAt,
  brojHoldKind,
  brojHoldRange,
  brojHoldView,
  type BrojHold,
  type BrojHoldAction,
} from "@/lib/brojControl";

const TONE: Record<string, string> = {
  ok: "text-primary",
  wait: "text-muted-foreground",
  warn: "text-amber-600",
  bad: "text-destructive",
  muted: "text-muted-foreground",
};

const OK_MSG: Record<BrojHoldAction, string> = {
  retry: "다음 회차에 다시 넣어요",
  resolve: "브로제이 홀딩 끝으로 바꿨어요",
  skip: "브로제이에 넣지 않기로 했어요",
};

interface Props {
  holds: BrojHold[];
  admin: boolean;
  busy: string | null;
  onAction: (request: string, action: BrojHoldAction, ok: string) => Promise<boolean>;
}

const BrojHoldList = ({ holds, admin, busy, onAction }: Props) => (
  <div className="rounded-2xl bg-card p-3 shadow-elev-1">
    <p className="text-label font-bold text-foreground">홀딩 승인 → 브로제이</p>
    {holds.length === 0 ? (
      <p className="py-3 text-center text-micro text-muted-foreground">자동으로 넣을 홀딩이 아직 없어요</p>
    ) : (
      <ul className="mt-1 divide-y divide-border">
        {holds.map((h) => {
          const v = brojHoldView(h);
          const range = brojHoldRange(h.start, h.days);
          return (
            <li key={h.request_id} className="py-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-label font-bold text-foreground">
                    {h.name}{h.tail && <span className="ml-1 text-micro text-muted-foreground">({h.tail})</span>}
                  </p>
                  <p className="truncate text-micro text-muted-foreground">
                    승인 {brojAt(h.approved_at)} · {brojHoldKind(h)}{range && ` · ${range}`}
                  </p>
                </div>
                <p className="shrink-0 text-label font-black text-foreground">{h.days ?? "-"}일</p>
              </div>
              <p className={cn("mt-0.5 text-micro font-bold", TONE[v.tone])}>
                {v.label}
                {v.note && <span className="block font-normal text-muted-foreground">{v.note}</span>}
              </p>
              {admin && v.actions.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {v.actions.map((a) => (
                    <button key={a} disabled={busy === h.request_id + a}
                      onClick={() => void onAction(h.request_id, a, OK_MSG[a])}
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

export default BrojHoldList;

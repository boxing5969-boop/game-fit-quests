/**
 * 153운영본부 · PT — 회원별 이번 달 수업 · 남은 횟수 · 차감 기록 (관리자: 수당 · 확인 · 빼기 / PT 코치: 보기만)
 *   2026-10-29 대표님 "재우가 와서 PT를 소진하면 어떤 사람 PT를 했고 PT 횟수 얼마나 남았는지 볼 수 있도록 월급 정산할 때 같이"
 *   계산은 src/lib/opsPt.ts
 */
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { fmtWon } from "@/lib/opsWork";
import {
  classifyTicket,
  isPerClassTicket,
  ptExcludeReasonError,
  ptGroupWord,
  PT_EXCLUDE_REASONS,
  PT_LOG_HINT,
  withholding33,
  type OpsPtEvent,
  type OpsPtSummary,
} from "@/lib/opsPt";
import { useOpsPtEventSet } from "@/services/opsService";
import { OpsChip, OpsLabel, fmtDay, opsInput } from "./OpsParts";
import { PtBrojLogMini, PtBrojLogSheet } from "./OpsPtBrojLog";

/** 회원 계산 키가 회원 id 일 때만 브로제이 로그를 연다(이름만 있는 줄 — 단체피티 등 — 은 못 연다) */
const isMemberId = (key: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);

export const ptTicketLabel = (ticket: string | null) => {
  if (!ticket) return "";
  const k = classifyTicket(ticket);
  const n = k.sessions ? `${k.sessions}회` : "";
  return k.teamSize === 1 ? `1:1 ${n}`.trim() : `${ptGroupWord(k.teamSize)} ${n}`.trim();
};

const STATUS: Record<OpsPtEvent["status"], { label: string; cls: string }> = {
  auto: { label: "", cls: "" },
  confirmed: { label: "인정", cls: "bg-primary/10 text-primary" },
  check: { label: "확인", cls: "bg-amber-100 text-amber-800" },
  excluded: { label: "뺌", cls: "bg-muted text-muted-foreground" },
};

/**
 * 「빼기」 까닭 칸 (2026-12-03 대표님 「또다시 이런일 발생하지않도록 하자」) — 11/11 에 브로제이 로그를 보지 않고
 *   「10월 보정분」으로 뺀 차감이 11/10 수업이었다 → 빼기 전에 로그기록을 보라는 안내 + 까닭 한 줄(서버도 2자 미만이면 막는다).
 */
const PtExcludeForm = ({
  e,
  onDone,
  onCancel,
  branch,
  demo,
}: {
  e: OpsPtEvent;
  onDone: () => void;
  onCancel: () => void;
  /** 있으면 그 차감 무렵 브로제이 로그를 안내 밑에 붙인다(2026-12-11) */
  branch?: string;
  demo?: boolean;
}) => {
  const set = useOpsPtEventSet();
  const [reason, setReason] = useState("");
  const save = () => {
    const err = ptExcludeReasonError(reason);
    if (err) {
      toast.error(err);
      return;
    }
    set.mutate(
      { id: e.id, status: "excluded", reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success("수당에서 뺐어요 — 까닭은 메모에 남아요");
          onDone();
        },
        onError: (err2) => toast.error((err2 as Error).message),
      },
    );
  };
  return (
    <div className="mt-2 rounded-xl border border-border bg-background p-3">
      <p className="text-label font-bold text-foreground">왜 빼나요?</p>
      <p className="mt-0.5 text-label text-muted-foreground">{PT_LOG_HINT}</p>
      {branch && e.member_user_id && <PtBrojLogMini branch={branch} member={e.member_user_id} day={e.work_date} demo={demo} />}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {PT_EXCLUDE_REASONS.map((r) => (
          <OpsChip key={r} on={reason === r} onClick={() => setReason(r)}>
            {r}
          </OpsChip>
        ))}
      </div>
      <input
        className={cn(opsInput, "mt-2")}
        value={reason}
        onChange={(ev) => setReason(ev.target.value)}
        placeholder="예: 로그기록 11/10 19:47 두 번 찍고 11/11 하나 되돌림"
        maxLength={120}
        aria-label="빼는 까닭"
      />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={set.isPending}
          onClick={onCancel}
          className="h-10 rounded-xl border border-border bg-background text-label font-black text-foreground active:scale-[0.98] disabled:opacity-50"
        >
          돌아가기
        </button>
        <button
          type="button"
          disabled={set.isPending || reason.trim().length < 2}
          onClick={save}
          className="h-10 rounded-xl bg-foreground text-label font-black text-background active:scale-[0.98] disabled:opacity-50"
        >
          빼기
        </button>
      </div>
    </div>
  );
};

/**
 * 확인할 차감 — 수업권이 끝난 기록(마지막 수업이면 '수업으로', 기한 만료 · 환불이면 '빼기')
 *   + 2026-12-03: 새 수업권을 앱이 처음 봤을 때 이미 쓴 횟수 · 브로제이에서 되돌린 차감(kind used · 서버 _ops_pt_capture)
 *   + 빼기는 까닭을 적어야 한다(PtExcludeForm)
 */
export const PtCheckItem = ({ e, branch, demo }: { e: OpsPtEvent; branch?: string; demo?: boolean }) => {
  const ended = e.kind === "ended";
  const set = useOpsPtEventSet();
  const [excluding, setExcluding] = useState(false);
  const confirm = () =>
    set.mutate(
      { id: e.id, status: "confirmed" },
      {
        onSuccess: () => toast.success("PT 수업으로 넣었어요"),
        onError: (err) => toast.error((err as Error).message),
      },
    );
  return (
    <li className="rounded-xl bg-amber-50 p-3">
      <p className="text-label font-bold text-amber-800">
        {ended ? "PT 수업권 끝남" : isPerClassTicket(e.ticket_name) ? "단체 PT 수업 확인" : "PT 차감 확인"} · {fmtDay(e.work_date)}
      </p>
      <p className="mt-0.5 text-body text-foreground">
        {e.member_name} · {ptTicketLabel(e.ticket_name)} · {ended ? `남은 ${e.before ?? e.used}회` : `차감 ${e.used}회`}
      </p>
      {e.note && <p className="text-label text-muted-foreground">{e.note}</p>}
      {excluding ? (
        <PtExcludeForm e={e} onDone={() => setExcluding(false)} onCancel={() => setExcluding(false)} branch={branch} demo={demo} />
      ) : (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={set.isPending}
            onClick={() => setExcluding(true)}
            className="h-10 rounded-xl border border-border bg-background text-label font-black text-foreground active:scale-[0.98] disabled:opacity-50"
          >
            빼기
          </button>
          <button
            type="button"
            disabled={set.isPending}
            onClick={confirm}
            className="h-10 rounded-xl bg-primary text-label font-black text-primary-foreground active:scale-[0.98] disabled:opacity-50"
          >
            수업 {e.used}회로
          </button>
        </div>
      )}
    </li>
  );
};

const OpsPtPanel = ({
  summary,
  events,
  manage,
  showPay,
  branch,
  demo = false,
}: {
  summary: OpsPtSummary;
  /** 이 코치의 이번 달 차감 기록 (최근 먼저) */
  events: OpsPtEvent[];
  /** 고치기(빼기 · 확인할 것) — 대표님 · 지점장 */
  manage: boolean;
  /** 금액 — 대표님 · 회계매니저 · 그 코치 본인만 (2026-10-29 "다른 코치 버는 돈은 못 보게") */
  showPay: boolean;
  /** 있으면 회원 줄을 눌러 브로제이 로그기록을 본다(2026-12-11 — 대표님 · 지점장 = 모두 · 코치 = 자기 PT 회원만, 서버가 막음) */
  branch?: string;
  /** 예시 화면 — 브로제이 로그도 예시 자료 */
  demo?: boolean;
}) => {
  const money = showPay && summary.gross != null;
  const set = useOpsPtEventSet();
  const tax = summary.gross != null ? withholding33(summary.gross) : null;
  // 되돌리기는 바로 · 빼기는 까닭 칸을 연다(2026-12-03)
  const [excludingId, setExcludingId] = useState<string | null>(null);
  // 브로제이 로그 시트(2026-12-11)
  const [logFor, setLogFor] = useState<{ member: string; name: string } | null>(null);
  const toggle = (e: OpsPtEvent) => {
    if (e.status !== "excluded") {
      setExcludingId(e.id);
      return;
    }
    set.mutate({ id: e.id, status: "auto" }, { onError: (err) => toast.error((err as Error).message) });
  };

  return (
    <div>
      <div className={cn("grid gap-2", money ? "grid-cols-2" : "grid-cols-1")}>
        <div className="rounded-2xl border border-border p-4">
          <p className="text-label text-muted-foreground">이번 달 PT</p>
          <p className="mt-0.5 text-title font-black tabular-nums text-foreground">{summary.uses}회</p>
          <p className="text-label text-muted-foreground">회원 {summary.members.filter((m) => m.usedThisMonth > 0).length}명</p>
        </div>
        {money && (
          <div className="rounded-2xl border border-border p-4">
            <p className="text-label text-muted-foreground">{manage ? "PT 수당" : "내 PT 수당"}</p>
            <p className="mt-1.5 whitespace-nowrap text-heading font-black tabular-nums text-foreground">{fmtWon(summary.gross ?? 0)}</p>
            <p className="text-label text-muted-foreground">3.3% 떼면 {fmtWon(tax?.net ?? 0)}</p>
          </div>
        )}
      </div>
      {money && summary.unpriced > 0 && (
        <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-label font-bold text-amber-800">
          {manage ? `수당표에 없는 수업권 ${summary.unpriced}회 — 금액을 정해 주세요` : `수당표에 없는 수업권 ${summary.unpriced}회 — 대표님이 금액을 정하면 더해져요`}
        </p>
      )}

      {manage && summary.toCheck.length > 0 && (
        <>
          <OpsLabel>확인할 것</OpsLabel>
          <ul className="space-y-2">
            {summary.toCheck.map((e) => (
              <PtCheckItem key={e.id} e={e} branch={branch} demo={demo} />
            ))}
          </ul>
        </>
      )}

      <OpsLabel>{manage ? "회원별" : "내 PT 회원"}</OpsLabel>
      {summary.members.length === 0 ? (
        <p className="rounded-xl bg-secondary/60 px-3 py-4 text-center text-label text-muted-foreground">PT 수업권이 있는 회원이 없어요</p>
      ) : (
        <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border">
          {summary.members.map((m) => {
            const canLog = !!branch && isMemberId(m.key);
            const body = (
              <>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-bold text-foreground">{m.name}</p>
                  <p className="truncate text-label text-muted-foreground">
                    {ptTicketLabel(m.ticket)}
                    {m.remaining != null ? ` · 남음 ${m.remaining}회` : " · 끝남"}
                    {m.endDate ? ` · ~${Number(m.endDate.slice(5, 7))}/${Number(m.endDate.slice(8, 10))}` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-body font-black tabular-nums text-foreground">{m.usedThisMonth > 0 ? `${m.usedThisMonth}회` : "—"}</p>
                  {money && m.pay != null && m.pay > 0 && <p className="text-label tabular-nums text-muted-foreground">{fmtWon(m.pay)}</p>}
                </div>
                {canLog && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
              </>
            );
            return (
              <li key={m.key}>
                {canLog ? (
                  <button
                    type="button"
                    onClick={() => setLogFor({ member: m.key, name: m.name })}
                    aria-label={`${m.name} 브로제이 로그 보기`}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-secondary/60"
                  >
                    {body}
                  </button>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <OpsLabel>차감 기록 (브로제이)</OpsLabel>
      {events.length === 0 ? (
        <p className="rounded-xl bg-secondary/60 px-3 py-4 text-center text-label text-muted-foreground">이번 달 차감 기록이 아직 없어요</p>
      ) : (
        <ul className="space-y-1.5">
          {events.map((e) => (
            <li key={e.id} className="rounded-xl bg-secondary/60 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-label text-foreground">
                  {fmtDay(e.work_date)} · {e.member_name} · {e.used}회
                  {e.before != null && e.after != null ? ` (${e.before}→${e.after})` : e.kind === "manual" ? " (직접 넣음)" : ""}
                </span>
                {STATUS[e.status].label && (
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-micro font-bold", STATUS[e.status].cls)}>
                    {STATUS[e.status].label}
                  </span>
                )}
                {manage && e.status !== "check" && excludingId !== e.id && (
                  <button
                    type="button"
                    disabled={set.isPending}
                    onClick={() => toggle(e)}
                    className="shrink-0 text-label font-bold text-muted-foreground underline underline-offset-2"
                  >
                    {e.status === "excluded" ? "되돌리기" : "빼기"}
                  </button>
                )}
              </div>
              {manage && excludingId === e.id && (
                <PtExcludeForm
                  e={e}
                  onDone={() => setExcludingId(null)}
                  onCancel={() => setExcludingId(null)}
                  branch={branch}
                  demo={demo}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-label text-muted-foreground">
        PT 회원 남은 횟수는 1시간마다 브로제이에서 확인해요 — 차감은 보통 1시간 안에 잡혀요(새로 산 수업권은 하루까지 걸릴 수 있어요)
        {branch ? " · 회원을 누르면 브로제이 로그기록(입장 · 차감 시각, 하루 두 번 읽어 옴)을 볼 수 있어요" : ""}
      </p>
      {branch && (
        <PtBrojLogSheet
          open={!!logFor}
          onClose={() => setLogFor(null)}
          branch={branch}
          member={logFor?.member ?? null}
          name={logFor?.name ?? ""}
          demo={demo}
        />
      )}
    </div>
  );
};

export default OpsPtPanel;

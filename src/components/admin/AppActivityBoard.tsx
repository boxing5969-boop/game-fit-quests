/**
 * 📋 관리자 대시보드 「앱 현황」 칸 (예전 「앱 결제」 칸 · /admin?tab=app_pays 그대로)
 *   2026-12-16 대표님 「앱통해서 홀딩이나 결제를 하고 브로제이까지 완료된 사람들 정보와 데이터를 내가 직관적으로 확인할수있도록
 *   대시보드 만들어줘 그리고 그 대시보드에서 승인도 할수있게 해줘」 → 고름: 「앱 결제」 칸을 「앱 현황」으로 · 대표님 · 관리자만 ·
 *   1단계는 앱 기록으로 (문서 75).
 *   · 맨 위 「지금 할 일」 숫자 하나 → 승인 카드(MembershipRequestsInbox 그대로) · 네이버 결제 확인 · 진흥회 카드 · 브로제이 확인 줄
 *   · 숫자 칸(결제 · 홀딩 · 환불·양도 · 진흥회 — 누르면 그 탭) · 브로제이 반영 막대
 *   · 기간 · 지점 · 찾기 · 탭 → 사람 줄(AppActivityRow)
 *   데이터는 DB app_activity_board() 한 번(관리자만). 글 · 숫자는 lib/appActivity.ts.
 *   2단계(같은 날 「진행하자」): 줄마다 「브로제이 지금」 — Edge os-crm broj_state(153OS 스냅숏 · 본사만 · 번호 없이) 한 번.
 *     앱과 다르면 주황 · 브로제이 반영 칸에 「다른 회원 N명」 · 「다른 회원만」.
 */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ClipboardList, RefreshCw, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { translateError } from "@/lib/errorMessages";
import { cn } from "@/lib/utils";
import { APP_PAY_PERIODS, type AppPayPeriod } from "@/lib/appPayReport";
import {
  ACT_TABS,
  brojMarks,
  brojNowView,
  brojStateIds,
  buildActivity,
  holdSpans,
  kstTodayOf,
  scopeRows,
  sumActivity,
  tabCounts,
  tabRows,
  todoCount,
  todoLine,
  won,
  type ActBoardRaw,
  type ActButton,
  type ActRow,
  type ActTab,
  type BrojNowView,
} from "@/lib/appActivity";
import { loadBrojStates } from "@/services/crmService";
import { KWSA_ROSTER_KEY, useKwsaRoster } from "@/services/kwsaRosterService";
import { NAVER_KEY, useNaverClaimsAdmin } from "@/services/naverPayService";
import { naverTodo } from "@/lib/naverPay";
import { rosterTodo } from "../../../supabase/functions/_shared/kwsaLink.ts";
import MembershipRequestsInbox from "@/components/MembershipRequestsInbox";
import NaverPayClaimsCard from "./NaverPayClaimsCard";
import KwsaRosterCard, { canSeeKwsa } from "./KwsaRosterCard";
import AppActivityRow from "./AppActivityRow";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sb = supabase as any;

const APP_ACTIVITY_KEY = ["admin-app-activity"] as const;

/** 기간 칩 — 처음 보는 값(전체)이 맨 앞 (「앱 결제」 칸의 기간 이름 · 계산 그대로) */
const PERIOD_ORDER: readonly AppPayPeriod[] = ["all", "month", "last_month", "three_months", "week", "today"];
const PERIODS = PERIOD_ORDER.flatMap((k) => APP_PAY_PERIODS.filter((p) => p.key === k));

async function loadBoard(): Promise<ActBoardRaw> {
  const { data, error } = await sb.rpc("app_activity_board");
  if (error) throw new Error(/FORBIDDEN/.test(error.message ?? "") ? "대표님 · 관리자만 볼 수 있어요" : translateError(error));
  return data as ActBoardRaw;
}

const Stat = ({ label, value, sub, onClick, active }: { label: string; value: string; sub: string; onClick: () => void; active: boolean }) => (
  <button
    type="button"
    onClick={onClick}
    className={cn("rounded-2xl bg-card p-3 text-left shadow-elev-1 active:scale-[0.99]", active && "ring-2 ring-primary")}
  >
    <p className="text-micro font-bold text-muted-foreground">{label}</p>
    <p className="mt-0.5 text-heading font-black tabular-nums text-foreground">{value}</p>
    <p className="text-micro text-muted-foreground">{sub}</p>
  </button>
);

const AppActivityBoard = () => {
  const qc = useQueryClient();
  const { role, profile } = useAuth();
  const [period, setPeriod] = useState<AppPayPeriod>("all");
  const [branch, setBranch] = useState("all");
  const [tab, setTab] = useState<ActTab>("all");
  const [q, setQ] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  // 2단계 — 브로제이 실제 상태와 다른 회원만 보기
  const [onlyWarn, setOnlyWarn] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // 승인 카드는 열 때 한 번 읽는다 — 새로고침하면 다시 그려 새 신청도 받게(key)
  const [inboxKey, setInboxKey] = useState(0);

  const board = useQuery({ queryKey: APP_ACTIVITY_KEY, queryFn: loadBoard, staleTime: 30_000 });
  // 진흥회 · 네이버 할 일 수 — 그 카드와 같은 목록 · 같은 셈(rosterTodo · naverTodo · 같은 캐시라 요청이 늘지 않는다)
  const kwsa = useKwsaRoster(canSeeKwsa(role, profile?.branch_name));
  // 진흥회 용품(MOU) 브로제이 데스크 확인은 빼고 센다 — 그 결제는 아래 「브로제이 확인 필요」 결제 줄로 보인다(두 번 세지 않게 · 12/16)
  const kwsaTodo = kwsa.data ? (({ total, desk }) => total - desk)(rosterTodo(kwsa.data.rows)) : 0;
  const naver = useNaverClaimsAdmin(role === "super_admin" || role === "admin");
  const naverTodoN = naver.data ? naverTodo(naver.data).total : undefined;

  const rows = useMemo(() => (board.data ? buildActivity(board.data, Date.now()) : []), [board.data]);
  // 지점 고르기 · 줄의 지점 이름은 보이는 줄 기준(결제 안 된 옛 시험 링크 하나 때문에 지점 칸이 생기지 않게)
  const branches = useMemo(() => [...new Set(rows.filter((r) => !r.hidden).map((r) => r.branch).filter(Boolean))].sort(), [rows]);
  const b = branches.includes(branch) ? branch : "all";
  const scoped = useMemo(() => scopeRows(rows, { period, branch: b, q }), [rows, period, b, q]);
  const sums = useMemo(() => sumActivity(scoped), [scoped]);
  const counts = useMemo(() => tabCounts(scoped), [scoped]);
  // 2단계 — 브로제이 실제 상태(153OS 스냅숏 · os-crm broj_state · 본사만): 자동 입력 지점의 보이는 줄 회원만
  const stateIds = useMemo(() => brojStateIds(rows, board.data?.settings?.branch), [rows, board.data]);
  const brojStates = useQuery({
    queryKey: ["admin-app-activity-broj", stateIds.join(",")],
    queryFn: () => loadBrojStates(stateIds),
    enabled: stateIds.length > 0,
    staleTime: 60_000,
    retry: false,
  });
  const brojNow = useMemo(() => {
    const m = new Map<string, BrojNowView>();
    if (!board.data || !brojStates.data) return m;
    const spans = holdSpans(board.data.requests ?? []);
    const marks = brojMarks(board.data, rows);
    const today = kstTodayOf(Date.now());
    for (const [uid, st] of Object.entries(brojStates.data)) {
      m.set(uid, brojNowView(st, board.data.people?.[uid], spans.get(uid) ?? [], today, marks.get(uid)));
    }
    return m;
  }, [board.data, brojStates.data, rows]);
  // 다른 회원 — 지금 기간 · 지점 · 찾기 안에서 센다(「다른 회원만」을 누르면 보이는 줄과 같은 수)
  const warnIds = useMemo(
    () => new Set(scoped.filter((r) => !!r.userId && !!brojNow.get(r.userId)?.warn).map((r) => r.userId as string)),
    [scoped, brojNow],
  );
  const list = useMemo(
    () => tabRows(scoped, tab, showHidden).filter((r) => !onlyWarn || (!!r.userId && warnIds.has(r.userId))),
    [scoped, tab, showHidden, onlyWarn, warnIds],
  );
  const todo = useMemo(() => todoCount(rows, { kwsa: kwsaTodo, naver: naverTodoN }), [rows, kwsaTodo, naverTodoN]);
  const brojTodoRows = useMemo(() => rows.filter((r) => r.todo === "broj" || r.todo === "refund"), [rows]);

  const refresh = () => {
    void board.refetch();
    setInboxKey((k) => k + 1);
    void qc.invalidateQueries({ queryKey: ["admin-broj-control"] });
    void qc.invalidateQueries({ queryKey: NAVER_KEY });
    void qc.invalidateQueries({ queryKey: KWSA_ROSTER_KEY });
    void qc.invalidateQueries({ queryKey: ["admin-app-activity-broj"] });
  };

  const onButton = async (r: ActRow, btn: ActButton) => {
    if (btn.type === "approve") {
      const card = document.querySelector("[data-membership-requests]");
      if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
      else {
        // 화면을 연 뒤 들어온 신청 — 승인 카드를 다시 읽는다
        setInboxKey((k) => k + 1);
        toast.info("승인 카드를 다시 불러왔어요 · 맨 위에서 승인 · 반려해 주세요");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }
    setBusy(`${r.key}:${btn.label}`);
    const res =
      btn.type === "order_resolve"
        ? await sb.rpc("broj_entry_resolve", { p_order: r.id })
        : btn.type === "order"
          ? await sb.rpc("broj_entry_action", { p_order: r.id, p_action: btn.action })
          : await sb.rpc("broj_hold_action", { p_request: r.id, p_action: btn.action });
    setBusy(null);
    if (res.error || res.data?.ok === false) {
      toast.error(res.error ? translateError(res.error) : "이미 바뀐 줄이에요 · 새로고침해 주세요");
      return;
    }
    toast.success(btn.ok);
    refresh();
  };

  const brojTotal = sums.broj.done + sums.broj.waiting + sums.broj.check;
  const donePct = brojTotal ? Math.round((sums.broj.done / brojTotal) * 100) : 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-body font-black text-foreground">
            <ClipboardList className="h-4 w-4 text-primary" /> 앱 현황
          </h2>
          <p className="text-micro text-muted-foreground">마이복서153에서 결제 · 신청한 것과 브로제이 반영까지 · 데스크 결제는 「등록」 칸</p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-secondary px-3 py-1.5 text-micro font-bold text-secondary-foreground active:scale-95"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", board.isFetching && "animate-spin")} /> 새로고침
        </button>
      </div>

      {/* 지금 할 일 — 화면의 주인공 숫자 하나 */}
      <div className={cn("rounded-2xl p-4 shadow-elev-1", todo.total > 0 ? "bg-destructive/5 ring-1 ring-destructive/20" : "bg-card")}>
        <p className="text-label font-bold text-muted-foreground">지금 할 일</p>
        <p className={cn("text-display tabular-nums", todo.total > 0 ? "text-destructive" : "text-primary")}>
          {board.isLoading || board.error ? "-" : todo.total}
        </p>
        <p className="text-label text-foreground">
          {board.isLoading
            ? "불러오는 중..."
            : board.error
              ? "목록을 불러오지 못해 셀 수 없어요 · 아래 「다시 불러오기」"
              : todo.total > 0
                ? todoLine(todo)
                : "모두 처리됐어요 👏 새 신청 · 결제가 오면 여기에 떠요"}
        </p>
      </div>

      {/* 할 일 카드 — 있을 때만 보인다(승인 · 반려는 홈 카드와 같은 동작) */}
      <MembershipRequestsInbox key={inboxKey} onDone={refresh} />
      <NaverPayClaimsCard />
      <KwsaRosterCard variant="todo" />
      {brojTodoRows.length > 0 && (
        <div className="space-y-2">
          <p className="px-1 text-label font-bold text-destructive">브로제이 확인 필요 {brojTodoRows.length}</p>
          <ul className="space-y-2">
            {brojTodoRows.map((r) => (
              <AppActivityRow key={`todo-${r.key}`} row={r} busy={busy} onButton={onButton} showBranch={branches.length > 1}
                brojNow={r.userId ? brojNow.get(r.userId) : undefined} />
            ))}
          </ul>
        </div>
      )}

      {board.error ? (
        <div className="rounded-2xl bg-card p-4 text-center shadow-elev-1">
          <p className="text-label text-destructive">{(board.error as Error).message}</p>
          <button type="button" onClick={refresh} className="mt-2 rounded-xl bg-secondary px-4 py-2 text-label font-bold active:scale-[0.98]">
            다시 불러오기
          </button>
        </div>
      ) : (
        <>
          {/* 숫자 칸 — 누르면 그 탭 */}
          <div className="grid grid-cols-2 gap-2">
            <Stat label="앱 결제" value={`${sums.pay.paidCount}건`} active={tab === "pay"} onClick={() => setTab(tab === "pay" ? "all" : "pay")}
              sub={`${won(sums.pay.paidAmount)} · 회원 ${sums.pay.members}명${sums.pay.canceledCount ? ` · 취소 ${sums.pay.canceledCount}` : ""}`} />
            <Stat label="홀딩" value={`${sums.hold.count}건`} active={tab === "hold"} onClick={() => setTab(tab === "hold" ? "all" : "hold")}
              sub={`승인 ${sums.hold.approved}${sums.hold.pending ? ` · 대기 ${sums.hold.pending}` : ""} · 모두 ${sums.hold.days}일`} />
            <Stat label="환불·양도 신청" value={`${sums.refund.count}건`} active={tab === "refund"} onClick={() => setTab(tab === "refund" ? "all" : "refund")}
              sub={`승인 ${sums.refund.approved}${sums.refund.pending ? ` · 대기 ${sums.refund.pending}` : ""} · 정산은 데스크`} />
            <Stat label="진흥회 3개월" value={`${sums.kwsa.count}명`} active={tab === "kwsa"} onClick={() => setTab(tab === "kwsa" ? "all" : "kwsa")}
              sub={`브로제이 ${sums.kwsa.brojDone} · 가입 문자 ${sums.kwsa.linkSent}`} />
          </div>

          {brojTotal > 0 && (
            <div className="rounded-2xl bg-card p-3 shadow-elev-1">
              <div className="flex items-center justify-between text-micro">
                <span className="font-bold text-foreground">브로제이 반영 {sums.broj.done}/{brojTotal}</span>
                <span className="text-muted-foreground">
                  대기 {sums.broj.waiting}
                  <span className={cn(sums.broj.check > 0 && "font-bold text-destructive")}> · 확인 필요 {sums.broj.check}</span>
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${donePct}%` }} />
              </div>
              <p className="mt-1 text-micro text-muted-foreground">자동 입력 뒤 결제 · 홀딩 · 진흥회 · 네이버 결제 중 브로제이에 들어간 것 (그 전 것은 데스크가 넣음)</p>
              {/* 2단계 — 브로제이 실제 상태(153OS) 대조 */}
              {stateIds.length > 0 && (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2 text-micro">
                  <span className={cn("min-w-0", warnIds.size > 0 ? "font-bold text-amber-600" : "text-muted-foreground")}>
                    {brojStates.isLoading
                      ? "브로제이 실제 상태 불러오는 중..."
                      : brojStates.error
                        ? `브로제이 실제 상태를 못 받았어요 · ${(brojStates.error as Error).message}`
                        : warnIds.size > 0
                          ? `브로제이 실제 상태와 다른 회원 ${warnIds.size}명 · ${brojNow.size}명 맞춰 봄`
                          : `브로제이 실제 상태 ${brojNow.size}명 맞춰 봄 · 모두 같아요`}
                  </span>
                  {(warnIds.size > 0 || onlyWarn) && (
                    <button
                      type="button"
                      onClick={() => setOnlyWarn((v) => !v)}
                      className="shrink-0 rounded-full bg-secondary px-3 py-1.5 font-bold text-secondary-foreground active:scale-95"
                    >
                      {onlyWarn ? "모두 보기" : "다른 회원만"}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 기간 · 지점 · 찾기 */}
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                type="button"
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
              {branches.map((x) => (
                <option key={x} value={x}>{x}</option>
              ))}
            </select>
          )}
          <label className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="이름 · 앱 이름 · 번호 뒤 4자리"
              className="min-w-0 flex-1 bg-transparent text-label text-foreground outline-none placeholder:text-muted-foreground"
            />
          </label>

          {/* 탭 */}
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {ACT_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-micro font-bold active:scale-95",
                  tab === t.key ? "bg-foreground text-background" : "bg-secondary text-secondary-foreground",
                )}
              >
                {t.label} {counts[t.key]}
              </button>
            ))}
          </div>

          {sums.pay.hiddenCount > 0 && (tab === "all" || tab === "pay") && (
            <label className="flex items-center gap-2 px-1 text-micro text-muted-foreground">
              <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
              결제 안 된 줄(결제 대기 · 링크 폐기) {sums.pay.hiddenCount}건도 보기
            </label>
          )}

          {onlyWarn && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-micro">
              <span className="min-w-0 font-bold text-amber-600">브로제이와 다른 회원 {warnIds.size}명의 줄만 보는 중</span>
              <button type="button" onClick={() => setOnlyWarn(false)} className="shrink-0 font-bold text-foreground underline">
                모두 보기
              </button>
            </div>
          )}

          {board.isLoading ? (
            <p className="py-8 text-center text-label text-muted-foreground">불러오는 중...</p>
          ) : list.length === 0 ? (
            <p className="py-8 text-center text-label text-muted-foreground">
              맞는 줄이 없어요 ·{" "}
              {onlyWarn
                ? "이 탭에는 브로제이와 다른 회원 줄이 없어요"
                : period !== "all"
                  ? "기간을 「전체」로 바꿔 보세요"
                  : q
                    ? "찾는 말을 지워 보세요"
                    : "새 결제 · 신청이 오면 여기에 쌓여요"}
            </p>
          ) : (
            <ul className="space-y-2">
              {list.map((r) => (
                <AppActivityRow key={r.key} row={r} busy={busy} onButton={onButton} showBranch={branches.length > 1}
                  brojNow={r.userId ? brojNow.get(r.userId) : undefined} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};

export default AppActivityBoard;

/**
 * 153운영본부 「매출」 › 세금 · 영수증 (2026-12-28 대표님 「운영본부에 현금영수증 끊고 세금관리하는 기능 만들자」 → 「그래 추천대로」)
 *   ① 끊어야 할 현금영수증(10만 원 이상 · 5일 안) ② 발급 장부 ③ 세금 달력 ④ 세무 담당자께 보낼 달 자료
 *   주소 /office?tab=sales&view=tax · 예시 &demo=1(지어낸 자료 · 서버를 부르지 않는다) · 문서 docs/features/106-세금-영수증.md
 */
import { useMemo, useState } from "react";
import { Check, Copy, Plus, Receipt } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { fmtWon } from "@/lib/opsWork";
import { isHoliday } from "@/lib/krHolidays";
import {
  RECEIPT_KIND_LABEL,
  accountantText,
  addDay,
  cashGroups,
  dLeftText,
  daysBetween,
  fmtBizNo,
  groupState,
  receiptDue,
  receiptMessage,
  summarizeTaxMonth,
  taxDues,
  type SaleGroup,
  type TaxReceipt,
  type TaxSaleRow,
} from "@/lib/taxReceipts";
import { taxSample } from "@/lib/taxReceiptsSample";
import { useOpsSales } from "@/services/opsSalesService";
import { shortBranch } from "@/services/opsService";
import { useTaxActions, useTaxHome, type ReceiptSave } from "@/services/taxReceiptService";
import { MonthSwitcher, OpsButton, OpsChip, OpsLabel, OpsSheet, fmtDay, kstToday, monthOf, opsInput, shiftMonth } from "../OpsParts";
import TaxReceiptSheet, { copyText } from "./TaxReceiptSheet";
import TaxYearPanel from "./TaxYearPanel";

const card = "rounded-2xl border border-border bg-card p-5";
const smallBtn = "h-10 shrink-0 rounded-xl px-3 text-label font-bold active:scale-95";

/** 이번 달 | 신고 준비 — 신고 준비는 1년치를 모으므로 누를 때만 부른다. 바로 가기 &prep=1 */
const TaxPanel = ({ branches, demo }: { branches: string[]; demo: boolean }) => {
  const [prep, setPrep] = useState(() => new URLSearchParams(window.location.search).get("prep") === "1");
  const today = kstToday();
  const [picked, setPicked] = useState<string | null>(null);
  const branch = picked && branches.includes(picked) ? picked : branches[0] ?? null;
  const [month, setMonth] = useState(() => monthOf(today));
  const ym = month.slice(0, 7);
  const isNow = month === monthOf(today);
  const prev = shiftMonth(month, -1);
  const live = !demo;

  const salesQ = useOpsSales(live ? branch : null, ym, 13);
  // 이번 달을 볼 때는 지난달에 못 끊은 것도 같이
  const prevQ = useOpsSales(live && isNow ? branch : null, prev.slice(0, 7), 1);
  const homeQ = useTaxHome(branch, prev, addDay(shiftMonth(month, 1), -1), live);
  const act = useTaxActions();
  const sample = useMemo(() => (demo ? taxSample(today) : null), [demo, today]);

  const home = sample?.home ?? homeQ.data;
  const rows: TaxSaleRow[] | undefined = sample?.rows ?? salesQ.data?.rows;
  const failed = live && ((!homeQ.isLoading && !homeQ.data) || (!salesQ.isLoading && !salesQ.data));

  const marks = useMemo(() => new Map((home?.marks ?? []).map((m) => [m.key, m])), [home]);
  const receipts = useMemo(() => (home?.receipts ?? []).filter((r) => demo || r.issued_on.startsWith(ym)), [home, ym, demo]);
  const s = useMemo(() => summarizeTaxMonth(rows ?? [], marks, receipts), [rows, marks, receipts]);
  const older = useMemo(
    () =>
      isNow && home
        ? cashGroups(prevQ.data?.rows ?? []).filter((g) => g.day >= home.since && groupState(g, marks.get(g.key)) === "must")
        : [],
    [isNow, home, prevQ.data, marks],
  );
  const must = [...older, ...s.must];
  const mustSum = must.reduce((t, g) => t + g.amount, 0);
  const skipped = useMemo(() => cashGroups(rows ?? []).filter((g) => groupState(g, marks.get(g.key)) === "skip"), [rows, marks]);

  const [sheet, setSheet] = useState<{ key: string | null } | null>(null);
  const [skip, setSkip] = useState<SaleGroup | null>(null);
  const [view, setView] = useState<TaxReceipt | null>(null);
  const [todoOpen, setTodoOpen] = useState(false);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    if (demo) return void toast("예시 화면이라 저장하지 않아요");
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const dues = useMemo(() => {
    const list = [
      ...taxDues(today, addDay(today, 160), isHoliday).map((d) => ({ key: d.key, title: d.title, due: d.due, desc: d.desc })),
      ...(home?.todos ?? []).map((t) => ({ key: `todo:${t.id}`, title: t.title, due: t.due_on, desc: t.memo })),
    ];
    return list.filter((d) => !home?.done.includes(d.key)).sort((a, b) => (a.due < b.due ? -1 : 1));
  }, [today, home]);
  const [allDues, setAllDues] = useState(false);

  if (!branch) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {branches.length > 1 ? (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {branches.map((b) => (
              <OpsChip key={b} on={b === branch} onClick={() => setPicked(b)}>
                {shortBranch(b)}
              </OpsChip>
            ))}
          </div>
        ) : (
          <p className="text-body font-black text-foreground">{shortBranch(branch)}</p>
        )}
        {!prep && <MonthSwitcher month={month} onChange={setMonth} max={monthOf(today)} />}
      </div>
      <div className="flex gap-1.5">
        <OpsChip on={!prep} onClick={() => setPrep(false)}>
          달마다 보기
        </OpsChip>
        <OpsChip on={prep} onClick={() => setPrep(true)}>
          신고 준비
        </OpsChip>
      </div>
      {demo && <p className="rounded-xl bg-secondary px-3 py-2 text-label font-bold text-foreground">예시 화면이에요. 이름과 금액은 지어낸 것이고 저장되지 않아요.</p>}

      {prep ? (
        <TaxYearPanel key={branch} branch={branch} demo={demo} />
      ) : failed ? (
        <div className={cn(card, "text-center")}>
          <p className="text-body font-bold text-foreground">자료를 불러오지 못했어요</p>
          <p className="mt-1 text-label text-muted-foreground">{((homeQ.error ?? salesQ.error) as Error | null)?.message ?? "잠시 후 다시 시도해 주세요"}</p>
          <button
            type="button"
            onClick={() => {
              void homeQ.refetch();
              void salesQ.refetch();
            }}
            className={cn(smallBtn, "mt-4 bg-secondary text-foreground")}
          >
            다시 불러오기
          </button>
        </div>
      ) : !home || !rows ? (
        <div className="space-y-3" aria-hidden>
          <div className="h-44 animate-pulse rounded-2xl bg-card" />
          <div className="h-44 animate-pulse rounded-2xl bg-card" />
        </div>
      ) : (
        <>
          {/* ① 끊어야 할 것 */}
          <section className={card}>
            <p className="text-label font-bold text-muted-foreground">끊어야 할 현금영수증</p>
            {must.length === 0 ? (
              <p className="mt-1 flex items-center gap-2 text-title font-black text-foreground">
                <Check className="h-6 w-6 text-primary" /> 없어요
              </p>
            ) : (
              <p className="mt-1 font-black tabular-nums text-foreground">
                <span className="text-display leading-none">{must.length}</span>
                <span className="ml-0.5 text-title">건</span>
                <span className="ml-2 text-body text-muted-foreground">{fmtWon(mustSum)}</span>
              </p>
            )}
            <p className="mt-2 break-keep text-label text-muted-foreground">
              현금 · 계좌이체로 10만 원 이상 받으면 회원님이 말하지 않아도 5일 안에 끊어요. 브로제이 매출은 다음 날 새벽에 들어와요.
            </p>
            {must.length > 0 && (
              <ul className="mt-3 space-y-2">
                {must.map((g) => (
                  <GroupRow key={g.key} g={g} today={today} onIssue={() => setSheet({ key: g.key })} onSkip={() => setSkip(g)} />
                ))}
              </ul>
            )}
            {s.ask.length > 0 && (
              <p className="mt-3 text-label text-muted-foreground">
                10만 원 미만 현금 매출 {s.ask.length}건은 회원님이 달라고 하면 끊어요.
              </p>
            )}
            {skipped.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-border pt-3">
                {skipped.map((g) => (
                  <li key={g.key} className="flex items-center justify-between gap-2 text-label text-muted-foreground">
                    <span className="min-w-0 break-keep">
                      {fmtDay(g.day)} · {g.member} {fmtWon(g.amount)} · 안 끊음({marks.get(g.key)?.note})
                    </span>
                    <button
                      type="button"
                      onClick={() => void run(() => act.skip.mutateAsync({ branch, key: g.key, day: g.day, amount: g.amount, note: "", on: false }), "되돌렸어요")}
                      className="h-9 shrink-0 px-2 font-bold text-foreground underline"
                    >
                      되돌리기
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <OpsButton tone="dark" onClick={() => setSheet({ key: null })}>
            <Plus className="h-5 w-5" /> 영수증 끊기
          </OpsButton>

          {/* ② 장부 */}
          <section className={card}>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-body font-black text-foreground">{Number(ym.slice(5))}월에 끊은 영수증</p>
              <p className="text-label font-bold tabular-nums text-muted-foreground">
                {s.receiptsN}건 · {fmtWon(s.receipts)}
              </p>
            </div>
            {receipts.length === 0 ? (
              <p className="mt-2 text-label text-muted-foreground">이 달에 적은 영수증이 없어요</p>
            ) : (
              <ul className="mt-2 divide-y divide-border">
                {receipts.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setView(r)} className="flex w-full items-center gap-3 py-3 text-left active:opacity-70">
                      <Receipt className="h-5 w-5 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-bold text-foreground">{r.buyer_name || RECEIPT_KIND_LABEL[r.kind]}</span>
                        <span className="block text-label text-muted-foreground">
                          {fmtDay(r.issued_on)} · 승인 {r.approval_no}
                        </span>
                        {r.status === "issued" && r.covered > r.amount && (
                          <span className="block text-label font-bold text-orange-700">아직 덜 받은 돈 {fmtWon(r.covered - r.amount)}</span>
                        )}
                      </span>
                      <span className={cn("shrink-0 text-body font-black tabular-nums", r.status === "canceled" ? "text-muted-foreground line-through" : "text-foreground")}>
                        {fmtWon(r.amount)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ③ 세금 달력 */}
          <section className={card}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-body font-black text-foreground">세금 달력</p>
              <button type="button" onClick={() => setTodoOpen(true)} className={cn(smallBtn, "bg-secondary text-foreground")}>
                할 일 추가
              </button>
            </div>
            <ul className="mt-1 divide-y divide-border">
              {(allDues ? dues : dues.slice(0, 4)).map((d) => {
                const left = daysBetween(today, d.due);
                return (
                  <li key={d.key} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block break-keep text-body font-bold text-foreground">{d.title}</span>
                      <span className="block break-keep text-label text-muted-foreground">
                        {fmtDay(d.due)}까지{d.desc ? ` · ${d.desc}` : ""}
                      </span>
                    </span>
                    <span className={cn("shrink-0 text-label font-black tabular-nums", left <= 7 ? "text-destructive" : "text-muted-foreground")}>{dLeftText(left)}</span>
                    <button
                      type="button"
                      onClick={() => void run(() => act.due.mutateAsync({ branch, key: d.key, done: true }), "끝낸 것으로 적었어요")}
                      className={cn(smallBtn, "border border-border bg-background text-foreground")}
                    >
                      끝냄
                    </button>
                  </li>
                );
              })}
            </ul>
            {dues.length > 4 && (
              <button type="button" onClick={() => setAllDues((v) => !v)} className="mt-1 h-10 w-full text-label font-bold text-muted-foreground">
                {allDues ? "접기" : `${dues.length - 4}개 더 보기`}
              </button>
            )}
            <p className="mt-1 break-keep text-label text-muted-foreground">신고는 세무 담당자가 하고, 여기는 날짜를 놓치지 않게 알려 드려요. 일주일 전과 하루 전에 앱 알림이 가요.</p>
          </section>

          {/* ④ 세무 자료 */}
          <section className={card}>
            <p className="text-body font-black text-foreground">{Number(ym.slice(5))}월 세무 자료</p>
            <dl className="mt-2 space-y-1.5">
              <Line label="카드" v={s.card} />
              <Line label="앱 카드 결제" v={s.app} />
              <Line label="현금 · 계좌이체" v={s.cash} />
              {s.mixed !== 0 && <Line label="카드 + 현금 섞임" v={s.mixed} />}
              {s.etc !== 0 && <Line label="그 밖" v={s.etc} />}
              <div className="border-t border-border pt-1.5">
                <Line label="합계 (환불 뺌)" v={s.total} strong />
              </div>
            </dl>
            <button
              type="button"
              onClick={() => void copyText(accountantText({ branch, month: ym, s, receipts }), "세무 자료를")}
              className="mt-4 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-secondary text-body font-bold text-foreground active:scale-[0.99]"
            >
              <Copy className="h-4 w-4" /> 세무 담당자께 보낼 글 복사
            </button>
            <p className="mt-2 text-label text-muted-foreground">회원 이름은 들어가지 않아요.</p>
          </section>
        </>
      )}

      <TaxReceiptSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        branch={branch}
        today={today}
        groups={[...must, ...s.ask]}
        picked={sheet?.key ?? null}
        saving={act.save.isPending}
        onSave={async (p: ReceiptSave) => {
          if (!demo) await act.save.mutateAsync(p);
        }}
      />
      <SkipSheet
        g={skip}
        onClose={() => setSkip(null)}
        onSave={(note) => {
          const g = skip!;
          setSkip(null);
          void run(() => act.skip.mutateAsync({ branch, key: g.key, day: g.day, amount: g.amount, note, on: true }), "표시했어요");
        }}
      />
      <ReceiptView
        r={view}
        branch={branch}
        today={today}
        onClose={() => setView(null)}
        onCancel={(p) => {
          const id = view!.id;
          setView(null);
          void run(() => act.cancel.mutateAsync({ id, ...p }), p.wrong ? "기록을 지웠어요" : "취소로 적었어요");
        }}
      />
      <TodoSheet
        open={todoOpen}
        today={today}
        onClose={() => setTodoOpen(false)}
        onSave={(t) => {
          setTodoOpen(false);
          void run(() => act.todo.mutateAsync({ branch, ...t }), "할 일을 넣었어요");
        }}
      />
    </div>
  );
};

const Line = ({ label, v, strong }: { label: string; v: number; strong?: boolean }) => (
  <div className="flex items-baseline justify-between gap-2">
    <dt className={cn("text-body", strong ? "font-black text-foreground" : "text-muted-foreground")}>{label}</dt>
    <dd className={cn("text-body tabular-nums text-foreground", strong ? "font-black" : "font-bold")}>{fmtWon(v)}</dd>
  </div>
);

const GroupRow = ({ g, today, onIssue, onSkip }: { g: SaleGroup; today: string; onIssue: () => void; onSkip: () => void }) => {
  const left = daysBetween(today, receiptDue(g.day));
  return (
    <li className="rounded-xl border border-border p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-body font-bold text-foreground">{g.member || "이름 없음"}</p>
          <p className="break-keep text-label text-muted-foreground">
            {fmtDay(g.day)} · {g.products.length > 1 ? `${g.products[0]} 외 ${g.products.length - 1}개` : g.products[0] ?? "상품 없음"}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-body font-black tabular-nums text-foreground">{fmtWon(g.amount)}</p>
          <p className={cn("text-label font-black", left <= 1 ? "text-destructive" : "text-muted-foreground")}>{dLeftText(left)}</p>
        </div>
      </div>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={onIssue} className={cn(smallBtn, "flex-1 bg-primary text-primary-foreground")}>
          끊기
        </button>
        <button type="button" onClick={onSkip} className={cn(smallBtn, "border border-border bg-background text-foreground")}>
          안 끊어도 돼요
        </button>
      </div>
    </li>
  );
};

const SkipSheet = ({ g, onClose, onSave }: { g: SaleGroup | null; onClose: () => void; onSave: (note: string) => void }) => {
  const [note, setNote] = useState("");
  return (
    <OpsSheet
      open={!!g}
      onClose={onClose}
      title="안 끊는 까닭"
      sub={g ? `${g.member} · ${fmtWon(g.amount)}` : undefined}
      footer={
        <OpsButton tone="dark" disabled={note.trim().length < 2} onClick={() => onSave(note.trim())}>
          표시하기
        </OpsButton>
      }
    >
      <div className="flex flex-wrap gap-1.5">
        {["실제로는 카드로 받음", "단말기로 이미 끊음", "아직 돈을 안 받음"].map((t) => (
          <OpsChip key={t} on={note === t} onClick={() => setNote(t)}>
            {t}
          </OpsChip>
        ))}
      </div>
      <OpsLabel>직접 적기</OpsLabel>
      <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 100))} className={opsInput} />
      <p className="mt-3 break-keep text-label text-muted-foreground">10만 원 이상 현금 매출을 안 끊으면 그 금액의 20%가 가산세로 나올 수 있어요. 애매하면 세무 담당자께 먼저 물어봐 주세요.</p>
    </OpsSheet>
  );
};

const ReceiptView = ({
  r,
  branch,
  today,
  onClose,
  onCancel,
}: {
  r: TaxReceipt | null;
  branch: string;
  today: string;
  onClose: () => void;
  onCancel: (p: { day: string | null; no: string; wrong: boolean }) => void;
}) => {
  const [mode, setMode] = useState<"cancel" | "wrong" | null>(null);
  const [no, setNo] = useState("");
  const close = () => {
    setMode(null);
    setNo("");
    onClose();
  };
  if (!r) return null;
  const rowsOf: Array<[string, string]> = [
    ["종류", RECEIPT_KIND_LABEL[r.kind]],
    ["금액", fmtWon(r.amount)],
    ["발급한 날", fmtDay(r.issued_on)],
    ["승인번호", r.approval_no],
  ];
  if (r.buyer_no) rowsOf.push([r.buyer_no.length === 10 ? "사업자번호" : "휴대폰 뒤 4자리", fmtBizNo(r.buyer_no)]);
  if (r.covered_n) rowsOf.push(["묶은 매출", `${r.covered_n}건 · ${fmtWon(r.covered)}`]);
  if (r.memo) rowsOf.push(["메모", r.memo]);
  if (r.canceled_on) rowsOf.push(["취소", `${fmtDay(r.canceled_on)}${r.cancel_no ? ` · ${r.cancel_no}` : ""}`]);
  return (
    <OpsSheet
      open
      onClose={close}
      title={r.buyer_name || "영수증"}
      sub={r.status === "canceled" ? "취소한 영수증" : undefined}
      footer={
        r.status === "issued" && !mode ? (
          <OpsButton tone="dark" onClick={() => void copyText(receiptMessage(r, branch), "보낼 글을")}>
            <Copy className="h-5 w-5" /> 보낼 글 복사
          </OpsButton>
        ) : mode ? (
          <OpsButton
            tone="danger"
            onClick={() => {
              onCancel({ day: mode === "cancel" ? today : null, no: no.trim(), wrong: mode === "wrong" });
              setMode(null);
              setNo("");
            }}
          >
            {mode === "cancel" ? "홈택스에서 취소했어요" : "이 기록 지우기"}
          </OpsButton>
        ) : undefined
      }
    >
      <dl className="divide-y divide-border">
        {rowsOf.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-body text-muted-foreground">{k}</dt>
            <dd className="break-keep text-right text-body font-bold tabular-nums text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      {r.status === "issued" && (
        <div className="mt-4 flex gap-2">
          <OpsChip on={mode === "cancel"} onClick={() => setMode(mode === "cancel" ? null : "cancel")}>
            발급 취소함
          </OpsChip>
          <OpsChip on={mode === "wrong"} onClick={() => setMode(mode === "wrong" ? null : "wrong")}>
            잘못 적음
          </OpsChip>
        </div>
      )}
      {mode === "cancel" && (
        <>
          <OpsLabel>취소 승인번호 (있으면)</OpsLabel>
          <input value={no} onChange={(e) => setNo(e.target.value.slice(0, 40))} className={opsInput} />
          <p className="mt-2 break-keep text-label text-muted-foreground">먼저 홈택스에서 취소한 뒤 여기에 적어 주세요. 묶인 매출은 다시 「끊어야 할 것」으로 돌아가요.</p>
        </>
      )}
      {mode === "wrong" && (
        <p className="mt-3 break-keep text-label text-muted-foreground">앱 장부에서만 지워요. 홈택스에 발급된 영수증은 그대로예요.</p>
      )}
    </OpsSheet>
  );
};

const TodoSheet = ({
  open,
  today,
  onClose,
  onSave,
}: {
  open: boolean;
  today: string;
  onClose: () => void;
  onSave: (t: { title: string; due: string; memo: string }) => void;
}) => {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [memo, setMemo] = useState("");
  const ok = title.trim() && /^\d{4}-\d{2}-\d{2}$/.test(due);
  return (
    <OpsSheet
      open={open}
      onClose={onClose}
      title="할 일 추가"
      sub="일주일 전과 하루 전에 알려 드려요"
      footer={
        <OpsButton
          tone="dark"
          disabled={!ok}
          onClick={() => {
            onSave({ title: title.trim(), due, memo: memo.trim() });
            setTitle("");
            setDue("");
            setMemo("");
          }}
        >
          넣기
        </OpsButton>
      }
    >
      <OpsLabel>할 일</OpsLabel>
      <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 60))} placeholder="예: 단체 잔금 영수증 끊기" className={opsInput} />
      <OpsLabel>날짜</OpsLabel>
      <input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} className={opsInput} />
      <OpsLabel>메모</OpsLabel>
      <input value={memo} onChange={(e) => setMemo(e.target.value.slice(0, 200))} className={opsInput} />
    </OpsSheet>
  );
};

export default TaxPanel;

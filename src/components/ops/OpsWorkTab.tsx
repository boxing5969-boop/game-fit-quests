/**
 * 153운영본부 · 「근무」 탭 (2026-10-29 대표님 · 보고서 「153운영본부 — 코치 계약 · 근태 · 급여 자동화」 1단계)
 *
 *   관리(대표님 · 지정된 지점장 · 회계매니저 — 서버 _ops_can_manage):
 *     지점 · 달 고르기 → 이번 달 인정 시간 합계(주인공) · 기본급 합계 → 확인할 것(연장 · 대타 승인, 출근 기록 없는 날, 시간표 밖 출근)
 *     → 근무자 목록(누르면 근무자 카드: 이번 달 · 시간표 · 정보) · 근무자 추가
 *   돈(시급 · 월급 · 기본급 · PT 수당)은 대표님 · 회계매니저만(서버 _ops_can_see_pay → data.pay) — 지점장은 근무 관리만 하고
 *     다른 사람 돈은 못 본다. 누구든 본인 카드 금액은 본다 (2026-10-29 대표님 "다른 코치님들 일하는 시간이랑 버는 돈 못 보게").
 *   코치님(내 근무자 카드가 있는 분 — 서버가 본인 카드만 보낸다):
 *     이번 달 내 근무 시간 · 내 예상 금액(공제 전) · 얼굴 출근 안내 · 내 시간표 · (PT 위탁 코치) 내 PT 회원 · 내 PT 수당
 *     · 날짜별(누르면 수업 대타 요청 · 연장 근무 신청) · 내 요청
 *   PT (2026-10-29): 브로제이 PT 차감 → 코치별 이번 달 PT · 회원별 남은 횟수 · 수당 — OpsPtPanel · src/lib/opsPt.ts
 *   계약서 (2026-11-03): 돈을 보는 분은 근무자마다 '계약서 없음 · 서명 대기 · 사본 아직'(확인할 것 → 근무자 카드 계약서 탭),
 *     코치님은 서명할 계약서가 맨 위 · 서명한 계약서는 '내 계약서'. ?contract=<id> 로 한 장(알림 링크) — OpsContractSheet
 *   PT 기록 (2026-11-11 1단계): 켠 지점만 — 코치님 화면 맨 위 「오늘 PT」 · 근무자 카드 'PT' 탭 위쪽 확인 필요 · 수업 기록,
 *     '확인할 것'에 코치별 PT 기록 확인 필요. ?demo=1 은 예시 자료 — OpsPtRecord · src/lib/opsPtRecord.ts
 *   PT 기록 오류 신고 (2026-11-12): '확인할 것' 맨 위에 코치별 열린 신고 → 근무자 카드 'PT' 탭. 알림 링크 ?ptcoach=<근무자 카드> 로
 *     오면 그 코치의 'PT' 탭을 바로 연다 — OpsPtReport · src/lib/opsPtReport.ts
 *   출근 확정 (2026-11-12 1단계 — 보고서 「코치 근무·PT 정직 체크 방법 보고서」): 코치님 화면 위쪽 "오늘 출근 기록이 아직 없어요" ·
 *     출근 기록 없는 날 · 내 출근 신고, 하루 시트 「출근 신고」 → 관리자 '확인할 것' 맨 위 출근 신고(승인 · 반려) · 대표님 출근 알림 켜기.
 *     알림 링크 ?duty=<날짜> 로 오면 그날 시트를 「출근 신고」로 연다 — OpsDuty · src/lib/opsDuty.ts
 *   PT 예약 (2026-11-14 PT 프리미엄 1단계): 켠 지점만 — 코치님 화면 「오늘 PT」 위 · 관리자 화면 '확인할 것' 아래에 「PT 예약」 판
 *     (예약 넣기 · 날짜별 수업 · 결과 고르기 · 예약 가능 시간 · PT 회원). 알림 링크 ?pt=book 으로 오면 그 판으로 내려온다.
 *     ?demo=1 예시도 맨 위에 — OpsPtBook · src/lib/ptBooking.ts
 *   PT 수당 2단계 (2026-11-16 2-1): PT 기록을 켠 지점 — 근무자 카드 'PT' 탭 · 코치님 화면 'PT' 카드에 「기록 + 차감」 수당 카드.
 *     전환 달(12월 수업분 · 지점마다 ptPayFirstRecordMonth)부터 PT 수당 합계 · 근무자 줄도 기록 기준, 그 앞 달은 미리 보기만
 *     — OpsPtPay · src/lib/opsPtPay.ts
 *   PT 월 마감 (2026-11-16 2-2): 달이 끝나면 코치 「확정」 → 대표님 · 회계매니저 「승인」 = 그 달 수당 잠금. 코치 화면 맨 위에 확정할 달,
 *     관리자 '확인할 것'에 승인 대기(돈을 보는 분만), 근무자 줄 · 합계는 잠긴 달이면 승인본 — OpsPtClose · src/lib/opsPtClose.ts
 *   알림 링크 「누르면 바로 그 화면」 (2026-11-26 대표님 「근무 메뉴로는 가는데 PT 확인 메뉴까지는 못 가네」): &b=<지점> 그 지점부터 ·
 *     &pt=check(PT 이틀 넘은 확인 필요) → 그 코치 카드 'PT' 탭 「확인 필요」 · &staff=<카드>&day=<날짜>(출근 기록 없음) → 그날 시트 ·
 *     링크의 근무자가 보고 있는 지점에 없으면 관리하는 다른 지점에서 찾는다 — src/lib/opsLink.ts
 *   계산은 src/lib/opsWork.ts 한 곳 — 서버는 자료만.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, ClipboardCheck, FileSignature, Flag, Plus, ReceiptText } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  CONTRACT_STATUS,
  contractShortName,
  josa,
  krShortDay,
  staffContractState,
  visibleContracts,
  type ContractKind,
  type StaffContractState,
} from "@/lib/opsContract";
import { useOpsContractBranch, useOpsContractMine } from "@/services/opsContractService";
import {
  OPS_KIND_LABEL,
  computeStaffMonth,
  fmtDuration,
  fmtHours,
  fmtWon,
  scheduleSummary,
  type OpsEntry,
  type OpsMonthSummary,
  type OpsStaff,
} from "@/lib/opsWork";
import {
  readOpsBranch,
  saveOpsBranch,
  shortBranch,
  useOpsEntryCancel,
  useOpsEntryDecide,
  useOpsMonth,
  useOpsPtMonth,
  type OpsMe,
  type OpsMonthData,
} from "@/services/opsService";
import { computePtMonth, withPtLabels, type OpsPtSummary } from "@/lib/opsPt";
import { OPS_LINK_KEYS, isOpsDay, isOpsTodoKind, matchOpsBranch, ptCheckTarget } from "@/lib/opsLink";
import { ptCloseTodoText, type PtStatement } from "@/lib/opsPtClose";
import { ptPayBasis, ptPayMonth, ptPayMonthCovered } from "@/lib/opsPtPay";
import { matchPtRecord, ptCounts } from "@/lib/opsPtRecord";
import { PT_SAMPLE_COACH, PT_SAMPLE_RATES } from "@/lib/opsPtRecordSample";
import { ptReportOpenCount } from "@/lib/opsPtReport";
import { useOpsPtRecord } from "@/services/opsPtRecordService";
import { dutyCheckFlags, dutyOpen, type DutyKind } from "@/lib/opsDuty";
import { useOpsDuty, useOpsDutyActions } from "@/services/opsDutyService";
import { DutyCoachCards, DutyManagerList, DutyMyReports, DutySettingRow, OpsDutyDemo } from "./OpsDuty";
import { useOpsPtReports } from "@/services/opsPtReportService";
import OpsContractSheet from "./OpsContractSheet";
import OpsDaySheet from "./OpsDaySheet";
import OpsPtPanel, { PtCheckItem } from "./OpsPtPanel";
import { PtCloseDueCard, PtCloseSheet, usePtCloseBook } from "./OpsPtClose";
import OpsPtPay from "./OpsPtPay";
import OpsPtBook, { OpsPtBookDemo } from "./OpsPtBook";
import OpsPtRecord, { OpsPtRecordDemo } from "./OpsPtRecord";
import OpsStaffSheet, { type OpsStaffTab } from "./OpsStaffSheet";
import { DayRow, MonthSwitcher, OpsChip, RecentMonthChips, StatusPill, fmtDay, kstToday, monthOf } from "./OpsParts";
import OpsPayStatement from "./OpsPayStatement";
import { staffPay, type StaffPay } from "@/lib/opsPayroll";
import { useOpsPaySheet, type OpsPaySheet } from "@/services/opsPayService";

const card = "rounded-2xl border border-border bg-card p-5";

const ENTRY_TITLE: Record<OpsEntry["kind"], string> = { adjust: "시간 고침", off: "쉰 날", overtime: "연장 근무", cover: "수업 대타" };
const ENTRY_STATUS: Record<OpsEntry["status"], { label: string; cls: string }> = {
  pending: { label: "승인 대기", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "반영", cls: "bg-primary/10 text-primary" },
  rejected: { label: "반려", cls: "bg-destructive/10 text-destructive" },
  canceled: { label: "취소", cls: "bg-muted text-muted-foreground" },
};

/** 대타 이름을 찾으려면 동료도 넣는다(코치님 화면에는 내 카드만 온다) */
/** 근무자마다 급여 명세(주휴수당 · 공제 · 실수령) — 2026-12-04 · src/lib/opsPayroll.ts */
const buildPayMap = (data: OpsMonthData, months: Map<string, OpsMonthSummary>, sheet: OpsPaySheet | undefined) => {
  const m = new Map<string, StaffPay>();
  for (const st of data.staff) {
    const summary = months.get(st.id);
    if (!summary) continue;
    const terms = sheet?.terms.find((t) => t.staff_id === st.id) ?? null;
    const confirm = sheet?.confirms.find((c) => c.staff_id === st.id) ?? null;
    const p = staffPay({ staff: st, rules: data.rules, summary, month: data.month, today: data.today, terms, confirm });
    if (p) m.set(st.id, p);
  }
  return m;
};

const buildStaffById = (data: OpsMonthData) => {
  const m = new Map<string, OpsStaff>();
  for (const c of data.colleagues)
    m.set(c.id, {
      id: c.id,
      user_id: null,
      name: c.name,
      kind: "parttime",
      pay_type: "hourly",
      hourly_wage: null,
      monthly_salary: null,
      pt_freelancer: false,
      checkin_required: true,
      start_date: null,
      end_date: null,
      active: true,
    });
  for (const s of data.staff) m.set(s.id, s);
  return m;
};

/** '확인할 것' 계약서 한 줄 — "근로계약서 없음 · 사본 아직 안 줌" */
const contractTodoText = (st: StaffContractState) => {
  const kinds = (ks: ContractKind[]) => (ks.length > 1 ? "근로 · 위탁 계약서" : ks[0] === "freelance" ? "위탁 계약서" : contractShortName("labor"));
  const parts: string[] = [];
  if (st.missing.length) parts.push(`${kinds(st.missing)} 없음`);
  if (st.waiting.length) parts.push(`${kinds(st.waiting)} 서명 기다림`);
  if (st.undelivered.length) parts.push("사본 아직 안 줌");
  return parts.join(" · ");
};

const entryLine = (e: OpsEntry, byId: Map<string, OpsStaff>) => {
  const who = byId.get(e.staff_id)?.name ?? "";
  if (e.kind === "cover") return `${who} → ${byId.get(e.cover_staff_id ?? "")?.name ?? "동료"} · ${e.start_time}~${e.end_time}`;
  if (e.kind === "overtime") return `${who} · ${fmtDuration(e.minutes ?? 0)} 더${e.reason ? ` · ${e.reason}` : ""}`;
  if (e.kind === "adjust") return `${who} · ${fmtDuration(e.minutes ?? 0)} 인정`;
  return who;
};

const OpsWorkTab = ({ me }: { me: OpsMe }) => {
  const today = kstToday();
  const branches = useMemo(() => [...new Set([...me.manage, ...me.mine.map((m) => m.branch)])], [me]);
  const [params, setParams] = useSearchParams();
  // 알림 링크 「누르면 바로 그 화면」(2026-11-26 · lib/opsLink) — &b=<지점> 이면 그 지점부터, &day=<날짜> 가 지난달이면 그 달부터 연다
  const linkBranch = matchOpsBranch(branches, params.get("b"));
  const linkDay = params.get("day");
  const linkMonth = isOpsDay(linkDay) && linkDay <= today ? monthOf(linkDay) : null;
  const [branch, setBranchState] = useState<string | null>(() => {
    if (linkBranch) return linkBranch;
    const saved = readOpsBranch();
    return saved && branches.includes(saved) ? saved : branches[0] ?? null;
  });
  useEffect(() => {
    if (!branch || !branches.includes(branch)) setBranchState(branches[0] ?? null);
  }, [branch, branches]);
  const setBranch = (b: string) => {
    setBranchState(b);
    saveOpsBranch(b);
  };
  const [month, setMonth] = useState(() => linkMonth ?? monthOf(today));
  //   이미 열려 있던 근무 탭에 휴대폰 알림으로 왔을 때도 그 지점 · 그 달로
  useEffect(() => {
    if (linkBranch && linkBranch !== branch) setBranch(linkBranch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkBranch]);
  useEffect(() => {
    if (linkMonth) setMonth(linkMonth);
  }, [linkMonth]);
  //   지점만 담긴 링크(&b= 하나)는 지점을 바꾼 뒤 지운다 — 가리키는 곳(pt · staff …)이 있으면 그 화면이 다 쓰고 함께 지운다
  useEffect(() => {
    if (!params.has("b") || (linkBranch && branch !== linkBranch)) return;
    if (OPS_LINK_KEYS.some((k) => k !== "b" && params.has(k))) return;
    setParams(
      (p) => {
        p.delete("b");
        return p;
      },
      { replace: true },
    );
  }, [params, linkBranch, branch, setParams]);
  //   링크가 가리키는 근무자가 이 지점에 없으면(지점이 안 적힌 옛 알림) 관리하는 다른 지점을 한 번씩 찾아본다 — ManagerView 가 부른다
  const seekTried = useRef<string[]>([]);
  const seekNext = useCallback((): boolean => {
    if (branch && !seekTried.current.includes(branch)) seekTried.current.push(branch);
    const next = me.manage.find((b) => !seekTried.current.includes(b));
    if (!next) {
      seekTried.current = [];
      return false;
    }
    setBranchState(next);
    saveOpsBranch(next);
    return true;
  }, [branch, me.manage]);
  const seekDone = useCallback(() => {
    seekTried.current = [];
  }, []);
  const q = useOpsMonth(branch, month);
  // 계약서 한 장 — 알림 링크 /office?tab=work&contract=<id> · 코치님 '내 계약서' (2026-11-03)
  const contractParam = params.get("contract");
  const contractId = contractParam && /^[0-9a-f-]{36}$/i.test(contractParam) ? contractParam : null;
  // PT 기록 예시 화면 — /office?tab=work&demo=1 (지어낸 자료, 서버를 부르지 않는다)
  const ptDemo = params.get("demo") === "1";
  const openContract = (id: string) =>
    setParams(
      (p) => {
        p.set("contract", id);
        return p;
      },
      { replace: true },
    );
  const closeContract = () =>
    setParams(
      (p) => {
        p.delete("contract");
        return p;
      },
      { replace: true },
    );

  return (
    <div className="space-y-4">
      {/* 예시(?demo=1) — 출근 확정 · PT 기록의 코치 · 관리자 화면을 맨 위에서 바로 눌러 본다(어느 계정으로 들어와도 보이게) */}
      {ptDemo && <OpsDutyDemo />}
      {ptDemo && <OpsPtBookDemo />}
      {ptDemo && <OpsPtRecordDemo />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {branches.length > 1 ? (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {branches.map((b) => (
              <OpsChip key={b} on={b === branch} onClick={() => setBranch(b)}>
                {shortBranch(b)}
              </OpsChip>
            ))}
          </div>
        ) : (
          <p className="text-body font-black text-foreground">{branch ? shortBranch(branch) : ""}</p>
        )}
        <MonthSwitcher month={month} onChange={setMonth} max={monthOf(today)} />
      </div>
      <RecentMonthChips month={month} onChange={setMonth} today={today} />

      {q.isLoading ? (
        <div className="space-y-3" aria-hidden>
          <div className="h-32 animate-pulse rounded-2xl bg-card" />
          <div className="h-48 animate-pulse rounded-2xl bg-card" />
        </div>
      ) : !q.data ? (
        <div className={cn(card, "text-center")}>
          <p className="text-body font-bold text-foreground">근무 자료를 불러오지 못했어요</p>
          <p className="mt-1 text-label text-muted-foreground">{(q.error as Error | null)?.message ?? "잠시 후 다시 시도해 주세요"}</p>
          <button
            type="button"
            onClick={() => void q.refetch()}
            className="mt-4 rounded-xl bg-secondary px-4 py-2 text-label font-bold text-foreground active:scale-95"
          >
            다시 불러오기
          </button>
        </div>
      ) : q.data.manage ? (
        <ManagerView data={q.data} ptDemo={ptDemo} seekNext={seekNext} seekDone={seekDone} />
      ) : (
        <CoachView data={q.data} onOpenContract={openContract} ptDemo={ptDemo} />
      )}
      <OpsContractSheet id={contractId} onClose={closeContract} />
    </div>
  );
};

// ───────────────────────── 관리 (대표님 · 지점장 · 회계매니저) ─────────────────────────
const ManagerView = ({
  data,
  ptDemo,
  seekNext,
  seekDone,
}: {
  data: OpsMonthData;
  ptDemo: boolean;
  /** 링크의 근무자가 이 지점에 없을 때 다른 지점으로 넘겨 찾기 — 넘겼으면 true */
  seekNext: () => boolean;
  seekDone: () => void;
}) => {
  const decide = useOpsEntryDecide();
  const byId = useMemo(() => buildStaffById(data), [data]);
  const ctx = useMemo(
    () => ({ rules: data.rules, entries: data.entries, checkins: data.checkins, staffById: byId, today: data.today, nowHm: data.now_hm }),
    [data, byId],
  );
  const months = useMemo(() => {
    const m = new Map<string, OpsMonthSummary>();
    for (const s of data.staff) m.set(s.id, computeStaffMonth(s, data.month, ctx));
    return m;
  }, [data, ctx]);

  const [staffSheet, setStaffSheet] = useState<{ staff: OpsStaff | null; tab?: OpsStaffTab } | null>(null);
  const [daySheet, setDaySheet] = useState<{ staffId: string; date: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  // 출근 확정(2026-11-12) — 코치 출근 신고 · 출근 알림 설정. 서버에 함수가 없으면 available=false(예전 화면)
  const dutyQ = useOpsDuty(data.branch);
  const dutyAct = useOpsDutyActions(data.branch);
  const duty = dutyQ.data?.available ? dutyQ.data : null;
  const dutyOpenList = duty ? dutyOpen(duty.reports) : [];

  // PT — 브로제이 차감 기록 → 코치별 수당 (2026-10-29). PT 위탁 코치가 있는 지점만 읽는다
  const ptCoaches = data.staff.filter((s) => s.pt_freelancer);
  //   '확인할 것'의 PT 줄(기록 확인 필요 · 오류 신고 · 차감 확인)은 지금 근무하는 코치만 — 2026-12-04 대표님 「근무자에서 빼면 확인할것에서도 빼자~」
  //   (돈이 걸린 PT 마감 승인은 아래 ptCloseTodo 규칙 그대로 — 지급 전 수업이 있으면 뜬다)
  const ptCoachesOn = ptCoaches.filter((c) => c.active);
  const ptQ = useOpsPtMonth(data.branch, data.month, ptCoaches.length > 0);
  // PT 기록(2026-11-11) — 켠 지점만: 코치별 확인 필요(사유 없는 차감 · 차감 대기 · 기록 없는 입장 · 늦은 기록)
  const ptRecQ = useOpsPtRecord(data.branch, { enabled: ptCoaches.length > 0, demo: ptDemo, demoManage: true });
  // 회원 이름은 PT 이름표로(2026-11-26 대표님 「이름이 이상하게 나와」 — 앱 이름이 기호 · 자음인 회원) · 화면 글자만, 계산 그대로
  const pt = useMemo(() => withPtLabels(ptQ.data, ptRecQ.data?.members), [ptQ.data, ptRecQ.data]);
  // 돈 = 대표님 · 회계매니저(data.pay). 예전 서버(pay 없음)는 관리자 = 돈
  const canPay = data.pay ?? data.manage;
  const ptPay = !!pt && (pt.pay ?? pt.manage) && canPay;
  // 급여 명세(2026-12-04) — 계약서 조건(주휴일 · 4대보험) · 소득세 확정 금액
  const paySheetQ = useOpsPaySheet(data.branch, data.month, canPay);
  const payMap = useMemo(() => (canPay ? buildPayMap(data, months, paySheetQ.data) : new Map<string, StaffPay>()), [canPay, data, months, paySheetQ.data]);
  const ptByCoach = useMemo(() => {
    const m = new Map<string, OpsPtSummary>();
    if (!pt) return m;
    for (const c of ptCoaches) m.set(c.id, computePtMonth(pt.events, pt.members, ptPay ? pt.rates : null, c.id));
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pt, data.staff, ptPay]);
  const ptToCheck = pt
    ? pt.events.filter((e) => e.status === "check" && !data.staff.some((s) => !s.active && s.id === e.coach_staff_id))
    : [];
  const ptRec = useMemo(() => (ptRecQ.data?.on ? matchPtRecord(ptRecQ.data) : null), [ptRecQ.data]);
  const ptRecTodo = ptRec
    ? ptCoachesOn.map((c) => ({ staff: c, n: ptCounts(ptRec, ptDemo ? PT_SAMPLE_COACH : c.id, true).total })).filter((x) => x.n > 0)
    : [];
  // PT 수당 2단계(2026-11-16) — 전환 달부터는 「기록 + 차감」이 그 달 수당이다. 그 앞 달은 차감 기록 기준 그대로(미리 보기만)
  const ptRecordBasis = !ptDemo && !!ptRec && ptPayBasis(data.month, ptRec.startedOn) === "record";
  //   넉 달이 지난 달은 받은 자료에 그 달 기록이 일부만 있다 — 셈하지 않고 PT 수당 줄을 비운다(닫은 달은 2-2 월 마감 기록에서)
  const ptRecordCovered = ptRecordBasis && !!ptRecQ.data && ptPayMonthCovered(data.month, ptRecQ.data);
  // PT 월 마감(2026-11-16 2-2) — 서버에 마감 함수가 있을 때만. 잠긴 달은 승인본, 열린 달은 지금 줄(이미 지급한 수업은 빼고 보정 · 정산을 더한다)
  const ptCloseCtx = usePtCloseBook(data.branch, ptPay && pt ? pt.rates : null, { enabled: ptCoaches.length > 0 && !ptDemo, manage: true });
  const ptRowByCoach = useMemo(() => {
    const m = new Map<string, { uses: number; gross: number | null; hold: number }>();
    if (!ptRecordBasis || !ptRec || !ptRecQ.data) return m;
    for (const c of ptCoaches) {
      const st = ptCloseCtx?.book.statement(c.id, data.month, pt?.events) ?? null;
      if (st) m.set(c.id, { uses: st.uses, gross: st.gross, hold: st.hold });
      else if (ptRecordCovered) {
        const p = ptPayMonth(ptRec, ptRecQ.data.events ?? [], ptPay && pt ? pt.rates : null, data.month, c.id, pt?.events);
        m.set(c.id, { uses: p.paidUses, gross: p.gross, hold: p.hold.total });
      }
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ptRecordBasis, ptRecordCovered, ptRec, ptRecQ.data, pt, data.staff, data.month, ptPay, ptCloseCtx]);
  const ptGross = ptRecordBasis
    ? [...ptRowByCoach.values()].reduce((s, x) => s + (x.gross ?? 0), 0)
    : [...ptByCoach.values()].reduce((s, x) => s + (x.gross ?? 0), 0);
  //   승인 대기 — 돈을 보는 분(대표님 · 회계매니저)만: 코치마다 마감할 차례인 달(끝난 달 가운데 아직 승인 전인 가장 이른 달)
  const ptCloseTodo = useMemo(() => {
    const out: Array<{ staff: OpsStaff; month: string; st: PtStatement }> = [];
    if (!ptCloseCtx?.cd.can_approve) return out;
    for (const c of ptCoaches) {
      const month = ptCloseCtx.book.due(c.id);
      const st = month ? ptCloseCtx.book.statement(c.id, month) : null;
      if (!month || !st) continue;
      // 지금 근무하지 않는 코치의 빈 달은 묻지 않는다(근무자 카드 'PT' 탭에서 닫을 수 있다)
      if (!c.active && st.status !== "confirmed" && st.uses + st.hold + st.settle.length === 0) continue;
      out.push({ staff: c, month, st });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ptCloseCtx, data.staff]);
  const [closeSheet, setCloseSheet] = useState<{ staffId: string; month: string; open: boolean } | null>(null);
  const closeSt = useMemo(
    () => (closeSheet && ptCloseCtx ? ptCloseCtx.book.statement(closeSheet.staffId, closeSheet.month) : null),
    [closeSheet, ptCloseCtx],
  );
  // PT 기록 오류 신고(2026-11-12) — 코치별 열린 신고. 코치가 정해지지 않은 신고는 첫 PT 코치(지금 근무하는) 줄에 더한다
  const ptRepQ = useOpsPtReports(data.branch, { enabled: !!ptRec, demo: ptDemo, demoManage: true });
  const ptRepTodo = ptRepQ.data?.available
    ? ptCoachesOn
        .map((c, i) => ({
          staff: c,
          n:
            ptReportOpenCount(ptRepQ.data.reports, ptDemo ? PT_SAMPLE_COACH : c.id) +
            (i === 0 ? ptRepQ.data.reports.filter((r) => r.status === "open" && !r.coach_staff_id).length : 0),
        }))
        .filter((x) => x.n > 0)
    : [];
  // ── 알림 링크 「누르면 바로 그 화면」 — 다 쓰면 주소에서 지운다(지점 b 도 함께 · lib/opsLink)
  const [params, setParams] = useSearchParams();
  const dropLink = useCallback(
    (...keys: string[]) =>
      setParams(
        (p) => {
          for (const k of keys) p.delete(k);
          p.delete("b");
          return p;
        },
        { replace: true },
      ),
    [setParams],
  );
  // /office?tab=work&ptcoach=<근무자 카드> — 그 코치의 'PT' 탭을 연다(오류 신고 · 물어보기 답 알림)
  //   이 지점 근무자가 아니면 관리하는 다른 지점에서 찾는다(2026-11-26 — 다른 지점을 보고 있으면 안 열리던 것)
  const ptCoachParam = params.get("ptcoach");
  useEffect(() => {
    if (!ptCoachParam) return;
    const s = data.staff.find((x) => x.id === ptCoachParam);
    if (!s && seekNext()) return;
    seekDone();
    if (s) setStaffSheet({ staff: s, tab: "pt" });
    dropLink("ptcoach");
  }, [ptCoachParam, data.staff, seekNext, seekDone, dropLink]);
  // 「PT 기록 · 이틀 넘은 확인 필요」 — /office?tab=work&pt=check&b=<지점> (2026-11-26 대표님 「PT 확인 메뉴까지 바로」)
  //   확인할 PT 기록이 있는 코치 카드의 'PT' 탭을 열고 「확인 필요」로 내려간다 · 그런 코치가 여럿이면 '확인할 것'으로 내려간다
  const ptCheckParam = params.get("pt") === "check";
  const ptLinkReady = ptCoaches.length === 0 || ((ptQ.isSuccess || ptQ.isError) && (ptRecQ.isSuccess || ptRecQ.isError));
  const [ptFocus, setPtFocus] = useState(false);
  const todoRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!ptCheckParam || !ptLinkReady) return;
    const target = ptCheckTarget(
      ptRecTodo.map((x) => x.staff.id),
      ptCoaches.filter((c) => c.active).map((c) => c.id),
    );
    const s = target.kind === "coach" ? data.staff.find((x) => x.id === target.staffId) : undefined;
    if (s) {
      // PT 자료가 없으면(서버 오류) 'PT' 탭이 비어 보인다 — 그때는 카드만 연다
      setPtFocus(!!pt);
      setStaffSheet({ staff: s, tab: pt ? "pt" : undefined });
    } else if (target.kind === "list") {
      window.setTimeout(() => todoRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 150);
    } else {
      toast("확인할 PT 기록이 없어요");
    }
    dropLink("pt");
    // 준비된 그 순간의 자료로 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ptCheckParam, ptLinkReady]);
  // 「📍 출근 기록 없음 · 이름」 — /office?tab=work&b=<지점>&staff=<근무자 카드>&day=<날짜> → 그 코치의 그날 시트
  //   옛 알림은 staffname=<이름>. 그날이 지난달이면 근무 탭이 그 달로 넘긴 뒤에 연다 · 이 지점에 없으면 다른 지점에서 찾는다
  const staffParam = params.get("staff");
  const staffNameParam = params.get("staffname");
  const dayParam = params.get("day");
  const entryParam = params.get("entry");
  const dutyRepParam = params.get("dutyreport");
  const todoParam = params.get("todo");
  const approvalLink = !!entryParam || !!dutyRepParam || isOpsTodoKind(todoParam);
  useEffect(() => {
    if ((!staffParam && !staffNameParam) || approvalLink) return;
    const day = isOpsDay(dayParam) && dayParam <= data.today ? dayParam : null;
    if (day && day.slice(0, 7) !== data.month.slice(0, 7)) return; // 근무 탭이 그 달로 넘기는 중
    const s =
      data.staff.find((x) => x.id === staffParam) ??
      (staffNameParam ? data.staff.find((x) => x.name === staffNameParam.trim()) : undefined);
    if (!s && seekNext()) return;
    seekDone();
    if (!s) toast("이 근무자를 찾지 못했어요 — 아래 근무자 목록에서 골라 주세요");
    else if (day && months.get(s.id)?.days.some((d) => d.date === day)) setDaySheet({ staffId: s.id, date: day });
    else setStaffSheet({ staff: s });
    dropLink("staff", "staffname", "day");
  }, [staffParam, staffNameParam, dayParam, approvalLink, data.today, data.month, data.staff, months, seekNext, seekDone, dropLink]);
  // 「⏱ 연장 근무 신청」 · 「🔁 수업 대타 요청」 · 「📍 출근 신고」 (2026-11-26 대표님 「연장근무신청했는데 이것도 클릭하면 바로 할수있게해줘」)
  //   /office?tab=work&b=<지점>&entry=<요청> 또는 &dutyreport=<신고> (&day=<날짜>) → 「확인할 것」의 그 줄(승인 · 반려)로 내려가 잠깐 빛난다.
  //   옛 알림은 todo=overtime|cover|duty + staffname + day 로 같은 줄을 찾는다. 이미 처리됐으면 알리고 그날 시트를 연다
  const [focus, setFocus] = useState<{ kind: "entry" | "duty"; id: string } | null>(null);
  const dutyReady = dutyQ.isSuccess || dutyQ.isError;
  useEffect(() => {
    if (!approvalLink) return;
    const day = isOpsDay(dayParam) && dayParam <= data.today ? dayParam : null;
    if (day && day.slice(0, 7) !== data.month.slice(0, 7)) return; // 근무 탭이 그 달로 넘기는 중
    const wantDuty = !!dutyRepParam || todoParam === "duty";
    if (wantDuty && !dutyReady) return;
    const who = staffNameParam?.trim() || null;
    const openDay = (staffId: string, date: string) => {
      if (months.get(staffId)?.days.some((d) => d.date === date)) setDaySheet({ staffId, date });
    };
    if (!wantDuty) {
      const kinds = todoParam === "overtime" || todoParam === "cover" ? [todoParam] : ["overtime", "cover"];
      const cands = data.entries.filter((e) =>
        entryParam
          ? e.id === entryParam
          : kinds.includes(e.kind) && (!day || e.work_date === day) && (!who || byId.get(e.staff_id)?.name === who),
      );
      const e = cands.find((x) => x.status === "pending") ?? cands[0];
      if (!e && seekNext()) return;
      seekDone();
      if (!e) toast("이 요청을 찾지 못했어요 — 이미 처리됐을 수 있어요");
      else if (e.status === "pending") setFocus({ kind: "entry", id: e.id });
      else {
        toast(e.status === "approved" ? "이미 승인한 요청이에요" : e.status === "rejected" ? "이미 반려한 요청이에요" : "취소된 요청이에요");
        openDay(e.staff_id, e.work_date);
      }
    } else {
      const cands = (duty?.reports ?? []).filter((r) =>
        dutyRepParam ? r.id === dutyRepParam : (!day || r.work_date === day) && (!who || r.staff_name === who),
      );
      const r = cands.find((x) => x.status === "open") ?? cands[0];
      if (!r && seekNext()) return;
      seekDone();
      if (!r) toast("이 출근 신고를 찾지 못했어요 — 이미 처리됐을 수 있어요");
      else if (r.status === "open") setFocus({ kind: "duty", id: r.id });
      else {
        toast("이미 처리한 출근 신고예요");
        openDay(r.staff_id, r.work_date);
      }
    }
    dropLink("entry", "dutyreport", "todo", "staff", "staffname", "day");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approvalLink, entryParam, dutyRepParam, todoParam, staffNameParam, dayParam, dutyReady, data.today, data.month, data.entries, duty]);
  //   찾은 줄로 내려가 4초 동안 빛나게
  useEffect(() => {
    if (!focus) return;
    const t1 = window.setTimeout(
      () => document.getElementById(`ops-${focus.kind}-${focus.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }),
      150,
    );
    const t2 = window.setTimeout(() => setFocus(null), 4000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [focus]);

  // 계약서 — 돈을 보는 분(계약서에 시급이 있다)만: 근무자마다 '계약서 없음 · 서명 대기 · 사본 아직' (2026-11-03)
  const contractsQ = useOpsContractBranch(data.branch, canPay);
  const contractStates = useMemo(() => {
    const m = new Map<string, StaffContractState>();
    if (!contractsQ.data?.pay) return m;
    for (const s of data.staff) if (s.active) m.set(s.id, staffContractState(s, contractsQ.data.contracts, data.today));
    return m;
  }, [contractsQ.data, data.staff, data.today]);
  const contractTodo = data.staff
    .filter((s) => s.active)
    .map((s) => ({ staff: s, st: contractStates.get(s.id) }))
    .filter((x): x is { staff: OpsStaff; st: StaffContractState } => !!x.st && (x.st.missing.length + x.st.waiting.length + x.st.undelivered.length > 0));

  const active = data.staff.filter((s) => s.active);
  const gone = data.staff.filter((s) => !s.active);
  const totalMin = active.reduce((s, x) => s + (months.get(x.id)?.creditedMin ?? 0), 0);
  const totalPay = active.reduce((s, x) => s + (months.get(x.id)?.basePay ?? 0), 0);
  const totalHoliday = active.reduce((s, x) => s + (payMap.get(x.id)?.statement.holidayPay ?? 0), 0);
  const ref = data.today.slice(0, 7) === data.month.slice(0, 7) ? data.today : data.month;
  const isThisMonth = data.today.slice(0, 7) === data.month.slice(0, 7);

  // 확인할 것 — 승인 대기 · 출근 기록 없는 날 · 시간표 밖 출근
  //   날 줄은 지금 근무하는 사람만(근무자에서 뺀 사람은 빼고) · 코치가 신고한 날은 '출근 신고'에서 본다 — lib/opsDuty dutyCheckFlags
  //   승인 대기(연장 · 대타 · 시간 고침)와 출근 신고는 급여가 걸려 있어 근무자에서 뺀 사람 것도 그대로 둔다
  const pending = data.entries.filter((e) => e.status === "pending");
  const flags = dutyCheckFlags(data.staff, months, duty?.reports ?? null);
  const shownFlags = showAll ? flags : flags.slice(0, 5);

  const openStaff = data.staff.find((s) => s.id === staffSheet?.staff?.id) ?? null;
  const dayStaff = daySheet ? data.staff.find((s) => s.id === daySheet.staffId) ?? null : null;
  const dayObj = daySheet && dayStaff ? months.get(dayStaff.id)?.days.find((d) => d.date === daySheet.date) ?? null : null;

  const run = (id: string, approve: boolean) =>
    decide.mutate(
      { id, approve },
      {
        onSuccess: () => toast.success(approve ? "승인했어요" : "반려했어요"),
        onError: (e) => toast.error((e as Error).message),
      },
    );

  return (
    <>
      {/* 주인공 — 돈을 보는 분은 그 달 인건비 합계(기본급 + PT 수당), 그 밖에는 인정 시간 합계
          (2026-12-04 대표님 「인건비 이번달 저번달 등등 날짜별로」 — 위 「이번 달 · 지난달 · 10월 …」로 달을 고른다) */}
      {canPay ? (
        <section className={card}>
          <p className="text-label font-bold text-muted-foreground">
            {Number(data.month.slice(5, 7))}월 인건비
            {isThisMonth && <span className="font-normal"> · {Number(data.today.slice(8, 10))}일까지 · 진행 중</span>}
          </p>
          <p className="mt-1 text-display font-black tabular-nums leading-none text-foreground">{fmtWon(totalPay + totalHoliday + ptGross)}</p>
          <dl className="mt-3 space-y-1 text-body tabular-nums">
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">기본급 <span className="text-label">· 시간 × 시급 · 월급</span></dt>
              <dd className="font-bold text-foreground">{fmtWon(totalPay)}</dd>
            </div>
            {totalHoliday > 0 && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">주휴수당</dt>
                <dd className="font-bold text-foreground">{fmtWon(totalHoliday)}</dd>
              </div>
            )}
            {(ptGross > 0 || ptCoaches.length > 0) && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">PT 수당 <span className="text-label">· 3.3% 전</span></dt>
                <dd className="font-bold text-foreground">{ptQ.isLoading ? "불러오는 중" : fmtWon(ptGross)}</dd>
              </div>
            )}
          </dl>
          <p className="mt-2 text-label text-muted-foreground">
            근무자 {active.length}명 · 인정 시간 {fmtHours(totalMin)}시간 · 4대보험 · 세금 공제 전
          </p>
        </section>
      ) : (
        <section className={card}>
          <p className="text-label font-bold text-muted-foreground">{Number(data.month.slice(5, 7))}월 인정 시간 합계</p>
          <p className="mt-1 text-display font-black tabular-nums leading-none text-foreground">
            {fmtHours(totalMin)}
            <span className="ml-1 text-heading">시간</span>
          </p>
          <p className="mt-3 text-label text-muted-foreground">근무자 {active.length}명 · 시급 · 급여는 대표님만 봐요</p>
        </section>
      )}

      {duty && <DutySettingRow data={duty} actions={dutyAct} />}

      {/* 확인할 것 */}
      {(pending.length > 0 ||
        flags.length > 0 ||
        ptToCheck.length > 0 ||
        contractTodo.length > 0 ||
        ptRecTodo.length > 0 ||
        ptRepTodo.length > 0 ||
        ptCloseTodo.length > 0 ||
        dutyOpenList.length > 0) && (
        <section ref={todoRef} className={cn(card, "scroll-mt-4")}>
          <h2 className="text-heading font-black text-foreground">확인할 것</h2>
          {duty && (
            <DutyManagerList
              data={duty}
              actions={dutyAct}
              hq={data.hq}
              focusId={focus?.kind === "duty" ? focus.id : null}
              scheduledOf={(r) => months.get(r.staff_id)?.days.find((d) => d.date === r.work_date)?.scheduledMin ?? null}
              onOpenDay={(r) => {
                if (months.get(r.staff_id)?.days.some((d) => d.date === r.work_date)) setDaySheet({ staffId: r.staff_id, date: r.work_date });
                else toast(`${Number(r.work_date.slice(5, 7))}월로 넘겨서 열어 주세요`);
              }}
            />
          )}
          {ptRepTodo.length > 0 && (
            <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-xl border border-amber-200 bg-amber-50/60">
              {ptRepTodo.map(({ staff, n }) => (
                <li key={staff.id}>
                  <button
                    type="button"
                    onClick={() => setStaffSheet({ staff, tab: "pt" })}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left active:bg-amber-100/70"
                  >
                    <Flag className="h-5 w-5 shrink-0 text-amber-700" />
                    <span className="min-w-0 flex-1 truncate text-body text-foreground">
                      <b className="font-black">{staff.name}</b> · PT 기록 오류 신고 {n}건
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {ptCloseTodo.length > 0 && (
            <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-xl border border-amber-200 bg-amber-50/60">
              {ptCloseTodo.map(({ staff, month, st }) => (
                <li key={staff.id}>
                  <button
                    type="button"
                    onClick={() => setCloseSheet({ staffId: staff.id, month, open: true })}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left active:bg-amber-100/70"
                  >
                    <ReceiptText className="h-5 w-5 shrink-0 text-amber-700" />
                    <span className="min-w-0 flex-1 truncate text-body text-foreground">
                      <b className="font-black">{staff.name}</b> · {ptCloseTodoText(st)}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {contractTodo.length > 0 && (
            <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-xl border border-amber-200 bg-amber-50/60">
              {contractTodo.map(({ staff, st }) => (
                <li key={staff.id}>
                  <button
                    type="button"
                    onClick={() => setStaffSheet({ staff, tab: "contract" })}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left active:bg-amber-100/70"
                  >
                    <FileSignature className="h-5 w-5 shrink-0 text-amber-700" />
                    <span className="min-w-0 flex-1 truncate text-body text-foreground">
                      <b className="font-black">{staff.name}</b> · {contractTodoText(st)}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {ptRecTodo.length > 0 && (
            <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-xl border border-amber-200 bg-amber-50/60">
              {ptRecTodo.map(({ staff, n }) => (
                <li key={staff.id}>
                  <button
                    type="button"
                    onClick={() => setStaffSheet({ staff, tab: "pt" })}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left active:bg-amber-100/70"
                  >
                    <ClipboardCheck className="h-5 w-5 shrink-0 text-amber-700" />
                    <span className="min-w-0 flex-1 truncate text-body text-foreground">
                      <b className="font-black">{staff.name}</b> · PT 기록 확인 필요 {n}건
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {ptToCheck.length > 0 && (
            <ul className="mt-3 space-y-2">
              {ptToCheck.map((e) => (
                <PtCheckItem key={e.id} e={e} />
              ))}
            </ul>
          )}
          {pending.length > 0 && (
            <ul className="mt-3 space-y-2">
              {pending.map((e) => {
                const canDecide = e.kind === "cover" || data.hq;
                return (
                  <li
                    key={e.id}
                    id={`ops-entry-${e.id}`}
                    className={cn(
                      "scroll-mt-24 rounded-xl bg-amber-50 p-3 transition-shadow",
                      focus?.kind === "entry" && focus.id === e.id && "ring-2 ring-primary ring-offset-2",
                    )}
                  >
                    <p className="text-label font-bold text-amber-800">
                      {ENTRY_TITLE[e.kind]} · {fmtDay(e.work_date)}
                    </p>
                    <p className="mt-0.5 text-body text-foreground">{entryLine(e, byId)}</p>
                    {canDecide ? (
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={decide.isPending}
                          onClick={() => run(e.id, false)}
                          className="h-10 rounded-xl border border-border bg-background text-label font-black text-foreground active:scale-[0.98] disabled:opacity-50"
                        >
                          반려
                        </button>
                        <button
                          type="button"
                          disabled={decide.isPending}
                          onClick={() => run(e.id, true)}
                          className="h-10 rounded-xl bg-primary text-label font-black text-primary-foreground active:scale-[0.98] disabled:opacity-50"
                        >
                          승인
                        </button>
                      </div>
                    ) : (
                      <p className="mt-1 text-label text-muted-foreground">대표님 승인을 기다려요</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {flags.length > 0 && (
            <>
              <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-xl border border-border">
                {shownFlags.map(({ staff, day }) => (
                  <li key={`${staff.id}${day.date}`}>
                    <button
                      type="button"
                      onClick={() => setDaySheet({ staffId: staff.id, date: day.date })}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-left active:bg-secondary/60"
                    >
                      <span className="min-w-0 flex-1 truncate text-body text-foreground">
                        <b className="font-black">{staff.name}</b> · {fmtDay(day.date)}
                      </span>
                      <StatusPill status={day.status} />
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
              {flags.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="mt-2 w-full text-center text-label font-bold text-muted-foreground"
                >
                  {showAll ? "접기" : `${flags.length - 5}개 더 보기`}
                </button>
              )}
              <p className="mt-2 text-label text-muted-foreground">출근 기록이 없는 날은 0시간이에요 — 일했다면 눌러서 고쳐 주세요</p>
            </>
          )}
        </section>
      )}

      {/* PT 예약판 — 지점 전체(2026-11-14). PT 코치가 있는 지점만 읽고, 꺼진 지점은 대표님에게만 「켜기」 카드 */}
      {ptCoaches.length > 0 && !ptDemo && <OpsPtBook branch={data.branch} />}

      {/* 근무자 */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between px-5 pb-2 pt-5">
          <h2 className="text-heading font-black text-foreground">근무자</h2>
          <button
            type="button"
            onClick={() => setStaffSheet({ staff: null })}
            className="flex h-9 items-center gap-1 rounded-full bg-foreground px-3 text-label font-black text-background active:scale-95"
          >
            <Plus className="h-4 w-4" /> 추가
          </button>
        </div>
        {active.length === 0 ? (
          <p className="px-5 pb-5 text-body text-muted-foreground">근무자를 추가하고 요일마다 시간표를 넣어 주세요</p>
        ) : (
          <ul className="divide-y divide-border/70 border-t border-border/70">
            {active.map((s) => {
              const m = months.get(s.id);
              const sched = scheduleSummary(s, data.rules, ref);
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setStaffSheet({ staff: s })}
                    className="flex w-full items-center gap-3 px-5 py-3.5 text-left active:bg-secondary/60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex min-w-0 items-center gap-1.5">
                        <span className="shrink-0 text-body font-black text-foreground">{s.name}</span>
                        <span className="truncate rounded-full bg-secondary px-2 py-0.5 text-micro font-bold text-muted-foreground">
                          {OPS_KIND_LABEL[s.kind]}
                        </span>
                      </p>
                      <p className="mt-0.5 truncate text-label text-muted-foreground">
                        {(m?.missing ?? 0) > 0 && <span className="font-bold text-destructive">출근 없음 {m!.missing}일 · </span>}
                        {(contractStates.get(s.id)?.missing.length ?? 0) > 0 ? (
                          <span className="font-bold text-amber-700">계약서 없음 · </span>
                        ) : (contractStates.get(s.id)?.waiting.length ?? 0) > 0 ? (
                          <span className="font-bold text-amber-700">서명 대기 · </span>
                        ) : null}
                        {sched || "시간표를 넣어 주세요"}
                      </p>
                      {s.pt_freelancer && ptRecordBasis ? (
                        ptRowByCoach.get(s.id) && (
                          <p className="mt-0.5 text-label font-bold tabular-nums text-primary">
                            PT {ptRowByCoach.get(s.id)!.uses}회
                            {ptRowByCoach.get(s.id)!.gross != null ? ` · ${fmtWon(ptRowByCoach.get(s.id)!.gross ?? 0)}` : ""}
                            {ptRowByCoach.get(s.id)!.hold > 0 ? ` · 보류 ${ptRowByCoach.get(s.id)!.hold}` : ""}
                          </p>
                        )
                      ) : (
                        s.pt_freelancer &&
                        ptByCoach.get(s.id) && (
                          <p className="mt-0.5 text-label font-bold tabular-nums text-primary">
                            PT {ptByCoach.get(s.id)!.uses}회
                            {ptByCoach.get(s.id)!.gross != null ? ` · ${fmtWon(ptByCoach.get(s.id)!.gross ?? 0)}` : ""}
                          </p>
                        )
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-body font-black tabular-nums text-foreground">{fmtHours(m?.creditedMin ?? 0)}시간</p>
                      {/* 금액 — 돈을 보는 분이거나 본인 카드만 (지점장은 남의 시급을 받지 않아 basePay 가 비어 있다) */}
                      {(canPay || m?.basePay != null) && (
                        <p className="text-label tabular-nums text-muted-foreground">
                          {m?.basePay == null ? "—" : s.pay_type === "none" ? "무급" : fmtWon(m.basePay)}
                        </p>
                      )}
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {gone.length > 0 && (
          <details className="border-t border-border/70">
            <summary className="cursor-pointer px-5 py-3 text-label font-bold text-muted-foreground">지금 근무 안 함 {gone.length}명</summary>
            <ul className="divide-y divide-border/70">
              {gone.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setStaffSheet({ staff: s })}
                    className="flex w-full items-center gap-3 px-5 py-3 text-left active:bg-secondary/60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-body font-bold text-foreground">{s.name}</p>
                      {/* 사유(군 복무 · 휴직 · 퇴사)는 메모 첫머리 — '그만둠'으로 단정하지 않는다 (2026-10-29 대표님) */}
                      {s.note && <p className="truncate text-label text-muted-foreground">{s.note}</p>}
                    </div>
                    <span className="shrink-0 text-label tabular-nums text-muted-foreground">{fmtHours(months.get(s.id)?.creditedMin ?? 0)}시간</span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <OpsStaffSheet
        open={!!staffSheet}
        onClose={() => {
          setStaffSheet(null);
          setPtFocus(false);
        }}
        branch={data.branch}
        staff={openStaff}
        rules={data.rules}
        summary={openStaff ? months.get(openStaff.id) ?? null : null}
        canPay={canPay}
        initialTab={staffSheet?.tab}
        payNode={
          openStaff && payMap.get(openStaff.id) ? (
            <OpsPayStatement
              pay={payMap.get(openStaff.id)!}
              staffId={openStaff.id}
              month={data.month}
              today={data.today}
              creditedHours={Math.round(((months.get(openStaff.id)?.creditedMin ?? 0) / 60) * 10) / 10}
              hourlyWage={openStaff.pay_type === "hourly" ? openStaff.hourly_wage : null}
              canConfirm={canPay}
              confirmedBy={paySheetQ.data?.confirms.find((c) => c.staff_id === openStaff.id)?.confirmed_by_name}
              confirmedAt={paySheetQ.data?.confirms.find((c) => c.staff_id === openStaff.id)?.confirmed_at}
            />
          ) : null
        }
        onPickDay={(d) => openStaff && setDaySheet({ staffId: openStaff.id, date: d.date })}
        ptPanel={
          openStaff?.pt_freelancer && pt && ptByCoach.get(openStaff.id) ? (
            <>
              <OpsPtRecord
                branch={data.branch}
                manage
                payBelow
                coachId={ptDemo ? PT_SAMPLE_COACH : openStaff.id}
                month={data.month}
                demo={ptDemo}
                focusTodo={ptFocus}
              />
              <OpsPtPay
                branch={data.branch}
                coachId={ptDemo ? PT_SAMPLE_COACH : openStaff.id}
                month={data.month}
                rates={ptDemo ? PT_SAMPLE_RATES : ptPay ? pt.rates : null}
                monthEvents={ptDemo ? undefined : pt.events}
                manage
                coachName={openStaff.name}
                demo={ptDemo}
                asOfficial={ptDemo}
                panelBelow
              />
              <OpsPtPanel
                summary={ptByCoach.get(openStaff.id)!}
                events={pt.events.filter((e) => e.coach_staff_id === openStaff.id)}
                manage
                showPay={ptPay}
              />
            </>
          ) : undefined
        }
      />
      {/* PT 월 마감 — '확인할 것'의 승인 대기에서 바로 연다 */}
      {ptCloseCtx && (
        <PtCloseSheet
          open={!!closeSheet?.open}
          onClose={() => setCloseSheet((v) => (v ? { ...v, open: false } : v))}
          branch={data.branch}
          coachId={closeSheet?.staffId ?? ""}
          coachName={data.staff.find((s) => s.id === closeSheet?.staffId)?.name}
          st={closeSt}
          cd={ptCloseCtx.cd}
          manage
        />
      )}
      <OpsDaySheet
        open={!!dayObj}
        onClose={() => setDaySheet(null)}
        staff={dayStaff}
        day={dayObj}
        hq={data.hq}
        manage
        colleagues={data.colleagues}
        staffById={byId}
        entries={data.entries}
        duty={duty ? { data: duty, actions: dutyAct, today: data.today, nowHm: data.now_hm } : null}
      />
    </>
  );
};

// ───────────────────────── 코치님 (내 근무) ─────────────────────────
const CoachView = ({ data, onOpenContract, ptDemo }: { data: OpsMonthData; onOpenContract: (id: string) => void; ptDemo: boolean }) => {
  const cancel = useOpsEntryCancel();
  // 내 계약서 — 서명할 것은 맨 위, 서명한 것은 내 시간표 아래 (2026-11-03)
  const contractsQ = useOpsContractMine();
  const myContracts = visibleContracts(contractsQ.data ?? []);
  const toSign = myContracts.filter((c) => c.status === "sent");
  const myDone = myContracts.filter((c) => c.status !== "sent");
  const byId = useMemo(() => buildStaffById(data), [data]);
  const mine = data.staff.find((s) => s.mine) ?? data.staff[0] ?? null;
  const ctx = useMemo(
    () => ({ rules: data.rules, entries: data.entries, checkins: data.checkins, staffById: byId, today: data.today, nowHm: data.now_hm }),
    [data, byId],
  );
  const month = useMemo(() => (mine ? computeStaffMonth(mine, data.month, ctx) : null), [mine, data.month, ctx]);
  // 내 급여 명세(2026-12-04 대표님 「근로자도 정확히 알 수 있도록」) — 서버는 본인 것만 보낸다
  const paySheetQ = useOpsPaySheet(data.branch, data.month, !!month && month.basePay != null);
  const myPay = useMemo(
    () => (mine && month ? (buildPayMap({ ...data, staff: [mine] }, new Map([[mine.id, month]]), paySheetQ.data).get(mine.id) ?? null) : null),
    [mine, month, data, paySheetQ.data],
  );
  const [pick, setPick] = useState<{ date: string; kind?: DutyKind } | null>(null);
  // 출근 확정(2026-11-12) — 내 출근 신고. 서버에 함수가 없으면 예전 화면
  const dutyQ = useOpsDuty(data.branch);
  const dutyAct = useOpsDutyActions(data.branch);
  const duty = dutyQ.data?.available ? dutyQ.data : null;
  // 알림 링크 /office?tab=work&duty=<날짜> — 그날 시트를 「출근 신고」로 연다
  const [params, setParams] = useSearchParams();
  const dutyParam = params.get("duty");
  useEffect(() => {
    if (!dutyParam || !month || !duty) return;
    if (/^\d{4}-\d{2}-\d{2}$/.test(dutyParam) && month.days.some((d) => d.date === dutyParam)) setPick({ date: dutyParam, kind: "here" });
    setParams(
      (p) => {
        p.delete("duty");
        return p;
      },
      { replace: true },
    );
  }, [dutyParam, month, duty, setParams]);
  // 캘린더 3-3 — 「일정」 탭에서 휴무를 넣은 뒤 /office?tab=work&cover=<날짜> : 그날 시트를 연다(수업이 있으면 「수업 대타」부터)
  const coverParam = params.get("cover");
  useEffect(() => {
    if (!coverParam || !month) return;
    if (/^\d{4}-\d{2}-\d{2}$/.test(coverParam)) {
      if (month.days.some((d) => d.date === coverParam)) setPick({ date: coverParam });
      else toast(`${Number(coverParam.slice(5, 7))}월 근무에서 열어 주세요`);
    }
    setParams(
      (p) => {
        p.delete("cover");
        return p;
      },
      { replace: true },
    );
  }, [coverParam, month, setParams]);
  // PT 위탁 코치 — 내 PT 회원 · 이번 달 차감 · 내 PT 수당(서버가 본인에게 수당표를 보낼 때만)
  const ptQ = useOpsPtMonth(data.branch, data.month, !!mine?.pt_freelancer);
  const ptPay = !!ptQ.data?.pay && (ptQ.data?.rates.length ?? 0) > 0;
  //   내 PT 회원 이름도 PT 이름표로(2026-11-26) — 아래 「오늘 PT」와 같은 자료(같은 캐시)라 서버를 더 부르지 않는다
  const ptRecQ = useOpsPtRecord(data.branch, { enabled: !!mine?.pt_freelancer && !ptDemo });
  const ptShown = useMemo(() => withPtLabels(ptQ.data, ptRecQ.data?.members), [ptQ.data, ptRecQ.data]);
  const ptSummary = useMemo(
    () => (ptShown && mine ? computePtMonth(ptShown.events, ptShown.members, ptPay ? ptShown.rates : null, mine.id) : null),
    [ptShown, mine, ptPay],
  );
  // PT 월 마감(2026-11-16 2-2) — 달이 끝나면 내 수당 줄을 보고 확정한다. 서버에 마감 함수가 없으면 null(예전 화면)
  const ptCloseCtx = usePtCloseBook(data.branch, ptPay && ptQ.data ? ptQ.data.rates : null, { enabled: !!mine?.pt_freelancer && !ptDemo });

  if (!mine || !month) {
    return (
      <div className={cn(card, "text-center")}>
        <p className="text-body font-bold text-foreground">아직 내 근무 카드가 없어요</p>
        <p className="mt-1 text-label text-muted-foreground">지점장님이 근무자로 넣어 주면 여기에서 근무 시간을 볼 수 있어요</p>
      </div>
    );
  }

  const ref = data.today.slice(0, 7) === data.month.slice(0, 7) ? data.today : data.month;
  const isThisMonth = data.today.slice(0, 7) === data.month.slice(0, 7);
  const sched = scheduleSummary(mine, data.rules, ref);
  const days = month.days.filter((d) => d.status !== "none" || d.creditedMin > 0);
  const myRequests = data.entries.filter((e) => e.requested_by_me && (e.kind === "overtime" || e.kind === "cover"));
  const dayObj = pick ? month.days.find((d) => d.date === pick.date) ?? null : null;

  return (
    <>
      {/* 서명할 계약서 — 맨 위 */}
      {toSign.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onOpenContract(c.id)}
          className="flex w-full items-center gap-3 rounded-2xl bg-primary px-4 py-4 text-left text-primary-foreground shadow-elev-1 active:scale-[0.99]"
        >
          <FileSignature className="h-7 w-7 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-black">
              {contractShortName(c.kind)}
              {josa(contractShortName(c.kind), "이", "가")} 도착했어요
            </p>
            <p className="text-label opacity-90">읽고 손가락으로 서명해 주세요</p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0" />
        </button>
      ))}

      {/* PT 수당 확정 — 끝난 달 가운데 아직 확정하지 않은 달이 있을 때 (2026-11-16 2-2) */}
      {mine.pt_freelancer && ptCloseCtx && <PtCloseDueCard branch={data.branch} coachId={mine.id} ctx={ptCloseCtx} />}

      {/* 출근 확정 — 오늘 출근 기록이 아직 없음 · 출근 기록 없는 날 (2026-11-12) */}
      {duty && (
        <DutyCoachCards
          staff={mine}
          days={month.days}
          data={duty}
          today={data.today}
          nowHm={data.now_hm}
          onOpenDay={(date, kind) => (month.days.some((d) => d.date === date) ? setPick({ date, kind }) : toast(`${Number(date.slice(5, 7))}월로 넘겨서 열어 주세요`))}
        />
      )}

      {/* PT 위탁 코치 — PT 예약판(2026-11-14 · 켠 지점만) → 오늘 PT · 확인 필요 (켠 지점만 그린다, 2026-11-11) */}
      {mine.pt_freelancer && !ptDemo && <OpsPtBook branch={data.branch} />}
      {mine.pt_freelancer && !ptDemo && <OpsPtRecord branch={data.branch} coachId={mine.id} />}

      {/* 주인공 — 이번 달 내 근무 */}
      <section className={card}>
        <p className="text-label font-bold text-muted-foreground">{Number(data.month.slice(5, 7))}월 내 근무</p>
        <p className="mt-1 text-display font-black tabular-nums leading-none text-foreground">
          {fmtHours(month.creditedMin)}
          <span className="ml-1 text-heading">시간</span>
        </p>
        <p className="mt-2 text-label text-muted-foreground">
          근무 {month.workDays}일{month.overtimeMin > 0 ? ` · 연장 ${fmtDuration(month.overtimeMin)}` : ""}
          {month.pending > 0 ? ` · 승인 대기 ${month.pending}` : ""}
        </p>
        {/* 내 금액 — 본인 카드의 시급 · 월급만 서버가 보낸다 (2026-10-29 대표님 "본인 금액도 보여주기") */}
        {month.basePay != null && mine.pay_type !== "none" && !myPay && (
          <div className="mt-3 rounded-xl bg-secondary/60 px-3 py-2.5">
            <p className="text-body font-black tabular-nums text-foreground">
              {mine.pay_type === "monthly" ? "월급" : "이번 달 예상"} {fmtWon(month.basePay)}
            </p>
            <p className="text-label text-muted-foreground">
              {mine.pay_type === "hourly" && mine.hourly_wage ? `시급 ${fmtWon(mine.hourly_wage)} × 인정 시간 · ` : ""}
              주휴 · 공제 전 · 확정은 월 마감 때
            </p>
          </div>
        )}
      </section>

      {/* 내 급여 명세 — 지급 · 공제 · 실수령 (본인 것만) */}
      {myPay && (
        <OpsPayStatement
          pay={myPay}
          staffId={mine.id}
          month={data.month}
          today={data.today}
          creditedHours={Math.round((month.creditedMin / 60) * 10) / 10}
          hourlyWage={mine.pay_type === "hourly" ? mine.hourly_wage : null}
          canConfirm={false}
          confirmedBy={paySheetQ.data?.confirms[0]?.confirmed_by_name}
          confirmedAt={paySheetQ.data?.confirms[0]?.confirmed_at}
        />
      )}

      {mine.checkin_required && !(duty && month.missing > 0) && (
        <div
          className={cn(
            "rounded-2xl px-4 py-3",
            month.missing > 0 ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
          )}
        >
          <p className="text-body font-black">
            {month.missing > 0 ? `출근 기록이 없는 날 ${month.missing}일` : "출근할 때 입구 얼굴 인식을 꼭 찍어 주세요"}
          </p>
          <p className="mt-0.5 text-label">
            {month.missing > 0
              ? "안 찍은 날은 0시간이에요 — 일했다면 지점장님께 말씀해 주세요"
              : duty
                ? "인식이 안 됐거나 일찍 갔으면 날짜를 눌러 알려 주세요 · 퇴근은 시간표대로 자동이에요"
                : "안 찍은 날은 0시간 · 퇴근은 시간표대로 자동이에요"}
          </p>
        </div>
      )}

      <section className={card}>
        <h2 className="text-heading font-black text-foreground">내 시간표</h2>
        <p className="mt-1 text-body text-foreground">{sched || "아직 시간표가 없어요 — 지점장님이 넣어 줘요"}</p>
      </section>

      {ptSummary && ptQ.data && (
        <section className={card}>
          <h2 className="mb-3 text-heading font-black text-foreground">PT</h2>
          {/* 「기록 + 차감」 수당(2026-11-16 2단계) — 전환 달 앞은 미리 보기 · PT 기록을 안 켠 지점은 안 보인다 */}
          {!ptDemo && (
            <OpsPtPay branch={data.branch} coachId={mine.id} month={data.month} rates={ptPay ? ptQ.data.rates : null} monthEvents={ptQ.data.events} panelBelow />
          )}
          <OpsPtPanel summary={ptSummary} events={(ptShown ?? ptQ.data).events.filter((e) => e.coach_staff_id === mine.id)} manage={false} showPay={ptPay} />
        </section>
      )}

      {/* 내 계약서 — 서명한 것 · 무효 (언제든 보기 · PDF) */}
      {myDone.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-border bg-card">
          <h2 className="px-5 pb-2 pt-5 text-heading font-black text-foreground">내 계약서</h2>
          <ul className="divide-y divide-border/70 border-t border-border/70">
            {myDone.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onOpenContract(c.id)}
                  className="flex w-full items-center gap-3 px-5 py-3.5 text-left active:bg-secondary/60"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body font-bold text-foreground">{c.title}</p>
                    <p className="truncate text-label text-muted-foreground">
                      {c.status === "signed" ? `${krShortDay(c.signed_at)} 서명 · 보기 · PDF` : c.void_reason || "무효"}
                    </p>
                  </div>
                  {c.status === "void" && (
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-micro font-bold", CONTRACT_STATUS.void.cls)}>
                      {CONTRACT_STATUS.void.label}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="px-5 pb-2 pt-5">
          <h2 className="text-heading font-black text-foreground">날짜별 근무</h2>
          <p className="mt-0.5 text-label text-muted-foreground">
            {duty ? "날짜를 누르면 출근 신고 · 수업 대타 · 연장 근무를 신청해요" : "날짜를 누르면 수업 대타 · 연장 근무를 신청해요"}
          </p>
        </div>
        {days.length === 0 ? (
          <p className="px-5 pb-5 text-body text-muted-foreground">이번 달 근무가 없어요</p>
        ) : (
          <ul className="divide-y divide-border/70 border-t border-border/70">
            {days.map((d) => (
              <DayRow key={d.date} day={d} onClick={() => setPick({ date: d.date })} />
            ))}
          </ul>
        )}
      </section>

      {duty && <DutyMyReports staffId={mine.id} data={duty} actions={dutyAct} />}

      {myRequests.length > 0 && (
        <section className={card}>
          <h2 className="text-heading font-black text-foreground">내 요청</h2>
          <ul className="mt-3 space-y-2">
            {myRequests.map((e) => (
              <li key={e.id} className="flex items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-bold text-foreground">
                    {e.kind === "overtime"
                      ? `연장 근무 ${fmtDuration(e.minutes ?? 0)}`
                      : `수업 대타 → ${byId.get(e.cover_staff_id ?? "")?.name ?? "동료"}`}
                  </p>
                  <p className="truncate text-label text-muted-foreground">
                    {fmtDay(e.work_date)}
                    {e.kind === "cover" ? ` · ${e.start_time}~${e.end_time}` : ""}
                    {e.decide_note || e.reason ? ` · ${e.decide_note || e.reason}` : ""}
                  </p>
                </div>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-micro font-bold", ENTRY_STATUS[e.status].cls)}>
                  {ENTRY_STATUS[e.status].label}
                </span>
                {e.status === "pending" && (
                  <button
                    type="button"
                    disabled={cancel.isPending}
                    onClick={() =>
                      cancel.mutate(e.id, {
                        onSuccess: () => toast.success("요청을 취소했어요"),
                        onError: (err) => toast.error((err as Error).message),
                      })
                    }
                    className="shrink-0 text-label font-bold text-muted-foreground underline underline-offset-2"
                  >
                    취소
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <OpsDaySheet
        open={!!dayObj}
        onClose={() => setPick(null)}
        staff={mine}
        day={dayObj}
        hq={data.hq}
        manage={false}
        colleagues={data.colleagues}
        staffById={byId}
        entries={data.entries}
        duty={duty ? { data: duty, actions: dutyAct, today: data.today, nowHm: data.now_hm } : null}
        initialDutyKind={pick?.kind ?? null}
      />
    </>
  );
};

export default OpsWorkTab;

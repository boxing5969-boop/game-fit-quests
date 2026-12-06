/**
 * 153운영본부 · PT 기록 1단계 — 코치 「오늘 PT」 · 확인 필요 · 수업 기록 (2026-11-11 대표님 「추천대로 진행하자」
 *   · 보고서 https://claude.ai/artifact/Dzy15seo1Y6ZWd2DapywyZ)
 *
 *   코치 화면(「근무」 탭 맨 위): 오늘 들어온 PT 회원마다 [개인 운동] [수업 완료] · [안 온 회원 기록](노쇼 · 당일취소 · 일정 변경 · 코치 사정)
 *     · 확인 필요(사유 없는 차감 · 기록 없는 입장 · 차감 대기 …) · 최근 기록. 알림 링크 /office?tab=work&pt=today 로 오면 여기로 내려온다.
 *   관리자 화면(근무자 카드 'PT' 탭 위쪽): 그 코치의 확인 필요(늦은 기록 확인 포함) · 달별 수업 기록 · 차감 기준 / 기록 기준 횟수.
 *     돈은 여기 없다(수당은 아래 OpsPtPanel — 기준은 그대로 차감 기록).
 *   짝짓기 · 판정은 src/lib/opsPtRecord.ts. 지점마다 대표님이 켠 곳만 보인다(꺼져 있으면 아무것도 안 그린다).
 *   `demo` = 예시 화면(?demo=1) — 지어낸 회원 · 이 기기 안에서만 바뀜.
 *   오류 신고 (2026-11-12 대표님 「pt 선생님이 볼때 오류가 있으면 오류신고」): 코치 = 기록 시트 · 사유 없는 차감 · 차감 대기의
 *     「오류 신고」 + 「오늘 PT」 아래 단추 → 보낸 신고 목록 / 관리자 = 'PT' 탭 맨 위 받은 신고 → 신고대로 고치기(이 기록 시트) · 처리.
 *     사유 없는 차감은 출석으로 어림한 날(guess)을 먼저 묻는다 — 차감이 수업 다음 날 잡혀 기록 날짜가 틀어진 일. 화면 조각은 OpsPtReport.tsx.
 *   자동 기록 (2026-11-12 근무 1단계 · 대표님 「추천대로하자」): 대표님이 켠 지점(data.auto)은 브로제이 차감 + 그날 입장이면
 *     서버가 '수업' 기록을 넣는다(source 'auto' — 줄에 「자동」). 코치님은 수업이면 브로제이 차감만 · 「오늘 PT」에는 [개인 운동]만 ·
 *     이틀 안의 입장은 묻지 않는다(waiting). 노쇼 · 당일취소 · 일정 변경 · 코치 사정은 지금처럼 직접 적는다.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, Flag, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import {
  PT_KIND_HINT,
  PT_KIND_LABEL,
  PT_NO_ENTRY_MONTH_LIMIT,
  PT_REASON_LABEL,
  addDays,
  isUseKind,
  matchPtRecord,
  mdOf,
  ptCounts,
  ptDraftError,
  ptDraftPayload,
  ptAutoNoteRest,
  ptMemberName,
  ptMemberSub,
  ptMonthCompare,
  ptNearEntry,
  ptRowStatus,
  ptTodayList,
  type PtDraft,
  type PtExtra,
  type PtKind,
  type PtMatchResult,
  type PtNoEntryReason,
  type PtRecMember,
  type PtRecordData,
  type PtRow,
  type PtUnrecorded,
} from "@/lib/opsPtRecord";
import { ptPayMonth, ptPayMonthCovered } from "@/lib/opsPtPay";
import { isPerClassTicket, ptModeSizeAt, ptPerClassTicket, PT_TEAM_CLASS_NAME, PT_TEAM_CLASS_SESSIONS, PT_TEAM_CLASS_SIZES } from "@/lib/opsPt";
import { PT_SAMPLE_COACH, PT_SAMPLE_RATES } from "@/lib/opsPtRecordSample";
import { ptAskFor, ptOpenAsks, type PtAskTarget } from "@/lib/opsPtAsk";
import { PT_REPORT_KIND_LABEL, emptyPtReportDraft, ptReportFixReply, type PtReport, type PtReportFix } from "@/lib/opsPtReport";
import { useOpsPtRecord, useOpsPtRecordActions } from "@/services/opsPtRecordService";
import { useOpsPtCheckActions } from "@/services/opsPtCheckService";
import type { PtMemberCheck } from "@/lib/opsPtCheck";
import { useOpsPtAskActions, useOpsPtAsks } from "@/services/opsPtAskService";
import { useOpsPtReportActions, useOpsPtReports } from "@/services/opsPtReportService";
import { usePtCloseBook } from "./OpsPtClose";
import OpsPtPay from "./OpsPtPay";
import { ptTicketLabel } from "./OpsPtPanel";
import { PtAskInbox, PtAskNote, PtAskSheet, type PtAskInit } from "./OpsPtAsk";
import { PtReportLink, PtReportList, PtReportResolveSheet, PtReportSheet, type PtReportInit, type PtResolveInit } from "./OpsPtReport";
import { PtCheckNote, PtCheckReplySheet, PtCheckToggle } from "./OpsPtCheck";
import { OpsButton, OpsChip, OpsLabel, OpsSheet, fmtDay, kstToday, monthOf, opsInput } from "./OpsParts";

const KINDS: PtKind[] = ["lesson", "noshow", "late_cancel", "moved", "coach_cancel", "self"];
const REASONS: PtNoEntryReason[] = ["door_open", "manual", "other"];
const REASON_SHORT: Record<PtNoEntryReason, string> = { door_open: "문 열림", manual: "체크 못 함", other: "그 밖" };
const KIND_CLS: Record<PtKind, string> = {
  lesson: "bg-primary/10 text-primary",
  noshow: "bg-amber-100 text-amber-800",
  late_cancel: "bg-amber-100 text-amber-800",
  moved: "bg-secondary text-muted-foreground",
  coach_cancel: "bg-secondary text-muted-foreground",
  self: "bg-secondary text-muted-foreground",
};
const TONE = { ok: "text-primary", warn: "text-amber-700", muted: "text-muted-foreground" } as const;
const smallBtn = "h-10 rounded-xl px-3 text-label font-black active:scale-[0.98] disabled:opacity-50";
const plainBtn = cn(smallBtn, "border border-border bg-background text-foreground");
const mainBtn = cn(smallBtn, "bg-primary text-primary-foreground");

/** "2026-11-11T18:02:00+09:00" → "18:02" (KST) */
const hm = (iso: string) => {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false }).format(t);
};

type Actions = ReturnType<typeof useOpsPtRecordActions>;
interface SheetInit {
  draft: PtDraft;
  /** 고치는 기록 */
  row?: PtRow;
  /** 회원을 바꾸지 못하게(알림 · 확인 필요에서 열었을 때) */
  lockMember?: boolean;
  hint?: string;
  /** 지우기 화면으로 열기(오류 신고 「기록 지우기」) — 지우는 이유를 채워 둔다 */
  startRemoving?: boolean;
  removeReason?: string;
  /** 저장 · 지우기가 끝난 뒤(오류 신고를 '고쳤어요'로 닫기) */
  onSaved?: () => void;
}

const WD = ["일", "월", "화", "수", "목", "금", "토"];
/** "11/11(수)" */
const mdw = (date: string) => `${mdOf(date)}(${WD[new Date(`${date}T00:00:00Z`).getUTCDay()]})`;

/** 기록 한 줄 → 오류 신고 시트 */
const reportFromRow = (r: PtRow): PtReportInit => ({
  draft: emptyPtReportDraft({
    session_id: r.s.id,
    member_user_id: r.s.member_user_id,
    member_name: r.s.member_name,
    about_date: r.s.session_date,
  }),
  context: `${r.name} · ${PT_KIND_LABEL[r.s.kind]}${r.s.uses > 1 ? ` ${r.s.uses}회` : ""} · ${fmtDay(r.s.session_date)}`,
  lockMember: true,
});

/** 사유 없는 차감 → 오류 신고 시트 */
const reportFromExtra = (x: PtExtra): PtReportInit => ({
  draft: emptyPtReportDraft({
    event_id: x.eventId,
    member_user_id: x.userId,
    member_name: x.name,
    about_date: x.workDate,
    right_date: x.guess?.date ?? null,
  }),
  context: `${x.name} · 차감 ${x.count}회 · ${fmtDay(x.workDate)}에 잡힘`,
  lockMember: true,
});

const emptyDraft = (today: string, more: Partial<PtDraft> = {}): PtDraft => ({
  member_user_id: null,
  member_name: "",
  kind: "noshow",
  session_date: today,
  uses: 1,
  moved_to: null,
  no_entry_reason: null,
  note: "",
  ...more,
});

// ───────────────────────── 기록 한 줄 ─────────────────────────
/** 서버가 넣은 자동 기록(브로제이 차감 + 그날 입장) — 「자동」 표시가 같은 말을 하니 기본 메모는 줄에 다시 쓰지 않는다(뒤에 붙은 말만 · 12-06) */
const isAutoRow = (r: PtRow) => r.s.source === "auto";
const shownNote = (r: PtRow) => (isAutoRow(r) ? ptAutoNoteRest(r.s.note) : r.s.note);
const AUTO_HINT = "브로제이 차감 + 그날 입장으로 앱이 넣은 기록이에요 — 다르면 고치거나 지워 주세요";

const RecordRow = ({ r, onClick }: { r: PtRow; onClick: () => void }) => {
  const st = ptRowStatus(r);
  const note = shownNote(r);
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-center gap-2 px-4 py-3 text-left active:bg-secondary/60">
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-body font-bold text-foreground">{r.name}</span>
            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-micro font-bold", KIND_CLS[r.s.kind])}>
              {PT_KIND_LABEL[r.s.kind]}
              {r.s.uses > 1 ? ` ${r.s.uses}회` : ""}
            </span>
            {isAutoRow(r) && <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-micro font-bold text-muted-foreground">자동</span>}
          </p>
          <p className="truncate text-label text-muted-foreground">
            {fmtDay(r.s.session_date)}
            {r.entryAt ? ` · 입장 ${hm(r.entryAt)}` : r.noEntry ? ` · 출석 없음${r.s.no_entry_reason ? ` · ${REASON_SHORT[r.s.no_entry_reason]}` : ""}` : ""}
            {note ? ` · ${note}` : ""}
          </p>
        </div>
        {st.text && <span className={cn("shrink-0 text-label font-bold", TONE[st.tone])}>{st.text}</span>}
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
    </li>
  );
};

// ───────────────────────── 넣기 · 고치기 시트 ─────────────────────────
const RecordSheet = ({
  init,
  onClose,
  branch,
  data,
  manage,
  coachId,
  actions,
  onReport,
}: {
  init: SheetInit | null;
  onClose: () => void;
  branch: string;
  data: PtRecordData;
  manage: boolean;
  coachId: string | null;
  actions: Actions;
  /** 코치 — 고치는 기록이 이상하면 오류 신고 시트로 */
  onReport?: (row: PtRow) => void;
}) => {
  const today = data.today ?? kstToday();
  const members = useMemo(() => data.members ?? [], [data.members]);
  const [draft, setDraft] = useState<PtDraft>(() => emptyDraft(today));
  const [typing, setTyping] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState("");
  const [labelFor, setLabelFor] = useState<string | null>(null);
  const [labelText, setLabelText] = useState("");
  // 2:1 PT(2026-12-03 대표님 「2:1 2인 피티 수업당 한번」) — 이름표 고치는 줄에서 관리자만 · 그날부터
  const [pairOn, setPairOn] = useState(false);
  const [pairFrom, setPairFrom] = useState(today);
  const pairNow = (userId: string) => ptModeSizeAt(data.modes, userId, today) >= 2;
  useEffect(() => {
    if (!init) return;
    setDraft(init.draft);
    setTyping(!init.draft.member_user_id && !!init.draft.member_name);
    setRemoving(!!init.startRemoving);
    setReason(init.removeReason ?? "");
    setLabelFor(null);
  }, [init]);

  const editing = !!init?.row;
  const lock = editing || !!init?.lockMember;
  const picked = members.find((m) => m.user_id === draft.member_user_id) ?? null;
  const hasEntry = !!draft.member_user_id && (data.attendance ?? []).some((a) => a.user_id === draft.member_user_id && a.date === draft.session_date);
  const needReason = draft.kind === "lesson" && !!draft.member_user_id && !hasEntry;
  // 고른 날 출석이 없는데 그 앞 이틀 안에 입장이 있으면 — 그날로 바꾸기를 먼저 권한다(2026-11-12 차감 날로 잘못 적은 일)
  const near = needReason
    ? ptNearEntry(data.attendance ?? [], draft.member_user_id, draft.session_date, (d) =>
        (data.sessions ?? []).some((s) => s.id !== draft.id && s.member_user_id === draft.member_user_id && s.session_date === d && isUseKind(s.kind)),
      )
    : null;
  const lateNote = isUseKind(draft.kind) && draft.session_date < today && !manage;
  const set = (p: Partial<PtDraft>) => setDraft((d) => ({ ...d, ...p }));
  const busy = actions.save.isPending || actions.remove.isPending;
  // 단체 PT(2026-12-03) — 이름만 기록 + 「단체 PT n인 m회 (수업당)」 → 서버가 같은 날 수당 줄(차감)을 함께 남긴다
  const teamClass = !draft.member_user_id && isPerClassTicket(draft.ticket_name);
  const teamSize = Number(draft.ticket_name?.match(/(\d+)\s*인/)?.[1] ?? PT_TEAM_CLASS_SIZES[0]);
  const teamSessions = Number(draft.ticket_name?.match(/(\d+)\s*회/)?.[1] ?? PT_TEAM_CLASS_SESSIONS[0]);
  const setTeam = (size: number, sessions: number) => set({ ticket_name: ptPerClassTicket(size, sessions) });

  const save = () => {
    const err = ptDraftError(draft, { today, hasEntry });
    if (err) {
      toast.error(err);
      return;
    }
    actions.save.mutate(ptDraftPayload(branch, { ...draft, no_entry_reason: needReason ? draft.no_entry_reason : null, coach_staff_id: manage ? coachId : undefined }), {
      onSuccess: () => {
        toast.success(
          editing
            ? "고쳤어요"
            : teamClass
              ? draft.kind === "lesson"
                ? "기록했어요 — 단체 PT 수당 줄도 함께 넣었어요"
                : "기록했어요"
              : isUseKind(draft.kind)
                ? "기록했어요 — 브로제이 차감도 해 주세요"
                : "기록했어요",
        );
        init?.onSaved?.();
        onClose();
      },
      onError: (e) => toast.error((e as Error).message),
    });
  };
  const remove = () => {
    if (!init?.row) return;
    if (reason.trim().length < 2) {
      toast.error("지우는 이유를 적어 주세요");
      return;
    }
    actions.remove.mutate(
      { id: init.row.s.id, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success("기록을 지웠어요");
          init?.onSaved?.();
          onClose();
        },
        onError: (e) => toast.error((e as Error).message),
      },
    );
  };
  const saveLabel = async (m: PtRecMember) => {
    const pairChanged = manage && pairOn !== pairNow(m.user_id);
    try {
      if (labelText.trim() !== (m.label ?? "").trim() || !pairChanged) await actions.label.mutateAsync({ member: m.user_id, label: labelText });
      if (pairChanged) await actions.mode.mutateAsync({ member: m.user_id, size: pairOn ? 2 : 1, from: pairFrom });
      toast.success(
        pairChanged
          ? pairOn
            ? `${mdOf(pairFrom)}부터 2:1 PT 로 셈해요 — 수당은 수업 한 번에 한 번`
            : `${mdOf(pairFrom)}부터 다시 1:1 로 셈해요`
          : labelText.trim()
            ? "이름표를 붙였어요"
            : "이름표를 뗐어요",
      );
      setLabelFor(null);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const memberLine = (m: PtRecMember) =>
    [ptTicketLabel(m.ticket), m.remaining != null ? `남음 ${m.remaining}회` : "", ptMemberSub(m)].filter(Boolean).join(" · ");

  return (
    <OpsSheet
      open={!!init}
      onClose={onClose}
      stacked={manage}
      title={editing ? "기록 고치기" : "PT 기록"}
      footer={
        removing ? (
          <div className="grid grid-cols-2 gap-2">
            <OpsButton tone="plain" onClick={() => setRemoving(false)} disabled={busy}>
              돌아가기
            </OpsButton>
            <OpsButton tone="danger" onClick={remove} disabled={busy}>
              기록 지우기
            </OpsButton>
          </div>
        ) : (
          <OpsButton onClick={save} disabled={busy}>
            {editing ? "고치기" : "기록하기"}
          </OpsButton>
        )
      }
    >
      {removing ? (
        <>
          <OpsLabel>지우는 이유</OpsLabel>
          <input className={opsInput} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 날짜를 잘못 넣었어요" maxLength={100} />
          <p className="mt-2 text-label text-muted-foreground">지운 기록은 이유와 함께 남아요</p>
        </>
      ) : (
        <>
          {init?.hint && <p className="mb-3 rounded-xl bg-secondary/60 px-3 py-2 text-label font-bold text-muted-foreground">{init.hint}</p>}
          <OpsLabel>회원</OpsLabel>
          {lock ? (
            <div className="flex items-center gap-2 rounded-xl bg-secondary/60 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-bold text-foreground">{picked ? ptMemberName(picked) : init?.row?.name ?? draft.member_name}</p>
                {picked && <p className="truncate text-label text-muted-foreground">{memberLine(picked)}</p>}
              </div>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border">
                {members.map((m) => {
                  const on = !typing && draft.member_user_id === m.user_id;
                  return (
                    <li key={m.user_id}>
                      {labelFor === m.user_id ? (
                        <div className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <input
                              className={opsInput}
                              value={labelText}
                              onChange={(e) => setLabelText(e.target.value)}
                              placeholder={`${m.name} 님을 알아볼 이름`}
                              maxLength={20}
                              aria-label="PT 이름표"
                            />
                            <button
                              type="button"
                              disabled={actions.label.isPending || actions.mode.isPending}
                              onClick={() => void saveLabel(m)}
                              className={cn(mainBtn, "shrink-0")}
                            >
                              저장
                            </button>
                          </div>
                          {manage && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <OpsChip on={pairOn} onClick={() => setPairOn((v) => !v)}>
                                2:1 PT
                              </OpsChip>
                              {pairOn !== pairNow(m.user_id) && (
                                <input
                                  type="date"
                                  className={cn(opsInput, "h-9 w-auto")}
                                  value={pairFrom}
                                  max={today}
                                  onChange={(e) => setPairFrom(e.target.value || today)}
                                  aria-label="2:1 PT 시작일"
                                />
                              )}
                              <span className="text-label text-muted-foreground">둘이 함께 받는 수업 — 수당은 수업 한 번에 한 번</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className={cn("flex items-center", on && "bg-primary/5")}>
                          <button
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                              setTyping(false);
                              set({ member_user_id: m.user_id, member_name: m.name, ticket_name: null });
                            }}
                            className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 text-left active:bg-secondary/60"
                          >
                            <span className={cn("h-4 w-4 shrink-0 rounded-full border-2", on ? "border-primary bg-primary" : "border-border")} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-body font-bold text-foreground">{ptMemberName(m)}</span>
                              <span className="block truncate text-label text-muted-foreground">{memberLine(m)}</span>
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`${ptMemberName(m)} 이름표`}
                            onClick={() => {
                              setLabelFor(m.user_id);
                              setLabelText(m.label ?? "");
                              setPairOn(pairNow(m.user_id));
                              setPairFrom(today);
                            }}
                            className="flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground active:scale-95"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {typing ? (
                <>
                  <input
                    className={cn(opsInput, "mt-2")}
                    value={draft.member_name}
                    onChange={(e) => set({ member_user_id: null, member_name: e.target.value })}
                    placeholder={teamClass ? "단체 이름 (예: 단체피티 · 저녁 단체)" : "회원 이름"}
                    maxLength={40}
                    aria-label="회원 이름"
                  />
                  {/* 단체 PT(2026-12-03) — 팀 수업권이 브로제이에 없는 단체 수업을 수업 한 번 = 한 줄로 */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <OpsChip
                      on={teamClass}
                      onClick={() =>
                        teamClass
                          ? set({ ticket_name: null })
                          : set({
                              ticket_name: ptPerClassTicket(PT_TEAM_CLASS_SIZES[0], PT_TEAM_CLASS_SESSIONS[0]),
                              kind: "lesson",
                              member_name: draft.member_name.trim() ? draft.member_name : PT_TEAM_CLASS_NAME,
                            })
                      }
                    >
                      단체 PT
                    </OpsChip>
                    {teamClass &&
                      PT_TEAM_CLASS_SIZES.map((n) => (
                        <OpsChip key={`size-${n}`} on={teamSize === n} onClick={() => setTeam(n, teamSessions)}>
                          {n}인
                        </OpsChip>
                      ))}
                    {teamClass &&
                      PT_TEAM_CLASS_SESSIONS.map((n) => (
                        <OpsChip key={`ses-${n}`} on={teamSessions === n} onClick={() => setTeam(teamSize, n)}>
                          {n}회권
                        </OpsChip>
                      ))}
                  </div>
                  {teamClass && (
                    <p className="mt-1.5 text-label text-muted-foreground">
                      팀 수업권이 브로제이에 없는 단체 PT 예요. 「수업」으로 기록하면 수당 줄(수업 한 번 = 팀 1회 수당)이 함께 생기고, 기록을 지우면 함께 빠져요.
                    </p>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTyping(true);
                    set({ member_user_id: null, member_name: "", ticket_name: null });
                  }}
                  className="mt-2 text-label font-bold text-muted-foreground underline underline-offset-2"
                >
                  목록에 없는 회원이에요
                </button>
              )}
              <p className="mt-1.5 text-label text-muted-foreground">연필을 누르면 앱 이름 대신 알아보기 쉬운 이름표를 붙일 수 있어요</p>
            </>
          )}

          <OpsLabel>무슨 일이었나요</OpsLabel>
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <OpsChip key={k} on={draft.kind === k} onClick={() => set({ kind: k })}>
                {PT_KIND_LABEL[k]}
              </OpsChip>
            ))}
          </div>
          <p className="mt-1.5 text-label text-muted-foreground">{PT_KIND_HINT[draft.kind]}</p>

          <OpsLabel>{draft.kind === "moved" ? "원래 날짜" : "날짜"}</OpsLabel>
          <input
            type="date"
            className={opsInput}
            value={draft.session_date}
            min={data.started_on ? addDays(data.started_on, -14) : undefined}
            max={isUseKind(draft.kind) || draft.kind === "self" ? today : addDays(today, 31)}
            onChange={(e) => set({ session_date: e.target.value })}
            aria-label="날짜"
          />
          {draft.kind === "moved" && (
            <>
              <OpsLabel>옮긴 날짜</OpsLabel>
              <input type="date" className={opsInput} value={draft.moved_to ?? ""} onChange={(e) => set({ moved_to: e.target.value || null })} aria-label="옮긴 날짜" />
            </>
          )}

          {near && (
            <div className="mt-2 rounded-xl bg-amber-50 px-3 py-2.5">
              <p className="text-label font-bold text-amber-800">
                {mdw(draft.session_date)}에는 입장이 없어요 · {mdw(near.date)} {hm(near.at)}에 입장했어요
              </p>
              <button
                type="button"
                onClick={() => set({ session_date: near.date, no_entry_reason: null })}
                className={cn(mainBtn, "mt-2 w-full")}
              >
                {mdw(near.date)} 수업으로 바꾸기
              </button>
            </div>
          )}

          {needReason && (
            <>
              <OpsLabel>그날 출석 체크가 없어요 — 사유</OpsLabel>
              <div className="flex flex-wrap gap-1.5">
                {REASONS.map((r) => (
                  <OpsChip key={r} on={draft.no_entry_reason === r} onClick={() => set({ no_entry_reason: r })}>
                    {PT_REASON_LABEL[r]}
                  </OpsChip>
                ))}
              </div>
              <p className="mt-1.5 text-label text-muted-foreground">한 달에 {PT_NO_ENTRY_MONTH_LIMIT}회를 넘으면 대표님께 보여요</p>
            </>
          )}

          {draft.kind === "lesson" && (
            <>
              <OpsLabel>차감 횟수</OpsLabel>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((n) => (
                  <OpsChip key={n} on={draft.uses === n} onClick={() => set({ uses: n })}>
                    {n}회
                  </OpsChip>
                ))}
              </div>
              <p className="mt-1.5 text-label text-muted-foreground">연속 수업으로 하루에 여러 회를 차감할 때만 바꿔 주세요</p>
            </>
          )}

          <OpsLabel>메모 (선택)</OpsLabel>
          <input className={opsInput} value={draft.note} onChange={(e) => set({ note: e.target.value })} maxLength={300} placeholder="남길 말이 있으면 적어 주세요" aria-label="메모" />

          {lateNote && (
            <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-label font-bold text-amber-800">
              수업 날이 지나서 적는 기록은 지점장님 확인 뒤에 인정돼요
            </p>
          )}
          {editing && (
            <button type="button" onClick={() => setRemoving(true)} className="mt-4 text-label font-bold text-muted-foreground underline underline-offset-2">
              이 기록 지우기
            </button>
          )}
          {editing && onReport && init?.row && (
            <div>
              <PtReportLink onClick={() => onReport(init.row!)} label="기록이 이상해요 — 오류 신고" />
            </div>
          )}
        </>
      )}
    </OpsSheet>
  );
};

// ───────────────────────── 확인 필요 ─────────────────────────
const TodoCard = ({
  title,
  body,
  sub,
  two,
  children,
  footer,
  note,
}: {
  title: string;
  body: string;
  sub?: string;
  two?: boolean;
  children?: ReactNode;
  /** 카드 맨 아래(오류 신고 글 단추) */
  footer?: ReactNode;
  /** 회원 확인(2-4) — 회원 답 한 줄 */
  note?: ReactNode;
}) => (
  <li className="rounded-xl bg-amber-50 p-3">
    <p className="text-label font-bold text-amber-800">{title}</p>
    <p className="mt-0.5 text-body text-foreground">{body}</p>
    {sub && <p className="text-label text-muted-foreground">{sub}</p>}
    {note}
    {children && <div className={cn("mt-2 grid gap-2", two && "grid-cols-2")}>{children}</div>}
    {footer}
  </li>
);

const TodoList = ({
  res,
  rows,
  extras,
  manage,
  busy,
  onRecord,
  onEdit,
  onQuick,
  onGuessLesson,
  onReview,
  onReport,
  disputes = [],
  canClose = false,
  onCheckReply,
  memberName,
  askNote,
}: {
  res: PtMatchResult;
  rows: PtRow[];
  extras: PtExtra[];
  manage: boolean;
  busy: boolean;
  onRecord: (init: SheetInit) => void;
  onEdit: (r: PtRow) => void;
  onQuick: (u: PtUnrecorded, kind: PtKind) => void;
  /** 사유 없는 차감 — 출석으로 어림한 날을 수업으로 바로 기록 */
  onGuessLesson: (x: PtExtra) => void;
  onReview: (r: PtRow) => void;
  /** 코치 — 오류 신고 시트 */
  onReport?: (init: PtReportInit) => void;
  /** 회원 확인(2-4) — 사유 없는 차감 카드 밖의 열린 「아니에요」(기록과 맞은 차감 등) */
  disputes?: PtMemberCheck[];
  /** 「아니에요」에 답할 수 있는가(지점장 · 대표님) */
  canClose?: boolean;
  onCheckReply?: (c: PtMemberCheck) => void;
  memberName?: (userId: string) => string;
  /** 관리자 — 이 건을 담당 코치에게 물어보기(2026-11-19) · 물었으면 답 한 줄 */
  askNote?: (t: PtAskTarget) => ReactNode;
}) => {
  const checkNote = (c: PtMemberCheck | undefined, held = false) =>
    c ? <PtCheckNote c={c} canClose={canClose && !!onCheckReply} onReply={(x) => onCheckReply?.(x)} held={held} /> : undefined;
  // 열린 「아니에요」가 걸린 차감과 짝지은 기록(있으면 그 수업 수당은 보류)
  const rowOfEvent = (eventId: string) => res.rows.find((r) => r.deducts.some((d) => d.eventId === eventId)) ?? null;
  // 오늘 입장은 아직 묻지 않는다 · 자동 기록을 켠 지점은 이틀 안의 입장도(차감이 잡히면 저절로 적힘 — ptCounts 와 같은 기준)
  const past = res.unrecorded.filter((u) => !u.isToday && !u.waiting);
  const reviews = rows.filter((r) => r.needReview);
  return (
    <ul className="space-y-2">
      {rows
        .filter((r) => r.needReason)
        .map((r) => (
          <TodoCard key={`reason${r.s.id}`} title={`출석 체크 없음 · ${fmtDay(r.s.session_date)}`} body={`${r.name} · 수업 — 사유를 골라 주세요`}>
            <button type="button" className={mainBtn} onClick={() => onEdit(r)}>
              사유 고르기
            </button>
          </TodoCard>
        ))}
      {extras.map((x) => {
        const report = onReport ? <PtReportLink onClick={() => onReport(reportFromExtra(x))} /> : undefined;
        const ask = askNote?.({ item: "deduct", event_id: x.eventId, member_user_id: x.userId, member_name: x.name, about_date: x.workDate });
        const xNote =
          x.check || ask ? (
            <>
              {checkNote(x.check)}
              {ask}
            </>
          ) : undefined;
        // 출석으로 어림한 날이 있으면 그날을 먼저 묻는다 — 차감은 수업 다음 날 잡힐 때가 많다(2026-11-12)
        if (x.guess) {
          const g = x.guess;
          return (
            <TodoCard
              key={`extra${x.eventId}`}
              two
              title={`사유 없는 차감 · ${fmtDay(x.workDate)}`}
              body={`${x.name} · ${x.count}회 — ${mdw(g.date)} ${hm(g.at)} 입장한 날 수업이었나요?`}
              sub="차감은 수업 다음 날 잡힐 때가 많아요 · 다른 날이면 날짜를 골라 기록해 주세요"
              footer={report}
              note={xNote}
            >
              <button
                type="button"
                className={plainBtn}
                onClick={() =>
                  onRecord({
                    draft: emptyDraft(res.today, { member_user_id: x.userId, member_name: x.name, kind: "lesson", session_date: g.date }),
                    lockMember: true,
                    hint: `차감은 ${mdOf(x.workDate)}에 잡혔어요 · ${mdw(g.date)} ${hm(g.at)} 입장한 날로 넣어 두었어요 — 다르면 바꿔 주세요`,
                  })
                }
              >
                다른 날 · 기록
              </button>
              <button type="button" disabled={busy} className={mainBtn} onClick={() => onGuessLesson(x)}>
                {mdOf(g.date)} 수업이에요
              </button>
            </TodoCard>
          );
        }
        return (
          <TodoCard
            key={`extra${x.eventId}`}
            title={`사유 없는 차감 · ${fmtDay(x.workDate)}`}
            body={`${x.name} · ${x.count}회 — 어떤 수업이었는지 기록해 주세요`}
            sub="기록이 없으면 과차감일 수 있어요 · 잘못 뺀 것이면 브로제이에서 되돌려 주세요"
            footer={report}
            note={xNote}
          >
            <button
              type="button"
              className={mainBtn}
              onClick={() =>
                onRecord({
                  draft: emptyDraft(res.today, {
                    member_user_id: x.userId,
                    member_name: x.name,
                    kind: "lesson",
                    session_date: x.workDate > res.today ? res.today : x.workDate,
                  }),
                  lockMember: true,
                  hint: `차감이 잡힌 날은 ${mdOf(x.workDate)} — 실제 수업 날짜를 골라 주세요(차감은 수업 다음 날 잡힐 때가 많아요)`,
                })
              }
            >
              기록하기
            </button>
          </TodoCard>
        );
      })}
      {disputes.map((c) => {
        const row = rowOfEvent(c.event_id);
        const who = memberName ? memberName(c.member_user_id) : "회원";
        return (
          <TodoCard
            key={`dispute${c.id}`}
            title={`회원 「아니에요」 · ${fmtDay(c.work_date)} 차감`}
            body={row ? `${who} · ${mdOf(row.s.session_date)} ${PT_KIND_LABEL[row.s.kind]} 기록과 맞은 차감` : `${who} · ${c.used}회`}
            sub={canClose ? "기록 · 브로제이를 확인하고 회원님께 답해 주세요" : "회원님이 이 차감이 아니라고 했어요 — 기록이 맞는지 한 번 더 봐 주세요"}
            note={checkNote(c, !!row)}
          />
        );
      })}
      {past.map((u) => (
        <TodoCard
          key={`in${u.userId}${u.date}`}
          two
          title={`기록 없는 입장 · ${fmtDay(u.date)} ${hm(u.at)}`}
          body={res.auto ? `${u.name} — 이틀이 지나도 차감이 안 잡혔어요 · PT 수업이었나요?` : `${u.name} — PT 수업이었나요?`}
          sub={res.auto ? "수업이었으면 [수업]을 누르고 브로제이에서 차감해 주세요" : undefined}
          note={askNote?.({ item: "entry", member_user_id: u.userId, member_name: u.name, about_date: u.date })}
        >
          <button type="button" disabled={busy} className={plainBtn} onClick={() => onQuick(u, "self")}>
            개인 운동
          </button>
          <button type="button" disabled={busy} className={mainBtn} onClick={() => onQuick(u, "lesson")}>
            수업
          </button>
        </TodoCard>
      ))}
      {rows
        .filter((r) => r.state === "wait" && !r.heldByCheck)
        .map((r) => (
          <TodoCard
            key={`wait${r.s.id}`}
            title={`차감 대기 · ${fmtDay(r.s.session_date)}`}
            body={
              r.untracked
                ? `${r.name} · ${PT_KIND_LABEL[r.s.kind]} — 앱에 이어지지 않은 회원이에요`
                : `${r.name} · ${PT_KIND_LABEL[r.s.kind]} — 브로제이에서 차감해 주세요`
            }
            sub={r.untracked ? "지점장님이 브로제이를 확인하고 차감을 직접 넣어요" : "차감하면 1시간쯤 안에 여기서 사라져요"}
            footer={onReport ? <PtReportLink onClick={() => onReport(reportFromRow(r))} /> : undefined}
            note={
              r.untracked
                ? undefined
                : askNote?.({ item: "wait", session_id: r.s.id, member_user_id: r.s.member_user_id, member_name: r.name, about_date: r.s.session_date })
            }
          />
        ))}
      {rows
        .filter((r) => r.movedMissing && r.s.moved_to)
        .map((r) => (
          <TodoCard
            key={`moved${r.s.id}`}
            title={`옮긴 날 기록 없음 · ${fmtDay(r.s.moved_to!)}`}
            body={`${r.name} · ${mdOf(r.s.session_date)} 수업을 옮긴 날이에요`}
          >
            <button
              type="button"
              className={mainBtn}
              onClick={() =>
                onRecord({
                  draft: emptyDraft(res.today, { member_user_id: r.s.member_user_id, member_name: r.s.member_name, kind: "lesson", session_date: r.s.moved_to! }),
                  lockMember: true,
                })
              }
            >
              기록하기
            </button>
          </TodoCard>
        ))}
      {reviews.map((r) =>
        manage ? (
          <TodoCard
            key={`review${r.s.id}`}
            two
            title={`늦은 기록 · ${fmtDay(r.s.session_date)}`}
            body={`${r.name} · ${PT_KIND_LABEL[r.s.kind]} — ${mdOf(r.s.created_at.slice(0, 10))}에 적었어요`}
            sub="수업 당일 자정을 넘긴 기록이에요"
          >
            <button type="button" disabled={busy} className={plainBtn} onClick={() => onEdit(r)}>
              고치기 · 지우기
            </button>
            <button type="button" disabled={busy} className={mainBtn} onClick={() => onReview(r)}>
              확인
            </button>
          </TodoCard>
        ) : (
          <li key={`review${r.s.id}`} className="rounded-xl bg-secondary/60 p-3">
            <p className="text-label font-bold text-muted-foreground">늦은 기록 · {fmtDay(r.s.session_date)}</p>
            <p className="mt-0.5 text-body text-foreground">
              {r.name} · {PT_KIND_LABEL[r.s.kind]} — 지점장님 확인을 기다려요
            </p>
          </li>
        ),
      )}
    </ul>
  );
};

// ───────────────────────── 본체 ─────────────────────────
interface Props {
  branch: string;
  /** 관리자 화면(근무자 카드 'PT' 탭) — 없으면 코치 화면 */
  manage?: boolean;
  /** 이 코치의 기록 · 차감만 (코치 화면은 본인) */
  coachId: string | null;
  /** 관리자 화면에서 보는 달 (YYYY-MM-01) */
  month?: string;
  /** 예시 화면 */
  demo?: boolean;
  /** 관리자 화면 아래에 수당(OpsPtPanel)이 이어진다 — 머리글을 그린다 */
  payBelow?: boolean;
  /** 관리자 화면 — 「PT 기록 · 이틀 넘은 확인 필요」 알림으로 열렸을 때 「확인 필요」로 내려간다 (2026-11-26) */
  focusTodo?: boolean;
}

const OpsPtRecord = ({ branch, manage = false, coachId, month, demo = false, payBelow = false, focusTodo = false }: Props) => {
  const q = useOpsPtRecord(branch, { demo, demoManage: manage });
  const actions = useOpsPtRecordActions(branch, { demo, demoManage: manage });
  // 월 마감(2026-11-16 2-2) — 관리자 화면의 「기록 기준」 칸을 아래 수당 카드(잠긴 달은 승인본)와 같은 숫자로. 횟수만 쓴다
  const closeCtx = usePtCloseBook(branch, null, { enabled: manage && !!coachId, demo, manage });
  const data = q.data;
  const res = useMemo(() => (data?.on ? matchPtRecord(data) : null), [data]);
  const [sheet, setSheet] = useState<SheetInit | null>(null);
  const [more, setMore] = useState(false);
  const [offAsk, setOffAsk] = useState(false);
  // 오류 신고 (2026-11-12) — 서버에 함수가 없으면(DB 적용 전 · 옛 DB 미리보기) 단추 · 목록 모두 숨긴다
  const rq = useOpsPtReports(branch, { enabled: !!data?.on, demo, demoManage: manage });
  const ractions = useOpsPtReportActions(branch, { demo, demoManage: manage });
  const [reportInit, setReportInit] = useState<PtReportInit | null>(null);
  const [resolveInit, setResolveInit] = useState<PtResolveInit | null>(null);
  const canReport = !!rq.data?.available;
  // 회원 확인(2026-11-16 2-4) — 「아니에요」에 답하고 닫기 · 대표님 켜기
  const cactions = useOpsPtCheckActions(branch, { demo });
  const [replyFor, setReplyFor] = useState<PtMemberCheck | null>(null);
  // 코치에게 물어보기(2026-11-19) — 관리자가 묻고 코치가 「오늘 PT」 맨 위에서 답한다. 서버에 함수가 없으면 숨긴다
  const aq = useOpsPtAsks(branch, { enabled: !!data?.on, demo, demoManage: manage });
  const aactions = useOpsPtAskActions(branch, { demo, demoManage: manage });
  const [askInit, setAskInit] = useState<PtAskInit | null>(null);

  // 알림을 누르고 왔을 때(/office?tab=work&pt=today · pt=check) — 오늘 PT(확인 필요 포함)로 내려온다
  const [params] = useSearchParams();
  const rootRef = useRef<HTMLElement | null>(null);
  const wantScroll = (params.get("pt") === "today" || params.get("pt") === "check") && !manage;
  const scrolled = useRef(false);
  useEffect(() => {
    if (!wantScroll || scrolled.current || !res || !rootRef.current) return;
    scrolled.current = true;
    rootRef.current.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [wantScroll, res]);
  // 관리자(근무자 카드 'PT' 탭) — 「이틀 넘은 확인 필요」 알림으로 열렸으면 「확인 필요」로 내려간다(시트가 다 열린 뒤)
  const todoRef = useRef<HTMLDivElement | null>(null);
  const todoScrolled = useRef(false);
  useEffect(() => {
    if (!manage || !focusTodo || todoScrolled.current || !res || !todoRef.current) return;
    const el = todoRef.current;
    const t = window.setTimeout(() => {
      todoScrolled.current = true;
      el.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 320);
    return () => window.clearTimeout(t);
  }, [manage, focusTodo, res]);

  if (!data) return null;
  const today = data.today ?? kstToday();
  const busy = actions.save.isPending || actions.review.isPending;

  // 꺼져 있음 — 대표님에게만 켜는 카드(관리자 화면)
  if (!data.on || !res) {
    if (!manage || !data.can_set) return null;
    return (
      <div className="mb-4 rounded-2xl border border-border p-4">
        <p className="text-body font-black text-foreground">PT 기록이 꺼져 있어요</p>
        <p className="mb-3 mt-1 text-label text-muted-foreground">
          켜면 코치 화면에 「오늘 PT」가 생기고, PT 회원이 입장하면 코치님께 알림이 가요. 수당 계산은 지금 그대로예요.
        </p>
        <OpsButton
          tone="dark"
          disabled={actions.setting.isPending}
          onClick={() =>
            actions.setting.mutate(
              { record_on: true, notify_on: true, started_on: today },
              { onSuccess: () => toast.success("PT 기록을 켰어요"), onError: (e) => toast.error((e as Error).message) },
            )
          }
        >
          이 지점에서 켜기
        </OpsButton>
      </div>
    );
  }

  const rows = coachId ? res.rows.filter((r) => r.s.coach_staff_id === coachId) : res.rows;
  const extras = coachId ? res.extras.filter((x) => x.coachId === coachId) : res.extras;
  const counts = ptCounts(res, coachId, manage);
  // 회원 확인(2-4) — 사유 없는 차감 카드에 안 걸린 열린 「아니에요」는 따로 한 장씩(코치에게도 보인다 · 숫자는 관리자만)
  const disputes = (res.disputes ?? []).filter((c) => (!coachId || c.coach_staff_id === coachId) && !extras.some((x) => x.eventId === c.event_id));
  const canClose = !!data.check?.can_close;
  const memberName = (userId: string) => {
    const m = (data.members ?? []).find((x) => x.user_id === userId);
    return m ? ptMemberName(m) : "회원";
  };
  const showTodo = counts.total > 0 || rows.some((r) => r.needReview) || disputes.length > 0 || extras.some((x) => !!x.check);

  const editRow = (r: PtRow) =>
    setSheet({
      row: r,
      draft: {
        id: r.s.id,
        member_user_id: r.s.member_user_id,
        member_name: r.s.member_name,
        kind: r.s.kind,
        session_date: r.s.session_date,
        uses: r.s.uses || 1,
        moved_to: r.s.moved_to,
        no_entry_reason: r.s.no_entry_reason,
        note: r.s.note ?? "",
      },
      hint: isAutoRow(r) ? AUTO_HINT : undefined,
    });
  const quick = (userId: string, name: string, kind: PtKind, date: string) =>
    actions.save.mutate(
      ptDraftPayload(branch, emptyDraft(today, { member_user_id: userId, member_name: name, kind, session_date: date, coach_staff_id: manage ? coachId : undefined })),
      {
        onSuccess: () => toast.success(kind === "lesson" ? "수업을 기록했어요 — 브로제이 차감도 해 주세요" : "개인 운동으로 닫았어요"),
        onError: (e) => toast.error((e as Error).message),
      },
    );
  const review = (r: PtRow) =>
    actions.review.mutate(r.s.id, { onSuccess: () => toast.success("확인했어요"), onError: (e) => toast.error((e as Error).message) });
  // 사유 없는 차감 → 출석으로 어림한 날을 수업으로(차감은 이미 잡혀 있으니 그 차감과 바로 맞는다)
  const guessLesson = (x: PtExtra) => {
    if (!x.guess || !x.userId) return;
    actions.save.mutate(
      ptDraftPayload(branch, emptyDraft(today, { member_user_id: x.userId, member_name: x.name, kind: "lesson", session_date: x.guess.date, coach_staff_id: manage ? coachId : undefined })),
      {
        onSuccess: () => toast.success(manage ? `${mdOf(x.guess!.date)} 수업으로 기록했어요` : `${mdOf(x.guess!.date)} 수업으로 기록했어요 — 지난 날 기록이라 지점장님이 확인해요`),
        onError: (e) => toast.error((e as Error).message),
      },
    );
  };

  // ── 오류 신고 — 코치는 보내고, 관리자는 고치거나 처리한다
  const reports: PtReport[] = canReport
    ? (rq.data?.reports ?? []).filter((r) => !manage || !coachId || r.coach_staff_id === coachId || !r.coach_staff_id)
    : [];
  const openReport = canReport && !manage ? (init: PtReportInit) => setReportInit(init) : undefined;
  const resolveAfterFix = (r: PtReport, fix: PtReportFix) =>
    ractions.resolve.mutate(
      { id: r.id, status: "fixed", reply: ptReportFixReply(fix) },
      { onSuccess: () => toast.success("고치고 코치님께 알렸어요"), onError: (e) => toast.error((e as Error).message) },
    );
  const fixReport = (r: PtReport, fix: PtReportFix) => {
    const from = `오류 신고 · ${r.reporter_name ?? "코치"} — ${PT_REPORT_KIND_LABEL[r.kind]}${r.note ? ` · ${r.note}` : ""}`;
    if (fix.type === "edit") {
      setSheet({
        row: fix.row,
        draft: {
          id: fix.row.s.id,
          member_user_id: fix.row.s.member_user_id,
          member_name: fix.row.s.member_name,
          kind: fix.row.s.kind,
          session_date: fix.date,
          uses: fix.row.s.uses || 1,
          moved_to: fix.row.s.moved_to,
          no_entry_reason: null,
          note: fix.row.s.note ?? "",
        },
        hint: `${from} · 날짜를 ${mdOf(fix.date)}로 바꿔 두었어요`,
        onSaved: () => resolveAfterFix(r, fix),
      });
    } else if (fix.type === "new") {
      setSheet({
        draft: emptyDraft(today, { member_user_id: fix.member_user_id, member_name: fix.member_name, kind: "lesson", session_date: fix.date }),
        lockMember: !!fix.member_user_id,
        hint: `${from} · ${mdOf(fix.date)} 수업 기록을 넣어요`,
        onSaved: () => resolveAfterFix(r, fix),
      });
    } else if (fix.type === "void") {
      setSheet({
        row: fix.row,
        draft: {
          id: fix.row.s.id,
          member_user_id: fix.row.s.member_user_id,
          member_name: fix.row.s.member_name,
          kind: fix.row.s.kind,
          session_date: fix.row.s.session_date,
          uses: fix.row.s.uses || 1,
          moved_to: fix.row.s.moved_to,
          no_entry_reason: fix.row.s.no_entry_reason,
          note: fix.row.s.note ?? "",
        },
        startRemoving: true,
        removeReason: `오류 신고 — ${PT_REPORT_KIND_LABEL[r.kind]}${r.note ? ` · ${r.note}` : ""}`.slice(0, 100),
        onSaved: () => resolveAfterFix(r, fix),
      });
    }
  };
  // ── 코치에게 물어보기 — 관리자 화면(그 코치의 근무자 카드)에서만 단추가 보인다
  const asks = aq.data?.available ? aq.data.asks : [];
  const askNote =
    manage && coachId && aq.data?.available
      ? (t: PtAskTarget) => (
          <PtAskNote ask={ptAskFor(asks, t, coachId)} onAsk={() => setAskInit({ target: t, coachId })} />
        )
      : undefined;
  const reportSheets = (
    <>
      {manage && aq.data?.available && <PtAskSheet init={askInit} onClose={() => setAskInit(null)} branch={branch} actions={aactions} />}
      {canReport && (
        <>
          <PtReportSheet init={reportInit} onClose={() => setReportInit(null)} branch={branch} data={data} actions={ractions} />
          <PtReportResolveSheet init={resolveInit} onClose={() => setResolveInit(null)} actions={ractions} />
        </>
      )}
      {canClose && (
        <PtCheckReplySheet
          check={replyFor}
          memberName={replyFor ? memberName(replyFor.member_user_id) : ""}
          onClose={() => setReplyFor(null)}
          actions={cactions}
        />
      )}
    </>
  );

  const todo = showTodo && (
    <>
      <OpsLabel>확인 필요{counts.total > 0 ? ` ${counts.total}` : ""}</OpsLabel>
      <TodoList
        res={res}
        rows={rows}
        extras={extras}
        manage={manage}
        busy={busy}
        onRecord={setSheet}
        onEdit={editRow}
        onQuick={(u, kind) => quick(u.userId, u.name, kind, u.date)}
        onGuessLesson={guessLesson}
        onReview={review}
        onReport={openReport}
        disputes={disputes}
        canClose={canClose}
        onCheckReply={setReplyFor}
        memberName={memberName}
        askNote={askNote}
      />
    </>
  );
  const sheetEl = (
    <RecordSheet
      init={sheet}
      onClose={() => setSheet(null)}
      branch={branch}
      data={data}
      manage={manage}
      coachId={coachId}
      actions={actions}
      onReport={
        openReport
          ? (row) => {
              setSheet(null);
              openReport(reportFromRow(row));
            }
          : undefined
      }
    />
  );
  const sampleNote = data.sample && (
    <p className="mb-3 rounded-xl bg-secondary/60 px-3 py-2 text-label font-bold text-muted-foreground">예시 화면이에요 — 지어낸 회원이고, 눌러도 저장되지 않아요</p>
  );
  const auto = !!data.auto;

  // 자동 기록 켜기 · 끄기 — 대표님만(근무 1단계). 켜면 서버가 바로 한 번 돌아 지난 차감을 맞춰 본다
  const toggleAuto = () => {
    const next = !auto;
    actions.auto.mutate(next, {
      onSuccess: (r) =>
        toast.success(
          next
            ? r.made > 0
              ? `자동 기록을 켰어요 — 지난 차감 ${r.made}건을 수업으로 적었어요`
              : "자동 기록을 켰어요 — 이제 브로제이 차감만 하면 돼요"
            : "자동 기록을 껐어요 — 넣어 둔 기록은 남아 있어요",
        ),
      onError: (e) => toast.error((e as Error).message),
    });
  };
  const autoCard = data.can_set && (
    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-border p-4">
      <div className="min-w-0 flex-1">
        <p className="text-body font-black text-foreground">자동 기록 {auto ? "켜짐" : "꺼짐"}</p>
        <p className="mt-0.5 text-label text-muted-foreground">
          {auto ? "브로제이 차감 + 그날 입장이면 앱이 수업 기록을 넣어요" : "켜면 코치님은 브로제이 차감만 — 앱이 그날 입장과 맞춰 수업 기록을 넣어요"}
        </p>
      </div>
      <button type="button" disabled={actions.auto.isPending} onClick={toggleAuto} className={cn(auto ? plainBtn : mainBtn, "shrink-0")}>
        {auto ? "끄기" : "켜기"}
      </button>
    </div>
  );

  // ── 관리자 화면 (근무자 카드 'PT' 탭)
  if (manage) {
    const ym = (month ?? monthOf(today)).slice(0, 7);
    const cmp = ptMonthCompare(res, data.events ?? [], ym, coachId);
    // 「기록 + 차감」 지급 대상(2026-11-16 2단계) — 아래 수당 카드(OpsPtPay)와 같은 셈 · 여기는 횟수만
    const payM = ptPayMonth(res, data.events ?? [], null, `${ym}-01`, coachId);
    const recordBasis = demo || payM.basis === "record";
    // PT 기록을 켠 달 — 이 화면의 차감은 켠 날부터만(그 달 전체는 아래 수당 카드의 「차감 기준으로 셈하면」)
    const startMonth = !demo && res.startedOn.slice(0, 7) === ym && res.startedOn.slice(8, 10) !== "01";
    // PT 기록을 켜기 전 달 · 넉 달이 지난 달 — 받은 자료에 그 달 기록 · 차감이 없거나 일부만 있다(0회로 보이지 않게)
    const beforeStart = ym < res.startedOn.slice(0, 7);
    const covered = !beforeStart && ptPayMonthCovered(`${ym}-01`, data);
    const uncoveredNote = beforeStart ? "PT 기록을 켜기 전" : "넉 달이 지난 달";
    // 월 마감(2-2) — 아래 수당 카드와 같은 숫자: 잠긴 달은 승인본(넉 달이 지나도 남는다), 열린 달은 이미 지급한 수업을 빼고 보정을 더한 지금 줄
    const closeSt = recordBasis && coachId && closeCtx ? closeCtx.book.statement(coachId, `${ym}-01`) : null;
    const recUses = closeSt ? closeSt.uses : payM.paidUses;
    const recHold = closeSt ? closeSt.hold : payM.hold.total;
    const monthRows = rows.filter((r) => r.s.session_date.startsWith(ym));
    const shown = more ? monthRows : monthRows.slice(0, 8);
    return (
      <div className="mb-5">
        {sampleNote}
        <PtReportList
          reports={reports}
          manage
          res={res}
          busy={ractions.resolve.isPending || actions.save.isPending}
          onFix={fixReport}
          onResolve={setResolveInit}
        />
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl border border-border p-4">
            <p className="text-label text-muted-foreground">{Number(ym.slice(5, 7))}월 차감 기준</p>
            <p className="mt-0.5 text-title font-black tabular-nums text-foreground">{covered ? `${cmp.byDeduct}회` : "—"}</p>
            <p className="text-label text-muted-foreground">
              {!covered ? uncoveredNote : startMonth ? `${mdOf(res.startedOn)}부터 잡힌 차감` : recordBasis ? "참고" : "지금 수당 기준"}
            </p>
          </div>
          <div className="rounded-2xl border border-border p-4">
            <p className="text-label text-muted-foreground">기록 기준</p>
            <p className="mt-0.5 text-title font-black tabular-nums text-foreground">{covered || closeSt ? `${recUses}회` : "—"}</p>
            <p className="text-label text-muted-foreground">
              {closeSt?.locked ? "마감 · 승인됨" : !covered ? uncoveredNote : recordBasis ? "이 달 수당 기준" : "기록 + 차감이 맞은 수업"}
              {(covered || closeSt) && recHold > 0 ? ` · 보류 ${recHold}` : ""}
            </p>
          </div>
        </div>
        {cmp.noEntry > 0 && (
          <p className={cn("mt-2 rounded-xl px-3 py-2 text-label font-bold", cmp.noEntryOver ? "bg-amber-50 text-amber-800" : "bg-secondary/60 text-muted-foreground")}>
            출석 체크 없는 수업 {cmp.noEntry}회{cmp.noEntryOver ? ` — 한 달 ${PT_NO_ENTRY_MONTH_LIMIT}회를 넘었어요` : ""}
          </p>
        )}
        <div ref={todoRef} className="scroll-mt-3">
          {todo}
        </div>
        <div className="mb-1.5 mt-4 flex items-center justify-between">
          <p className="text-label font-bold text-muted-foreground">수업 기록 ({Number(ym.slice(5, 7))}월 · {monthRows.length}건)</p>
          <button
            type="button"
            onClick={() => setSheet({ draft: emptyDraft(today) })}
            className="flex h-9 items-center gap-1 rounded-full bg-foreground px-3 text-label font-black text-background active:scale-95"
          >
            <Plus className="h-4 w-4" /> 기록
          </button>
        </div>
        {monthRows.length === 0 ? (
          <p className="rounded-xl bg-secondary/60 px-3 py-4 text-center text-label text-muted-foreground">이 달 수업 기록이 아직 없어요</p>
        ) : (
          <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border">
            {shown.map((r) => (
              <RecordRow key={r.s.id} r={r} onClick={() => editRow(r)} />
            ))}
          </ul>
        )}
        {monthRows.length > 8 && (
          <button type="button" onClick={() => setMore((v) => !v)} className="mt-2 w-full text-center text-label font-bold text-muted-foreground">
            {more ? "접기" : `${monthRows.length - 8}건 더 보기`}
          </button>
        )}
        {autoCard}
        {data.check?.can_set && <PtCheckToggle on={!!data.check.on} actions={cactions} />}
        {data.can_set && !demo && (
          <div className="mt-3 text-right">
            {offAsk ? (
              <button
                type="button"
                disabled={actions.setting.isPending}
                onClick={() =>
                  actions.setting.mutate(
                    { record_on: false, notify_on: false },
                    {
                      onSuccess: () => {
                        toast.success("PT 기록을 껐어요 — 적어 둔 기록은 남아 있어요");
                        setOffAsk(false);
                      },
                      onError: (e) => toast.error((e as Error).message),
                    },
                  )
                }
                className="text-label font-bold text-destructive underline underline-offset-2"
              >
                정말 끌게요 (기록은 남아요)
              </button>
            ) : (
              <button type="button" onClick={() => setOffAsk(true)} className="text-label font-bold text-muted-foreground underline underline-offset-2">
                이 지점 PT 기록 끄기
              </button>
            )}
          </div>
        )}
        {payBelow && <p className="mb-2 mt-5 border-t border-border pt-4 text-label font-bold text-muted-foreground">수당</p>}
        {sheetEl}
        {reportSheets}
      </div>
    );
  }

  // ── 코치 화면 「오늘 PT」
  const items = ptTodayList(data, res);
  const recent = rows.filter((r) => r.s.session_date !== today);
  const shownRecent = more ? recent : recent.slice(0, 5);
  return (
    <section ref={rootRef} className="scroll-mt-4 rounded-2xl border border-border bg-card p-5">
      {sampleNote}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-heading font-black text-foreground">오늘 PT</h2>
        <button
          type="button"
          onClick={() => setSheet({ draft: emptyDraft(today) })}
          className="flex h-9 items-center gap-1 rounded-full bg-foreground px-3 text-label font-black text-background active:scale-95"
        >
          <Plus className="h-4 w-4" /> 안 온 회원 기록
        </button>
      </div>
      {aq.data?.available && (
        <div className="mt-3">
          <PtAskInbox asks={ptOpenAsks(asks, coachId)} actions={aactions} focusId={params.get("ask")} />
        </div>
      )}
      {items.length === 0 ? (
        <p className="mt-3 rounded-xl bg-secondary/60 px-3 py-4 text-center text-label text-muted-foreground">
          오늘 들어온 PT 회원이 아직 없어요 — 회원이 입장하면 여기에 떠요
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-border/70 overflow-hidden rounded-2xl border border-border">
          {items.map((i) => {
            const st = i.row ? ptRowStatus(i.row) : null;
            const info = (
              <div className="min-w-0 flex-1">
                <p className="truncate text-body font-bold text-foreground">{i.name}</p>
                <p className="truncate text-label text-muted-foreground">
                  {i.at ? `입장 ${hm(i.at)}` : "입장 없음"}
                  {i.member?.remaining != null ? ` · 남음 ${i.member.remaining}회` : ""}
                </p>
              </div>
            );
            if (i.row) {
              return (
                <li key={i.key}>
                  <button type="button" onClick={() => editRow(i.row!)} className="flex w-full items-center gap-2 px-4 py-3 text-left active:bg-secondary/60">
                    {info}
                    <span className="shrink-0 text-right">
                      <span className={cn("inline-block rounded-full px-2 py-0.5 text-micro font-bold", KIND_CLS[i.row.s.kind])}>{PT_KIND_LABEL[i.row.s.kind]}</span>
                      {st?.text && <span className={cn("block text-label font-bold", TONE[st.tone])}>{st.text}</span>}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              );
            }
            return (
              <li key={i.key} className="px-4 py-3">
                {info}
                {i.userId &&
                  (auto ? (
                    // 자동 기록 — 수업이면 브로제이 차감만(앱이 적는다) · 수업이 아니면 [개인 운동]으로 닫아 두면 다시 안 묻는다
                    <div className="mt-2 flex items-center gap-2">
                      <p className="min-w-0 flex-1 text-label text-muted-foreground">수업이면 브로제이 차감만 — 차감이 잡히면 앱이 적어요</p>
                      <button
                        type="button"
                        disabled={busy}
                        className={cn(plainBtn, "shrink-0")}
                        onClick={() => quick(i.userId!, i.member?.name ?? i.name, "self", today)}
                      >
                        개인 운동
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button type="button" disabled={busy} className={plainBtn} onClick={() => quick(i.userId!, i.member?.name ?? i.name, "self", today)}>
                        개인 운동
                      </button>
                      <button type="button" disabled={busy} className={mainBtn} onClick={() => quick(i.userId!, i.member?.name ?? i.name, "lesson", today)}>
                        수업 완료
                      </button>
                    </div>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
      {todo}
      {recent.length > 0 && (
        <>
          <OpsLabel>최근 기록</OpsLabel>
          <ul className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border">
            {shownRecent.map((r) => (
              <RecordRow key={r.s.id} r={r} onClick={() => editRow(r)} />
            ))}
          </ul>
          {recent.length > 5 && (
            <button type="button" onClick={() => setMore((v) => !v)} className="mt-2 w-full text-center text-label font-bold text-muted-foreground">
              {more ? "접기" : `${recent.length - 5}건 더 보기`}
            </button>
          )}
        </>
      )}
      {canReport && (
        <>
          <PtReportList reports={reports} manage={false} res={res} />
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5">
            <p className="min-w-0 text-label text-muted-foreground">기록 · 차감 · 날짜가 이상하면</p>
            <button
              type="button"
              onClick={() => setReportInit({ draft: emptyPtReportDraft() })}
              className={cn(plainBtn, "flex shrink-0 items-center gap-1")}
            >
              <Flag className="h-4 w-4" /> 오류 신고
            </button>
          </div>
        </>
      )}
      <p className="mt-3 text-label text-muted-foreground">
        {auto
          ? "수업은 브로제이에서 차감만 — 앱이 1시간쯤 안에 그날 입장과 맞춰 적어요 · 노쇼 · 당일취소 · 일정 변경은 직접 적어 주세요"
          : "수업권 차감은 지금처럼 브로제이에서 해 주세요 — 앱은 차감을 1시간쯤 안에 읽어 기록과 맞춰 봐요"}
      </p>
      {sheetEl}
      {reportSheets}
    </section>
  );
};

/** 예시 화면 — 근무 탭이 아직 없는 곳(옛 DB 를 보는 미리보기)에서 `/office?tab=work&demo=1` 로 본다 */
export const OpsPtRecordDemo = () => {
  const [view, setView] = useState<"coach" | "manage">("coach");
  return (
    <div className="space-y-4">
      <div className="flex gap-1.5">
        <OpsChip on={view === "coach"} onClick={() => setView("coach")}>
          코치 화면
        </OpsChip>
        <OpsChip on={view === "manage"} onClick={() => setView("manage")}>
          관리자 화면
        </OpsChip>
      </div>
      {view === "coach" ? (
        <>
          <OpsPtRecord branch="예시 지점" coachId={PT_SAMPLE_COACH} demo />
          {/* 「기록 + 차감」 수당 예시(2026-11-16 2단계) — 지어낸 수당표 · 이 달부터 지급 기준인 모습 */}
          <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="mb-3 text-heading font-black text-foreground">PT</h2>
            <OpsPtPay branch="예시 지점" coachId={PT_SAMPLE_COACH} month={monthOf(kstToday())} rates={PT_SAMPLE_RATES} demo asOfficial />
          </section>
        </>
      ) : (
        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="mb-3 text-heading font-black text-foreground">예시 코치 · PT</h2>
          <OpsPtRecord branch="예시 지점" manage payBelow coachId={PT_SAMPLE_COACH} demo />
          <OpsPtPay branch="예시 지점" coachId={PT_SAMPLE_COACH} month={monthOf(kstToday())} rates={PT_SAMPLE_RATES} manage coachName="예시 코치" demo asOfficial />
        </section>
      )}
    </div>
  );
};

export default OpsPtRecord;

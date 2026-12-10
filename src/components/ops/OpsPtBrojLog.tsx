/**
 * 153운영본부 · PT — 브로제이 로그 (2026-12-11 대표님 「그래그렇게하자」 · 「응 추천대로」 — 1주는 보기만 · 코치는 자기 PT 회원만)
 *   PtBrojLogSheet — 근무자 카드 'PT' 탭 회원 줄을 누르면: 날짜마다 「16:03 입장 · 17:04 차감 10 > 9」 · 한번 볼 날 표시
 *   PtBrojLogMini — 「확인할 것」 · 차감 기록의 빼기 칸: 그 차감 무렵(앞 3일 ~ 뒤 1일) 로그
 *   보기만 — 앱의 차감 기록은 그대로. 묶기 · 표시 규칙은 src/lib/opsPtBrojLog.ts · 읽기는 src/services/opsPtBrojLogService.ts
 */
import { useMemo } from "react";

import { cn } from "@/lib/utils";
import {
  groupPtLogs,
  ptLogFetchedText,
  ptLogKind,
  ptLogLine,
  ptLogsAround,
  ptLogTime,
  PT_LOG_FLAG_TEXT,
  type PtBrojLogRow,
  type PtLogDay,
} from "@/lib/opsPtBrojLog";
import { useOpsPtBrojLogs } from "@/services/opsPtBrojLogService";
import { OpsSheet, fmtDay } from "./OpsParts";

const KIND_CLS = {
  entry: "text-foreground",
  deduct: "font-bold text-foreground",
  restore: "font-bold text-amber-800",
  other: "text-muted-foreground",
} as const;

/** "2026-11-10 19:47:40" → "11/10" */
const shortDay = (at: string) => `${Number(at.slice(5, 7))}/${Number(at.slice(8, 10))}`;

const LogLine = ({ r, withDay }: { r: PtBrojLogRow; withDay?: boolean }) => (
  <li className="flex items-baseline gap-2 text-label">
    <span className={cn("shrink-0 tabular-nums text-muted-foreground", withDay ? "w-[5.5rem]" : "w-11")}>
      {withDay ? `${shortDay(r.at)} ${ptLogTime(r.at)}` : ptLogTime(r.at)}
    </span>
    <span className={cn("min-w-0 flex-1", KIND_CLS[ptLogKind(r)])}>{ptLogLine(r)}</span>
  </li>
);

const DayCard = ({ d }: { d: PtLogDay }) => (
  <li className={cn("rounded-xl px-3 py-2.5", d.flags.length ? "bg-amber-50" : "bg-secondary/60")}>
    <div className="flex flex-wrap items-center gap-1.5">
      <p className="text-label font-bold text-foreground">{fmtDay(d.date)}</p>
      {d.flags.map((f) => (
        <span key={f} className="rounded-full bg-amber-100 px-2 py-0.5 text-micro font-bold text-amber-800">
          {PT_LOG_FLAG_TEXT[f]}
        </span>
      ))}
    </div>
    <ul className="mt-1 space-y-0.5">
      {d.rows.map((r, i) => (
        <LogLine key={`${r.at}-${i}`} r={r} />
      ))}
    </ul>
  </li>
);

const Empty = ({ children }: { children: string }) => (
  <p className="rounded-xl bg-secondary/60 px-3 py-4 text-center text-label text-muted-foreground">{children}</p>
);

export const PtBrojLogSheet = ({
  open,
  onClose,
  branch,
  member,
  name,
  demo = false,
}: {
  open: boolean;
  onClose: () => void;
  branch: string;
  member: string | null;
  name: string;
  /** 예시 화면 — 서버를 부르지 않는다 */
  demo?: boolean;
}) => {
  const q = useOpsPtBrojLogs(branch, member, { enabled: open, demo });
  const days = useMemo(() => groupPtLogs(q.data?.rows ?? []), [q.data]);
  const flagged = days.filter((d) => d.flags.length > 0).length;
  const fetched = ptLogFetchedText(q.data?.fetched_at ?? q.data?.branch_fetched_at ?? null);

  return (
    <OpsSheet
      open={open}
      onClose={onClose}
      stacked
      title={`${name} · 브로제이 로그`}
      sub={fetched ? `최근 60일 · 브로제이에서 ${fetched}에 읽음` : "최근 60일"}
    >
      {q.isLoading ? (
        <Empty>브로제이 로그를 불러오는 중…</Empty>
      ) : q.isError ? (
        <Empty>{(q.error as Error).message}</Empty>
      ) : q.data?.off ? (
        <Empty>브로제이 로그를 아직 받을 수 없어요(서버 준비 전)</Empty>
      ) : days.length === 0 ? (
        <Empty>
          {q.data?.branch_fetched_at
            ? "최근 60일 브로제이 로그가 없어요"
            : "아직 브로제이 로그를 읽지 않았어요 — 다음 회차(07:12 · 23:12)에 들어와요"}
        </Empty>
      ) : (
        <>
          {flagged > 0 && (
            <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-label font-bold text-amber-800">
              한번 볼 날 {flagged}일 — 노쇼처럼 입장 없이 차감하는 날도 있어요
            </p>
          )}
          <ul className="space-y-2">
            {days.map((d) => (
              <DayCard key={d.date} d={d} />
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-label text-muted-foreground">
        브로제이 CRM › 고객관리 › 회원 › 로그기록을 하루 두 번(07:12 · 23:12) 읽어 와요. 차감 줄의 작업자는 공용 로그인이라 모두
        「이용희」예요. 보기만 하는 화면이라 앱의 차감 기록은 그대로예요.
      </p>
    </OpsSheet>
  );
};

/** 빼기 칸 — 그 차감 무렵(앞 3일 ~ 뒤 1일) 브로제이 로그. 서버 준비 전 · 못 받으면 아무것도 안 그린다 */
export const PtBrojLogMini = ({
  branch,
  member,
  day,
  demo = false,
}: {
  branch: string;
  member: string;
  /** 차감 기록의 날짜 "2026-11-10" */
  day: string;
  demo?: boolean;
}) => {
  const q = useOpsPtBrojLogs(branch, member, { demo, days: 120 });
  if (q.isLoading) return <p className="mt-2 text-label text-muted-foreground">브로제이 로그를 불러오는 중…</p>;
  if (q.isError || !q.data || q.data.off) return null;
  const rows = ptLogsAround(q.data.rows, day);
  return (
    <div className="mt-2 rounded-lg bg-secondary/60 px-2.5 py-2">
      <p className="text-micro font-bold text-muted-foreground">브로제이 로그 · {fmtDay(day)} 무렵</p>
      {rows.length === 0 ? (
        <p className="mt-0.5 text-label text-muted-foreground">
          {q.data.branch_fetched_at ? "그 무렵 브로제이 로그가 없어요" : "아직 브로제이 로그를 읽지 않았어요"}
        </p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {rows.map((r, i) => (
            <LogLine key={`${r.at}-${i}`} r={r} withDay />
          ))}
        </ul>
      )}
    </div>
  );
};

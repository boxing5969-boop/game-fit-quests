// ═══════════════════════════════════════════════════════
// DailyReportCard — 회원관리(/manager) 맨 위 「오늘」 카드 (읽기 전용)
// 2026-09-28 — "브로제이 대조": 브로제이 화면과 같은 기준(회원 입장 건수·회원 인원·코치 인원)과
//   앱 반영 인원, 그 차이(코치 회원권 입장·앱 미연결·문 거절). 숫자는 출입 동기화가 1분마다 남긴다.
// 2026-12-03 대표님 「회원관리탭 너무 복잡해 … 심플하게」 — 숫자 4칸(출석 · 신규 · 대기 · 회원) 하나로.
//   아래 '전체 회원 · 승인대기' 숫자 칸과 합쳤고, 설명 문장 · 최근 7일 줄 · '운영 보드 · 라이브보드' 단추는 뺐다
//   (운영은 바로 아래 탭 · 라이브보드는 「바로가기」). 오늘 제출 · 이번 주 승격 · 브로제이 대조는 한 줄 칩으로.
// 153 브랜드: 흰 카드 + 민트(primary) 포인트 + 골드(reward) 강조
// ═══════════════════════════════════════════════════════
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useDailyOpsReport, type BrojCounts } from "@/hooks/useDailyOpsReport";

interface DailyReportCardProps {
  branchName: string;
  isSuperAdmin: boolean;
  enabled: boolean;
  day: string;
  retryStats?: () => void;
  /** BranchManagerHome 가 이미 들고 있는 stats 재사용 (추가 쿼리 회피) */
  pendingCount?: number;
  todaySubmissions?: number;
  totalMembers?: number;
  weeklyLevelups?: number;
  /** 칸을 누르면 그 명단으로 (2026-10-15 대표님) — 출석 → 운영 보드 · 신규 · 대기 → 승인 탭 · 회원 → 회원 목록 · 제출 칩 */
  onOpenAttendance?: () => void;
  onOpenNewToday?: () => void;
  onOpenApprovals?: () => void;
  onOpenMembers?: () => void;
  onOpenSubmissionsToday?: () => void;
}

const todayLabel = (day: string) =>
  new Date(day).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short" });

/** "22:40" (KST) */
const kstTime = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  return `${String(k.getUTCHours()).padStart(2, "0")}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
};

const shortBranch = (name: string): string => name.replace(/^153복싱짐\s*/, "") || name;

/** 브로제이 회원 인원과 앱 반영 인원의 차이를 말로 — 차이가 없으면 "전원 반영" */
const brojGapLine = (c: BrojCounts): string => {
  const parts: string[] = [];
  if (c.staffMemberPeople > 0) parts.push(`코치 ${c.staffMemberPeople}명은 회원권으로 입장(앱은 코치로 셈)`);
  if (c.unlinkedPeople > 0) parts.push(`앱 계정 없음 ${c.unlinkedPeople}명`);
  if (c.rejectedEntries > 0) parts.push(`문 거절 ${c.rejectedEntries}건(출석 제외)`);
  const head = `앱 반영 ${c.appMemberPeople}명`;
  if (parts.length === 0) return `${head} · 전원 반영`;
  return `${head} · ${parts.join(" · ")}`;
};

const DailyReportCard = ({
  day,
  retryStats,
  branchName,
  isSuperAdmin,
  enabled,
  pendingCount,
  todaySubmissions,
  totalMembers,
  weeklyLevelups,
  onOpenAttendance,
  onOpenNewToday,
  onOpenApprovals,
  onOpenMembers,
  onOpenSubmissionsToday,
}: DailyReportCardProps) => {
  const { data, isLoading, isFetching, isError, refetch } = useDailyOpsReport({ day, branchName, isSuperAdmin, enabled });
  const [brojOpen, setBrojOpen] = useState(false);

  const unique = data?.uniqueVisitors;
  const newSignups = data?.newSignups;
  const pending = pendingCount ?? 0;
  const submissions = todaySubmissions ?? 0;
  const levelups = weeklyLevelups ?? 0;
  const broj = data?.broj ?? null;
  const brojOk = !!broj && broj.total.unlinkedPeople === 0;
  const dash = (n: number | null | undefined) => (isLoading || n == null ? "–" : n.toLocaleString("ko-KR"));
  const showChips = !isLoading && (submissions > 0 || levelups > 0 || !!broj);

  return (
    <section aria-label="오늘" className="mb-4 rounded-2xl border border-border bg-card p-4 shadow-elev-1">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-body font-black text-foreground">오늘 · {todayLabel(day)}</h2>
        <span className="truncate text-label text-muted-foreground">{isSuperAdmin ? "전체 지점" : shortBranch(branchName)}</span>
      </div>

      <div className="grid grid-cols-4 gap-2">
        <NumberTile label="출석" value={dash(unique)} onClick={onOpenAttendance} />
        <NumberTile label="신규" value={dash(newSignups)} gold={!isLoading && (newSignups ?? 0) > 0} onClick={onOpenNewToday} />
        <NumberTile label="대기" value={dash(pendingCount === undefined ? undefined : pending)} alert={!isLoading && pending > 0} onClick={onOpenApprovals} />
        <NumberTile label="회원" value={totalMembers === undefined ? "–" : totalMembers.toLocaleString("ko-KR")} onClick={onOpenMembers} />
      </div>

      {(isError || data?.incomplete || retryStats) && (
        <div role="status" className="mt-2 flex items-center justify-between gap-2 text-label text-muted-foreground">
          <span>일부 수치를 확인하지 못했어요.</span>
          <button
            type="button"
            className="shrink-0 py-2 font-bold text-primary"
            disabled={isFetching}
            onClick={() => {
              if (isError || data?.incomplete) void refetch();
              retryStats?.();
            }}
          >
            {isFetching ? "확인 중" : "다시 확인"}
          </button>
        </div>
      )}

      {showChips && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {submissions > 0 && (
            <button
              type="button"
              onClick={onOpenSubmissionsToday}
              disabled={!onOpenSubmissionsToday}
              className="rounded-full bg-secondary px-3 py-1.5 text-label font-bold text-secondary-foreground active:scale-95"
            >
              제출 {submissions}
            </button>
          )}
          {levelups > 0 && (
            <span className="rounded-full bg-secondary px-3 py-1.5 text-label font-bold text-secondary-foreground">이번 주 승격 {levelups}</span>
          )}
          {broj && (
            <button
              type="button"
              onClick={() => setBrojOpen((v) => !v)}
              aria-expanded={brojOpen}
              className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-label font-bold active:scale-95 ${
                brojOk ? "bg-primary/10 text-primary" : "bg-status-pending/10 text-status-pending"
              }`}
            >
              브로제이 {broj.total.memberPeople}명
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${brojOpen ? "rotate-180" : ""}`} />
            </button>
          )}
        </div>
      )}

      {/* 브로제이 대조 — 브로제이 화면과 같은 기준 + 앱 반영 인원과 차이 (칩을 누르면 펼침) */}
      {brojOpen && broj && (
        <div className="mt-2 rounded-xl bg-secondary/40 p-3">
          <p className="text-label font-bold text-foreground">
            입장 {broj.total.memberEntries}건 · 회원 {broj.total.memberPeople}명 · 코치 {broj.total.staffPeople}명
            {broj.total.updatedAt && <span className="font-medium text-muted-foreground"> · {kstTime(broj.total.updatedAt)} 기준</span>}
          </p>
          <p className={`mt-0.5 text-label leading-relaxed ${brojOk ? "text-primary" : "text-status-pending"}`}>{brojGapLine(broj.total)}</p>
          {broj.branches.length > 1 && (
            <ul className="mt-2 space-y-0.5 border-t border-border/60 pt-2">
              {broj.branches.map((b) => (
                <li key={b.branchName} className="flex items-center justify-between gap-2 text-label">
                  <span className="truncate text-muted-foreground">{shortBranch(b.branchName)}</span>
                  <span className="shrink-0 tabular-nums text-foreground">
                    입장 {b.memberEntries} · 회원 {b.memberPeople} · 앱 {b.appMemberPeople}
                    {b.staffMemberPeople > 0 ? ` · 코치 ${b.staffMemberPeople}` : ""}
                    {b.unlinkedPeople > 0 ? ` · 미연결 ${b.unlinkedPeople}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

const NumberTile = ({
  label,
  value,
  alert,
  gold,
  onClick,
}: {
  label: string;
  value: string;
  alert?: boolean;
  gold?: boolean;
  onClick?: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    className={`flex min-w-0 flex-col items-center rounded-xl border px-1 py-2.5 transition-transform enabled:active:scale-[0.96] ${
      alert ? "border-status-pending/30 bg-status-pending/5" : gold ? "border-reward/30 bg-reward/5" : "border-border bg-background"
    }`}
  >
    <span
      className={`max-w-full truncate text-heading font-black tabular-nums ${alert ? "text-status-pending" : gold ? "text-reward" : "text-foreground"}`}
    >
      {value}
    </span>
    <span className="text-label text-muted-foreground">{label}</span>
  </button>
);

export default DailyReportCard;

/**
 * 설정 화면 한 줄 칸 (2026-12-03 대표님 「설정탭 … 너무 많은 글 … 보기 편하게 심플하게 정리해줘」)
 *   묶음(SettingsGroup) 안에 한 줄 칸 — 이름 + 오른쪽에 상태 · 스위치 · ›
 *   · SettingsLinkRow   누르면 이동 · 실행
 *   · SettingsSwitchRow 스위치
 *   · SettingsExpandRow 누르면 그 자리에서 펼침. embed 를 켜면 안에 넣은 카드의 테두리 · 첫 제목을 빼고(칸 이름이 제목),
 *     그 카드가 아무것도 그리지 않으면 칸도 숨는다(index.css .settings-row:has(> .settings-body:empty)).
 *     묶음의 첫 칸에는 숨을 수 있는 칸을 두지 않는다(줄 테두리가 맨 위에 남는다).
 */
import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export const SettingsGroup = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title}>
    <h2 className="mb-2 px-1 text-label font-bold text-muted-foreground">{title}</h2>
    <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-elev-1">{children}</div>
  </section>
);

const ROW = "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left";

const RowText = ({ label, sub, danger }: { label: ReactNode; sub?: ReactNode; danger?: boolean }) => (
  <span className="min-w-0 flex-1">
    <span className={cn("block text-body font-medium", danger ? "text-destructive" : "text-foreground")}>{label}</span>
    {sub && <span className="mt-0.5 block text-label text-muted-foreground">{sub}</span>}
  </span>
);

const RowValue = ({ value }: { value?: ReactNode }) =>
  value ? <span className="max-w-[45%] shrink-0 truncate text-label text-muted-foreground">{value}</span> : null;

export const SettingsLinkRow = ({
  label,
  sub,
  value,
  onClick,
  href,
  danger,
  icon,
  disabled,
}: {
  label: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
}) => {
  const inner = (
    <>
      {icon}
      <RowText label={label} sub={sub} danger={danger} />
      <RowValue value={value} />
      {!danger && (onClick || href) && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
    </>
  );
  if (href) {
    return (
      <a href={href} className={cn(ROW, "active:bg-secondary/50")}>
        {inner}
      </a>
    );
  }
  if (!onClick) return <div className={ROW}>{inner}</div>;
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cn(ROW, "active:bg-secondary/50 disabled:opacity-60")}>
      {inner}
    </button>
  );
};

export const SettingsSwitchRow = ({
  label,
  sub,
  checked,
  onCheckedChange,
}: {
  label: ReactNode;
  sub?: ReactNode;
  checked: boolean;
  onCheckedChange: (on: boolean) => void;
}) => (
  <label className={cn(ROW, "cursor-pointer")}>
    <RowText label={label} sub={sub} />
    <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={typeof label === "string" ? label : undefined} />
  </label>
);

export const SettingsExpandRow = ({
  label,
  sub,
  value,
  defaultOpen = false,
  embed = false,
  children,
}: {
  label: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  defaultOpen?: boolean;
  /** 안에 카드 컴포넌트를 그대로 넣을 때 — 테두리 · 첫 제목을 빼고, 카드가 없으면 칸도 숨는다 */
  embed?: boolean;
  children: ReactNode;
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="settings-row">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={cn(ROW, "active:bg-secondary/50")}>
        <RowText label={label} sub={sub} />
        <RowValue value={value} />
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {/* 접혀 있어도 안의 카드는 그려 둔다 — 카드가 비었는지(해당 없음) 알아야 칸을 숨길 수 있다 */}
      <div className={cn("settings-body", embed && "settings-embed", open ? "px-4 pb-4" : "hidden")}>{children}</div>
    </div>
  );
};

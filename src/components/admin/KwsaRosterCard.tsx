/**
 * 🤝 회원관리 「진흥회」 — 바로가기 칸 · 할 일 카드 (2026-12-08 대표님 「운영리포트에 생활체육진흥회사람들 신청했을때 링크 보내는
 *    메뉴 만들어서 관리하자 … 총 20명 까지」 → 「이대로 진행」 · 볼 수 있는 사람: 대표님 · 관리자 · 선릉 지점장 · docs/features/80)
 *   tile: 「바로가기」 칸(행사가 켜져 있을 때) · todo: 브로제이 등록 전 · 문자 실패 · 보낼 사람 · 용품 데스크 확인이 있을 때만
 */
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { icon3dSrc } from "@/lib/emoji3d/map";
import { QuickTile } from "@/components/admin/QuickTile";
import { useKwsaRoster } from "@/services/kwsaRosterService";
import KwsaRosterSheet from "./KwsaRosterSheet";
import { KWSA_BRANCH, rosterTodo, todoLine } from "../../../supabase/functions/_shared/kwsaLink.ts";

/** 대표님 · 관리자 · 선릉 지점장 — 서버(kwsa-roster)도 같은 기준으로 막는다 */
export const canSeeKwsa = (role: string | null | undefined, branch: string | null | undefined): boolean =>
  role === "super_admin" || role === "admin" || (role === "branch_manager" && branch === KWSA_BRANCH);

const KwsaRosterCard = ({ variant }: { variant: "tile" | "todo" }) => {
  const { role, profile } = useAuth();
  const allowed = canSeeKwsa(role, profile?.branch_name);
  const { data } = useKwsaRoster(allowed);
  const [open, setOpen] = useState(false);
  if (!allowed) return null;

  if (variant === "tile") {
    if (data && !data.campaign.active && data.rows.length === 0) return null;
    return (
      <>
        <QuickTile icon="handshake" label="진흥회" onClick={() => setOpen(true)} />
        <KwsaRosterSheet open={open} onClose={() => setOpen(false)} />
      </>
    );
  }

  const t = data ? rosterTodo(data.rows) : null;
  if (!t || t.total === 0) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left active:scale-[0.99]"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-secondary">
          <img src={icon3dSrc("handshake")} alt="" className="h-8 w-8 object-contain" loading="lazy" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body font-black text-foreground">진흥회 신청자</span>
          <span className="block text-label text-muted-foreground">{todoLine(t)}</span>
        </span>
        <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 text-micro font-black tabular-nums text-destructive-foreground">
          {t.total}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      <KwsaRosterSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
};

export default KwsaRosterCard;

/**
 * 🥊 대표선수단 「우리 팀」 · 153 대표선수 명단 + 내 이름 숨기기 (2026-12-10 · 문서 86)
 *   입금 확인 · 앱 연결된 대표선수만 — 닉네임 · 사진 · 부문(번호 · 몸무게 · 지점 없음). 숨긴 사람은 본인 · 코치진에게만 「숨김」으로.
 */
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { divisionLabel, type Team153Roster as RosterData } from "@/lib/team153";
import { useTeam153Hide } from "@/services/team153Service";

interface Props {
  roster: RosterData | undefined;
  loading: boolean;
  /** 신청한 회원이면 숨기기 스위치 */
  canHide: boolean;
  hide: boolean;
  demo: boolean;
}

const Team153Roster = ({ roster, loading, canHide, hide, demo }: Props) => {
  const setHide = useTeam153Hide(demo);
  const reps = roster?.reps ?? [];

  return (
    <section aria-label="153 대표선수 명단" className="space-y-3 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-body font-black text-foreground">153 대표선수</h2>
        <span className="text-micro font-bold text-muted-foreground">{reps.length}명</span>
      </div>

      {loading ? (
        <div className="h-24 animate-pulse rounded-2xl bg-muted" aria-hidden />
      ) : reps.length === 0 ? (
        <p className="rounded-2xl bg-muted/60 px-3 py-4 text-center text-label text-muted-foreground">
          입금이 확인된 대표선수가 여기에 모여요
        </p>
      ) : (
        <ul className="grid grid-cols-3 gap-2">
          {reps.map((r) => (
            <li key={r.userId} className="flex flex-col items-center gap-1 rounded-2xl bg-muted/40 px-1.5 py-2.5 text-center">
              <span className="relative">
                <span className="block h-12 w-12 overflow-hidden rounded-full bg-muted ring-2 ring-amber-300">
                  {r.avatarUrl ? (
                    <img src={r.avatarUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-label font-black text-muted-foreground">
                      {r.name.slice(0, 1)}
                    </span>
                  )}
                </span>
                {r.me && (
                  <span className="absolute -right-1 -top-1 rounded-full bg-foreground px-1.5 py-0.5 text-micro font-black leading-none text-background">
                    나
                  </span>
                )}
              </span>
              <span className="w-full truncate text-label font-black text-foreground">{r.name}</span>
              <span className="w-full truncate text-micro text-muted-foreground">
                {r.hidden ? "숨김 · 명단 · TV 안 보임" : divisionLabel(r.division) ?? "대표선수"}
              </span>
            </li>
          ))}
        </ul>
      )}

      {(roster?.unlinked ?? 0) > 0 && (
        <p className="text-micro text-muted-foreground">앱 연결 전 {roster?.unlinked}명은 계정이 이어지면 여기 보여요</p>
      )}

      {canHide && (
        <label className="flex items-center justify-between gap-3 rounded-2xl bg-muted/40 px-3 py-2.5">
          <span className="min-w-0">
            <span className="block text-label font-bold text-foreground">명단 · 체육관 TV 에서 내 이름 숨기기</span>
            <span className="block text-micro text-muted-foreground">칭호와 대표선수 기능은 그대로 써요</span>
          </span>
          <Switch
            checked={hide}
            disabled={setHide.isPending}
            onCheckedChange={(v) =>
              setHide.mutate(
                { hide: v },
                {
                  onSuccess: (r) => (r.ok ? toast.success(r.message) : toast.error(r.message)),
                  onError: (e) => toast.error(e.message),
                },
              )
            }
            aria-label="명단 · 체육관 TV 에서 내 이름 숨기기"
          />
        </label>
      )}
    </section>
  );
};

export default Team153Roster;

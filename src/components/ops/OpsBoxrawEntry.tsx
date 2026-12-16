/**
 * 🥊 153운영본부 「복스로우 코치 지원」 칸 (2026-12-16 대표님 「앞으로 복스로우 코치님들 협찬할때마다 이링크로 할수있도록
 *    마이복서 153에 코치진들만 보이는 메뉴 하나 만들자. 운영본부 탭에」 · 문서 92)
 *
 *   운영본부 첫 탭(들어오면 처음 보이는 탭)의 탭 줄 바로 아래 한 장. 코치진만 — 서버 boxraw_staff_entry() 가 정한다.
 *   - 「옷 고르기」 → 로그인 없는 코치 페이지(/boxraw/?b=<내 지점 키>) — 내 지점이 지금 회차에 있을 때만
 *   - 「현황판」 → /boxraw/?admin=1 — 대표님 · 관리자 · 그 지점 지점장
 *   같은 탭에서 연다(leaveApp) — 코치 페이지 위 「‹ 운영본부」로 돌아온다. 회차에 없는 지점(칠금 등)은 칸이 없다.
 *   예시: /office?boxrawdemo=coach|manager|hq (서버를 부르지 않는다 · 누르면 「예시예요」)
 */
import { ChevronRight } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { leaveApp } from "@/lib/docCache";
import { boxrawDemoEntry, boxrawEntryView, type BoxrawEntryView } from "@/lib/boxrawCoach";
import { useBoxrawStaffEntry } from "@/services/boxrawStaffService";

export const BoxrawEntryCard = ({ view, onGo }: { view: BoxrawEntryView; onGo: (path: string) => void }) => {
  const open = view.chip === "받는 중";
  const both = !!view.coachPath && !!view.boardPath;
  return (
    <section aria-label="복스로우 코치 지원" className="rounded-3xl bg-card p-4 shadow-elev-1">
      <div className="flex items-center justify-between gap-3 px-1">
        <img src="/market/boxraw/logo.svg" alt="BOXRAW" width={104} height={13} className="h-[13px] w-[104px] shrink-0 dark:invert" />
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-micro font-black leading-none",
            open ? "bg-primary/10 text-primary" : "bg-secondary text-muted-foreground",
          )}
        >
          {view.chip}
        </span>
      </div>
      <h2 className="mt-2.5 px-1 text-heading font-black text-foreground">{view.title}</h2>
      <p className="mt-0.5 px-1 text-label leading-snug text-muted-foreground [text-wrap-style:balance]">{view.sub}</p>
      <div className="mt-3 flex gap-2">
        {view.coachPath && (
          <button
            type="button"
            onClick={() => onGo(view.coachPath!)}
            className="flex h-12 flex-1 items-center justify-center gap-1 rounded-2xl bg-foreground px-4 text-body font-black text-background transition-transform active:scale-[0.98]"
          >
            {open ? "옷 고르기" : "내 목록 보기"}
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        )}
        {view.boardPath && (
          <button
            type="button"
            onClick={() => onGo(view.boardPath!)}
            className={cn(
              "flex h-12 items-center justify-center gap-1 rounded-2xl px-4 text-body transition-transform active:scale-[0.98]",
              both ? "border border-border bg-background font-bold text-foreground" : "flex-1 bg-foreground font-black text-background",
            )}
          >
            현황판
            {!both && <ChevronRight className="h-4 w-4" aria-hidden />}
          </button>
        )}
      </div>
    </section>
  );
};

export const OpsBoxrawEntry = ({ enabled }: { enabled: boolean }) => {
  const [params] = useSearchParams();
  const demo = params.get("boxrawdemo");
  const who = demo === "hq" || demo === "manager" || demo === "coach" ? demo : null;
  const q = useBoxrawStaffEntry(enabled && !who);
  const view = boxrawEntryView(who ? boxrawDemoEntry(who) : (q.data ?? null));
  if (!view || (!enabled && !who)) return null;
  return (
    <BoxrawEntryCard
      view={view}
      onGo={(path) => {
        if (who) {
          toast("예시예요. 실제 칸에서는 이 페이지가 열려요");
          return;
        }
        void leaveApp(path);
      }}
    />
  );
};

export default OpsBoxrawEntry;

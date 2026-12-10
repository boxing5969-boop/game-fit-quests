/**
 * 🥊 대표선수단 「운영」 탭 — 코치진만 (2026-12-10 · 문서 86)
 *   신청마다 앱 계정 연결(같은 휴대폰 번호 계정 하나면 「잇기」 · 한 번에 잇기) · 153에 맡긴 용품(사이즈 메모 · 주문할 때 붙여 넣는 글 복사).
 *   입금 확인은 신청 페이지 운영진 화면(/events/nokonowin?admin=1)에서 — 입금 확인 + 앱 연결이면 칭호 · 알림이 간다.
 *   범위 = 굿즈 · 대회와 같은 _goods_staff_scope(전체관리자는 모든 지점 · 지점 코치진은 우리 지점).
 *   맨 아래 「코치님 기술」(2차 1단계) — 코치님이 쓰고 대표님이 켠다(Team153TechAdmin).
 */
import { useState } from "react";
import { toast } from "sonner";
import { Copy, Link2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { entryLine, gearRequestText, gearRequests, linkState, type Team153AdminEntry } from "@/lib/team153";
import { TEAM153_LINKS } from "@/data/team153Content";
import { useTeam153Admin, useTeam153AutoLink, useTeam153Link } from "@/services/team153Service";
import Team153TechAdmin from "@/components/team153/Team153TechAdmin";

const shortBranch = (b: string | null) => (b ? b.replace(/^153복싱짐\s*/, "") : "");

const EntryRow = ({ e, demo }: { e: Team153AdminEntry; demo: boolean }) => {
  const link = useTeam153Link(demo);
  const [armed, setArmed] = useState(false);
  const state = linkState(e);
  const run = (userId: string | null) =>
    link.mutate(
      { entryId: e.id, userId },
      {
        onSuccess: (r) => (r.ok ? toast.success(r.message) : toast.error(r.message)),
        onError: (err) => toast.error(err.message),
        onSettled: () => setArmed(false),
      },
    );
  return (
    <li className="py-3">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-label font-black text-foreground">
          {e.name}
          <span className="ml-1.5 text-micro font-bold text-muted-foreground">{shortBranch(e.branch)}</span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-micro font-black",
            e.status === "paid" ? "bg-amber-100 text-amber-700" : "bg-muted text-muted-foreground",
          )}
        >
          {e.status === "paid" ? "입금 확인" : "입금 전"}
        </span>
      </div>
      <p className="text-micro text-muted-foreground">
        {entryLine(e)} · {e.phone}
        {e.months !== null ? ` · 복싱 ${e.months}개월` : ""}
      </p>
      <div className="mt-1.5 flex items-center gap-2">
        {state === "linked" && (
          <>
            <span className="min-w-0 flex-1 truncate text-micro font-bold text-emerald-700">앱 연결 · {e.userName ?? "회원"}</span>
            <button
              type="button"
              disabled={link.isPending}
              onClick={() => (armed ? run(null) : setArmed(true))}
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-micro font-black",
                armed ? "bg-red-500 text-white" : "bg-muted text-muted-foreground",
              )}
            >
              {armed ? "한 번 더 누르면 끊어요" : "끊기"}
            </button>
          </>
        )}
        {state === "one" && e.candId && (
          <>
            <span className="min-w-0 flex-1 truncate text-micro text-foreground">
              같은 번호 계정 · {e.candName ?? "회원"} {shortBranch(e.candBranch)}
              <span className={cn("ml-1", e.birthOk ? "text-emerald-700" : "text-amber-700")}>
                {e.birthOk ? "· 생년월일 같음" : "· 생년월일 확인"}
              </span>
            </span>
            <button
              type="button"
              disabled={link.isPending}
              onClick={() => run(e.candId)}
              className="flex shrink-0 items-center gap-1 rounded-full bg-foreground px-2.5 py-1 text-micro font-black text-background"
            >
              <Link2 className="h-3 w-3" aria-hidden />
              잇기
            </button>
          </>
        )}
        {state === "many" && <span className="text-micro text-amber-700">같은 번호 계정이 {e.candCount}개예요 · 회원관리에서 확인해 주세요</span>}
        {state === "none" && <span className="text-micro text-muted-foreground">앱 계정이 없어요 · 같은 번호로 가입하면 이어져요</span>}
      </div>
    </li>
  );
};

const Team153Staff = ({ demo }: { demo: boolean }) => {
  const { data, isLoading, error } = useTeam153Admin(true, demo);
  const auto = useTeam153AutoLink(demo);
  const entries = data?.entries ?? [];
  const rows = gearRequests(entries);
  const paid = entries.filter((e) => e.status === "paid").length;
  const linked = entries.filter((e) => e.userId).length;
  const oneCount = entries.filter((e) => linkState(e) === "one").length;

  const copy = async () => {
    const text = gearRequestText(rows);
    try {
      await navigator.clipboard.writeText(text);
      toast.success("주문 목록을 복사했어요");
    } catch {
      toast.error("복사가 막혀 있어요 · 길게 눌러 복사해 주세요");
    }
  };

  if (isLoading) return <div className="h-40 animate-pulse rounded-card bg-muted" aria-hidden />;
  if (error) return <p className="rounded-card bg-card p-4 text-label text-muted-foreground shadow-elev-1">{error.message}</p>;

  return (
    <div className="space-y-3">
      <section aria-label="신청 요약" className="space-y-2.5 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            { k: "신청", v: entries.length },
            { k: "입금 확인", v: paid },
            { k: "앱 연결", v: linked },
          ].map((x) => (
            <div key={x.k} className="rounded-2xl bg-muted/50 py-2">
              <p className="text-heading font-black text-foreground">{x.v}</p>
              <p className="text-micro font-bold text-muted-foreground">{x.k}</p>
            </div>
          ))}
        </div>
        <button
          type="button"
          disabled={auto.isPending || oneCount === 0}
          onClick={() =>
            auto.mutate(undefined, {
              onSuccess: (r) => (r.ok ? toast.success(r.message) : toast.error(r.message)),
              onError: (err) => toast.error(err.message),
            })
          }
          className="w-full rounded-2xl bg-foreground px-3 py-2.5 text-label font-black text-background disabled:opacity-40"
        >
          {oneCount > 0 ? `같은 번호 계정 ${oneCount}명 한 번에 잇기` : "새로 이을 신청이 없어요"}
        </button>
        <a href={`${TEAM153_LINKS.page}?admin=1`} className="block text-center text-micro font-bold text-primary underline-offset-2 hover:underline">
          입금 확인은 신청 페이지 운영진 화면에서 →
        </a>
      </section>

      <section aria-label="153에 맡긴 용품" className="space-y-2 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-body font-black text-foreground">153에 맡긴 용품</h2>
          {rows.length > 0 && (
            <button type="button" onClick={copy} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-micro font-black text-foreground">
              <Copy className="h-3 w-3" aria-hidden />
              주문 목록 복사
            </button>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="text-micro text-muted-foreground">아직 맡긴 용품이 없어요 · 대표선수가 「153에 맡길래요」를 누르면 여기 모여요</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.item} className="rounded-2xl bg-muted/40 px-3 py-2">
                <p className="text-label font-black text-foreground">
                  {r.name} <span className="text-micro font-bold text-muted-foreground">{r.people.length}개</span>
                </p>
                <ul className="mt-0.5 space-y-0.5">
                  {r.people.map((p, i) => (
                    <li key={`${p.name}-${i}`} className="text-micro text-muted-foreground">
                      {p.name}
                      {p.branch ? ` (${shortBranch(p.branch)})` : ""}
                      {p.note ? ` · ${p.note}` : " · 사이즈 아직"}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        <p className="text-micro text-muted-foreground">체육관 도매가로 주문하고, 받을 때 데스크에서 도매가 그대로 받아요.</p>
      </section>

      <section aria-label="신청 목록" className="rounded-card border border-border bg-card px-3.5 shadow-elev-1">
        {entries.length === 0 ? (
          <p className="py-4 text-center text-label text-muted-foreground">아직 신청이 없어요</p>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((e) => (
              <EntryRow key={e.id} e={e} demo={demo} />
            ))}
          </ul>
        )}
      </section>

      <Team153TechAdmin demo={demo ? "staff" : null} />
    </div>
  );
};

export default Team153Staff;

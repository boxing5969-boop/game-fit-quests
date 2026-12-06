/**
 * ❄️ 홈 「시즌 · 이번 주 보스」 카드 (2026-12-06 대표님 「다음단계도가자」 · 캐릭터 업그레이드 2단계)
 *   한 장에 세 줄까지: 🎉 새 기념 칭호(생일 · 첫 출석 100일 · 첫 스파링 — 아직 안 본 것만) · ❄️ 시즌 패스 점수 · 🥊 이번 주 우리 지점 보스.
 *   누르면 캐릭터 스튜디오 「시즌」 탭(기념 칭호는 꾸미기 · 칭호 칸). 회원에게만 — 지도진 홈은 지도자 홈이 맡는다.
 *   서버 season_pass_state 하나로 그린다(lib/season153 · services/seasonService). ?demo=season 이면 예시.
 */
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";

import WeeklyBossBar from "@/components/engagement/WeeklyBossBar";
import { useAuth } from "@/contexts/AuthContext";
import { ANNIV_KO, bossDefeated, formatMd, itemLabel, seasonProgress } from "@/lib/season153";
import { isStaffProfile } from "@/lib/staffDisplay";
import { SEASON_KEY, markAnnivSeen, useSeasonPass } from "@/services/seasonService";

const HomeSeasonCard = () => {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const demo = params.get("demo") === "season";
  const staff = isStaffProfile(profile);
  const { data } = useSeasonPass((!!user?.id && !staff) || demo, demo);

  const season = data?.season ?? null;
  const boss = data?.boss ?? null;
  const fresh = data?.newTitles ?? [];
  if (!data || (!season && !boss && fresh.length === 0)) return null;

  const p = season ? seasonProgress(season.points, season.tiers) : null;
  const claimable = season && season.phase !== "soon" ? p?.claimable.length ?? 0 : 0;
  const right = !season
    ? ""
    : claimable > 0
      ? `보상 ${claimable}개 받기`
      : season.phase === "soon"
        ? `${formatMd(season.startsOn)} 시작`
        : p?.done
          ? "다 열었어요 🏆"
          : p?.next
            ? `다음 칸까지 ${p.toNext}점`
            : "";
  const openSeason = () => navigate(`/character-studio?tab=season${demo ? "&demo=season" : ""}`);
  const openTitles = () => {
    if (!demo) {
      void markAnnivSeen().then(() => qc.invalidateQueries({ queryKey: [SEASON_KEY] }));
    }
    navigate("/character-studio?tab=customize&cat=title");
  };

  return (
    <section aria-label="153 시즌" className="space-y-3 rounded-card border border-border bg-card p-3.5 shadow-elev-1">
      {fresh.length > 0 && (
        <button
          type="button"
          onClick={openTitles}
          className="flex w-full items-center gap-2.5 rounded-2xl bg-amber-50 px-3 py-2.5 text-left ring-1 ring-amber-200 transition-transform active:scale-[0.99]"
        >
          <span className="text-heading" aria-hidden>
            🎉
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-label font-black text-foreground">
              새 기념 칭호 「{itemLabel("title", fresh[0].itemKey)}」{fresh.length > 1 ? ` 외 ${fresh.length - 1}개` : ""}
            </span>
            <span className="block truncate text-micro text-muted-foreground">
              {ANNIV_KO[fresh[0].kind] ?? "기념일"} 축하해요 · 눌러서 달아 보세요
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      )}

      {season && (
        <button type="button" onClick={openSeason} className="block w-full text-left transition-transform active:scale-[0.99]">
          <span className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-label font-black text-sky-600">
              ❄️ {season.name}
              {season.theme ? ` · ${season.theme}` : ""}
              <span className="ml-1.5 text-foreground">{season.points}점</span>
            </span>
            {right && (
              <span className={`shrink-0 text-micro font-black ${claimable > 0 ? "text-primary" : "text-muted-foreground"}`}>
                {right} →
              </span>
            )}
          </span>
          <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-sky-100">
            <span className="block h-full rounded-full bg-gradient-to-r from-sky-400 to-primary" style={{ width: `${p?.pct ?? 0}%` }} />
          </span>
          <span className="mt-1 block text-micro text-muted-foreground">체육관에 온 날 1점 · 한 주 3번이면 1점 더</span>
        </button>
      )}

      {boss && (
        <button type="button" onClick={openSeason} className="block w-full text-left transition-transform active:scale-[0.99]">
          <WeeklyBossBar
            compact
            emoji={boss.bossEmoji}
            name={boss.bossName}
            hp={boss.hp}
            hit={boss.hit}
            defeated={bossDefeated(boss)}
            rewardLabel={boss.rewardTitleLabel}
            myHits={boss.myHits}
          />
        </button>
      )}
    </section>
  );
};

export default HomeSeasonCard;

/**
 * ❄️ 캐릭터 스튜디오 「시즌」 탭 (2026-12-06 대표님 「다음단계도가자」 · 캐릭터 업그레이드 2단계)
 *   153 시즌 패스(무료) — 시즌 동안 체육관에 온 날 1점 + 한 주 3번이면 1점 더 → 10칸, 칸마다 그 시즌에만 받는 아이템.
 *   + 이번 주 우리 지점 보스(지점 목표 'attendance') + 시즌 상점(시즌 동안만 챔피언 머니로 · 지갑은 서버 함수만).
 *   계산은 lib/season153 · 서버는 season_pass_state / season_pass_claim / season_shop_buy. 무작위 상자 · 돈 판매 없음.
 */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, Lock } from "lucide-react";

import WeeklyBossBar from "@/components/engagement/WeeklyBossBar";
import {
  EFFECT_EMOJIS,
  FRAME_STYLES,
  SOUND_ICONS,
  TITLE_LABELS,
} from "@/data/characterCustomizationData";
import {
  SEASON_RULE,
  bossDefeated,
  categoryKo,
  itemLabel,
  seasonProgress,
  seasonWhenText,
  type SeasonPassState,
} from "@/lib/season153";
import { useBuySeasonItem, useClaimSeason } from "@/services/seasonService";

// 시즌 프레임은 흰 바탕에서도 또렷하게 — 굵은 테두리 + 빛 (꾸미기 칸 미리보기와 같은 색)
const FRAME_PREVIEW: Record<string, string> = {
  s1_frost: "border-[3px] border-sky-300 shadow-[0_0_14px_rgba(125,211,252,0.9)]",
  s1_ribbon: "border-[3px] border-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.8)]",
  s1_champion: "border-[3px] border-amber-300 shadow-[0_0_16px_rgba(56,189,248,0.9)] ring-2 ring-amber-200",
  s1_shop_xmasring: "border-[3px] border-red-500 shadow-[0_0_14px_rgba(34,197,94,0.8)]",
};

export function SeasonItemPreview({ category, itemKey, size = "md" }: { category: string; itemKey: string; size?: "sm" | "md" }) {
  if (category === "title") {
    const t = TITLE_LABELS[itemKey];
    return (
      <span className={`whitespace-nowrap font-black ${size === "sm" ? "text-micro" : "text-label"} ${t?.color ?? "text-foreground"}`}>
        {t?.text ?? itemLabel(category, itemKey)}
      </span>
    );
  }
  if (category === "frame") {
    return (
      <span
        className={`block rounded-full bg-card ${size === "sm" ? "h-7 w-7" : "h-9 w-9"} ${FRAME_PREVIEW[itemKey] ?? FRAME_STYLES[itemKey] ?? "ring-2 ring-border"}`}
      />
    );
  }
  const emoji = category === "effect" ? EFFECT_EMOJIS[itemKey] : category === "sound" ? SOUND_ICONS[itemKey] : null;
  return <span className={size === "sm" ? "text-heading" : "text-title"}>{emoji ?? "🎁"}</span>;
}

export interface SeasonPassTabProps {
  state: SeasonPassState | undefined;
  loading: boolean;
  walletBalance: number;
  demo?: boolean;
  /** 받은 아이템을 달 수 있게 꾸미기 탭으로 (그 칸을 열어) */
  onGoCustomize: (category?: string) => void;
}

const SeasonPassTab = ({ state, loading, walletBalance, demo, onGoCustomize }: SeasonPassTabProps) => {
  const claim = useClaimSeason();
  const buy = useBuySeasonItem();
  const [confirmBuy, setConfirmBuy] = useState<string | null>(null);

  const season = state?.season ?? null;
  const progress = useMemo(() => (season ? seasonProgress(season.points, season.tiers) : null), [season]);
  const boss = state?.boss ?? null;

  if (loading) {
    return <p className="py-10 text-center text-label text-muted-foreground animate-slide-up">시즌을 불러오는 중…</p>;
  }

  const onClaim = (tier: number | null) =>
    claim.mutate(
      { tier, demo },
      {
        onSuccess: (r) => {
          if (!r.ok) {
            toast.error(r.message);
            return;
          }
          const first = season?.tiers.find((t) => (tier ? t.tier === tier : progress?.claimable.includes(t.tier)));
          toast.success(r.count > 1 ? `🎁 칸 보상 ${r.count}개를 받았어요` : "🎁 칸 보상을 받았어요", {
            description: "꾸미기에서 달아 보세요",
            action: { label: "달기", onClick: () => onGoCustomize(first?.category) },
          });
        },
        onError: (e) => toast.error(e.message || "받지 못했어요"),
      },
    );

  const onBuy = (category: string, itemKey: string, price: number) => {
    const id = `${category}:${itemKey}`;
    if (confirmBuy !== id) {
      setConfirmBuy(id);
      return;
    }
    setConfirmBuy(null);
    if (!state?.free && walletBalance < price) {
      toast.error("챔피언 머니가 모자라요");
      return;
    }
    buy.mutate(
      { category, itemKey, demo },
      {
        onSuccess: (r) => {
          if (!r.ok) {
            toast.error(r.message);
            return;
          }
          toast.success(`❄️ 「${itemLabel(category, itemKey)}」 ${r.message}`, {
            description: "꾸미기에서 달아 보세요",
            action: { label: "달기", onClick: () => onGoCustomize(category) },
          });
        },
        onError: (e) => toast.error(e.message || "사지 못했어요"),
      },
    );
  };

  return (
    <div className="space-y-4 animate-slide-up">
      {/* ─── 시즌 머리 ─── */}
      {season ? (
        <section className="overflow-hidden rounded-card border border-sky-200 bg-gradient-to-br from-sky-50 via-card to-card p-4 shadow-elev-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-micro font-black uppercase tracking-wider text-sky-600">
                ❄️ {season.name}
                {season.theme ? ` · ${season.theme}` : ""}
              </p>
              <p className="mt-0.5 text-label font-bold text-muted-foreground">{seasonWhenText(season)}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="number-font text-display font-black leading-none text-foreground">
                {season.points}
                <span className="ml-0.5 text-body font-black text-muted-foreground">점</span>
              </p>
            </div>
          </div>
          <p className="mt-2 text-label text-muted-foreground">{SEASON_RULE}</p>
          {season.phase === "on" && (
            <p className="mt-1 text-label font-bold text-foreground">
              {season.thisWeek >= 3
                ? "이번 주 보너스 1점을 받았어요 🔥"
                : `이번 주 ${season.thisWeek}번 왔어요 · ${3 - season.thisWeek}번 더 오면 보너스 1점`}
            </p>
          )}
          {progress && (
            <>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-sky-100">
                <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-primary transition-all" style={{ width: `${progress.pct}%` }} />
              </div>
              <p className="mt-1.5 text-micro font-bold text-muted-foreground">
                {progress.done ? "마지막 칸까지 다 열었어요 🏆" : progress.next ? `다음 칸까지 ${progress.toNext}점` : ""}
              </p>
            </>
          )}
          {progress && progress.claimable.length > 0 && (
            <button
              type="button"
              onClick={() => onClaim(null)}
              disabled={claim.isPending}
              className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-body font-black text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              🎁 칸 보상 {progress.claimable.length}개 받기
            </button>
          )}
        </section>
      ) : (
        <section className="rounded-card border border-border bg-card p-5 text-center">
          <p className="text-body font-black text-foreground">다음 시즌을 준비하고 있어요</p>
          <p className="mt-1 text-label text-muted-foreground">시즌이 열리면 체육관에 온 날마다 칸이 열려요</p>
        </section>
      )}

      {/* ─── 이번 주 보스 ─── */}
      {boss && (
        <section className="rounded-card border border-red-200 bg-card p-4 shadow-elev-1">
          <WeeklyBossBar
            emoji={boss.bossEmoji}
            name={boss.bossName}
            hp={boss.hp}
            hit={boss.hit}
            defeated={bossDefeated(boss)}
            rewardLabel={boss.rewardTitleLabel}
            myHits={boss.myHits}
          />
        </section>
      )}

      {/* ─── 칸 10개 ─── */}
      {season && (
        <section className="rounded-card border border-border bg-card p-3">
          <h3 className="px-1 pb-2 text-label font-black text-foreground">시즌 패스 · 칸 {season.tiers.length}개</h3>
          <ol className="space-y-1.5">
            {season.tiers.map((t) => {
              const open = season.points >= t.need;
              const canClaim = open && !t.claimed && season.phase !== "soon";
              return (
                <li
                  key={t.tier}
                  className={`flex items-center gap-3 rounded-2xl border px-3 py-2.5 ${
                    t.claimed
                      ? "border-border bg-muted/40"
                      : canClaim
                        ? "border-primary/50 bg-primary/5"
                        : "border-border bg-card"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-micro font-black ${
                      open ? "bg-sky-500 text-white" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {t.tier}
                  </span>
                  <span className={`flex w-24 shrink-0 items-center justify-center ${open ? "" : "opacity-50 grayscale"}`}>
                    <SeasonItemPreview category={t.category} itemKey={t.itemKey} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label font-bold text-foreground">{itemLabel(t.category, t.itemKey)}</span>
                    <span className="block text-micro text-muted-foreground">
                      {categoryKo(t.category)} · {t.need}점
                    </span>
                  </span>
                  {t.claimed ? (
                    <span className="flex shrink-0 items-center gap-0.5 text-micro font-bold text-success">
                      <Check className="h-3 w-3" />
                      받음
                    </span>
                  ) : canClaim ? (
                    <button
                      type="button"
                      onClick={() => onClaim(t.tier)}
                      disabled={claim.isPending}
                      className="shrink-0 rounded-pill bg-primary px-3 py-1.5 text-micro font-black text-primary-foreground active:scale-95 disabled:opacity-60"
                    >
                      받기
                    </button>
                  ) : (
                    <span className="flex shrink-0 items-center gap-0.5 text-micro font-bold text-muted-foreground">
                      <Lock className="h-3 w-3" />
                      {Math.max(0, t.need - season.points)}점 더
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="px-1 pt-2 text-micro text-muted-foreground">시즌 아이템은 이번 시즌에만 받아요 · 받기는 시즌이 끝나고 7일까지</p>
        </section>
      )}

      {/* ─── 시즌 상점 ─── */}
      {season && season.shop.length > 0 && (
        <section className="rounded-card border border-border bg-card p-3">
          <div className="flex items-baseline justify-between px-1 pb-2">
            <h3 className="text-label font-black text-foreground">❄️ 시즌 상점</h3>
            <span className="text-micro font-bold text-muted-foreground">
              {state?.free ? "지도진은 무료" : `내 챔피언 머니 ${walletBalance.toLocaleString()}`}
            </span>
          </div>
          {season.phase !== "on" ? (
            <p className="px-1 pb-1 text-label text-muted-foreground">
              {season.phase === "soon" ? "시즌이 시작되면 열려요" : "시즌 상점이 닫혔어요"}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {season.shop.map((s) => {
                const id = `${s.category}:${s.itemKey}`;
                const asking = confirmBuy === id;
                return (
                  <div key={id} className="flex flex-col items-center gap-1.5 rounded-2xl border border-border bg-background/60 p-3">
                    <span className="flex h-10 items-center justify-center">
                      <SeasonItemPreview category={s.category} itemKey={s.itemKey} />
                    </span>
                    {s.category !== "title" && (
                      <span className="w-full truncate text-center text-label font-bold text-foreground">{itemLabel(s.category, s.itemKey)}</span>
                    )}
                    <span className="text-micro text-muted-foreground">{categoryKo(s.category)}</span>
                    {s.owned ? (
                      <span className="flex h-9 items-center gap-0.5 text-micro font-bold text-success">
                        <Check className="h-3 w-3" />
                        보유
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onBuy(s.category, s.itemKey, s.price)}
                        disabled={buy.isPending}
                        className={`h-9 w-full rounded-pill text-micro font-black transition-transform active:scale-95 disabled:opacity-60 ${
                          asking ? "bg-reward text-[hsl(30_60%_12%)]" : "border border-border bg-card text-foreground"
                        }`}
                      >
                        {asking ? `한 번 더 누르면 사요` : `${s.price.toLocaleString()} 머니`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <p className="px-1 pt-2 text-micro text-muted-foreground">시즌이 끝나면 상점에서 빠져요 · 무작위 상자는 없어요</p>
        </section>
      )}

      <button
        type="button"
        onClick={() => onGoCustomize()}
        className="w-full rounded-xl border border-border bg-secondary/50 py-2.5 text-label font-bold text-foreground active:scale-[0.98]"
      >
        받은 아이템은 꾸미기에서 달아요 →
      </button>
    </div>
  );
};

export default SeasonPassTab;

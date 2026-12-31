/**
 * 📲 휴대폰 알림 켜기 카드 (2026-10-01 대표님: 앱 푸시).
 *
 *   · inbox    — 알림함 맨 위. 아직 안 켰거나 막혀 있을 때만 보인다 (켜졌거나 지원 안 하는 PC 면 숨김). '나중에'로 2주 접기.
 *   · settings — 설정 화면 카드. 켜짐/꺼짐/막힘/지원 안 함을 모두 보여 주고, 켜진 기기는 테스트 알림 · 끄기.
 *   · manager  — 지점장·본사 관리 화면 맨 위. inbox 와 같게 동작하고 문구만 '결제 알림' (2026-10-01 앱 결제 알림).
 *   · team     — 대표선수단 「모임 공지」 맨 위(대회 신청 회원). inbox 와 같게 동작하고 문구만 '모임 공지' · '나중에'는 3일 (2026-12-30 · 문서 86).
 *   · hold     — 수강권 화면, 홀딩 승인을 기다리는 동안만. inbox 와 같게 동작하고 문구만 '홀딩 승인 소식' (2026-12-31 · 문서 21).
 * 아이폰 사파리 탭에서는 켤 수 없다 → '홈 화면에 추가' 안내. 카카오톡 안 화면 → 다른 브라우저로 열기 안내.
 * 🔔 알림 켜기 보상 (2026-10-15) — 받을 수 있는 회원(시범 지점)에게만 '챔피언 머니 500' 문구를 보인다. 금액은 서버가 준 숫자.
 */
import { useShowGems } from "@/hooks/useShowGems";
import { useState } from "react";
import { BellRing, Check, Share, Smartphone, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { deniedHelp, usePushNotifications } from "@/hooks/usePushNotifications";
import type { PushBlock } from "@/lib/pushClient";

const HIDE_KEY = "153push:card-hidden-until";
const HIDE_KEY_MANAGER = "153push:card-hidden-until:manager";
const HIDE_KEY_TEAM = "153push:card-hidden-until:team";
const HIDE_KEY_HOLD = "153push:card-hidden-until:hold";
const HIDE_DAYS = 14;
/** 대회까지 몇 주뿐이라 짧게 접는다 */
const HIDE_DAYS_TEAM = 3;

const readHidden = (key: string): boolean => {
  try {
    const until = Number(window.localStorage.getItem(key));
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
};

// 2026-10-28 리디자인: 제목 한 줄 + 할 일 순서 한 줄 (긴 설명 문장 대신 → 로 이은 단계)
const BLOCK_TEXT: Record<PushBlock, { title: string; body: string }> = {
  "ios-install": {
    title: "아이폰은 홈 화면 앱에서 알림을 받아요",
    body: "사파리 공유 버튼 → 홈 화면에 추가 → 그 앱에서 알림 켜기",
  },
  "ios-old": {
    title: "iOS 16.4 이상에서 알림을 받아요",
    body: "설정 → 일반 → 소프트웨어 업데이트 → 앱 다시 열기",
  },
  "in-app": {
    title: "카카오톡 안에서는 알림을 켤 수 없어요",
    body: "⋮ → 다른 브라우저로 열기 → 알림 켜기",
  },
  "no-sw": {
    title: "이 브라우저는 휴대폰 알림이 안 돼요",
    body: "안드로이드는 크롬, 아이폰은 홈 화면 앱에서 켜요",
  },
  "no-push": {
    title: "이 브라우저는 휴대폰 알림이 안 돼요",
    body: "안드로이드는 크롬, 아이폰은 홈 화면 앱에서 켜요",
  },
};

interface Props {
  variant: "inbox" | "settings" | "manager" | "team" | "hold";
  className?: string;
}

const PushOptInCard = ({ variant, className }: Props) => {
  const showGems = useShowGems();
  const { state, busy, enable, disable, test, signedIn, reward, rewardClaimable } = usePushNotifications();
  const team = variant === "team";
  const hold = variant === "hold";
  const hideKey = variant === "manager" ? HIDE_KEY_MANAGER : team ? HIDE_KEY_TEAM : hold ? HIDE_KEY_HOLD : HIDE_KEY;
  const [hidden, setHidden] = useState(() => readHidden(hideKey));

  if (!signedIn || !state) return null;

  // 관리 화면 · 대표선수단 · 홀딩 카드는 알림함 카드와 똑같이 동작한다 (켜졌거나 PC 미지원이면 숨김 · 나중에)
  const inbox = variant === "inbox" || variant === "manager" || team || hold;
  const manager = variant === "manager";
  if (inbox) {
    if (hidden) return null;
    if (state.kind === "on") return null;
    if (state.kind === "unsupported" && (state.why === "no-push" || state.why === "no-sw")) return null;
  }

  const hideForNow = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(hideKey, String(Date.now() + (team ? HIDE_DAYS_TEAM : HIDE_DAYS) * 86_400_000));
    } catch {
      /* 저장 못 해도 이번 화면에서는 접힌다 */
    }
  };

  const shell = inbox
    ? "rounded-2xl bg-card p-4 shadow-elev-1"
    : "animate-slide-up rounded-2xl border border-border bg-card p-5 shadow-elev-1";

  // 알림 켜기 보상 문구 — 회원 화면에서, 아직 받을 수 있을 때만
  const showReward = showGems && !manager && rewardClaimable && !!reward;
  // 2026-10-15: 첫 켜기 XP + 켜 둔 동안 출석할 때마다 XP (랭킹에 도움)
  const rewardText = showReward
    ? `챔피언 머니 ${reward.amount.toLocaleString("ko-KR")}${reward.xp > 0 ? ` + ${reward.xp} XP` : ""}`
    : "";

  // ── 켜짐 (설정 화면) ──
  if (state.kind === "on") {
    return (
      <section aria-label="휴대폰 알림" className={cn(shell, className)}>
        <h2 className="mb-1 text-body font-bold text-foreground">휴대폰 알림</h2>
        <p className="mb-3 text-micro text-muted-foreground">공지 · 출석 · 수업 소식이 오면 이 휴대폰으로 바로 알려 드려요.</p>
        <div className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3">
          <Check className="h-4 w-4 shrink-0 text-primary" strokeWidth={2.6} />
          <span className="text-body font-semibold text-foreground">이 기기 알림 켜짐</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={test}
            disabled={!!busy}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-secondary text-label font-bold text-foreground transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            <BellRing className="h-4 w-4" />
            {busy === "test" ? "보내는 중…" : "테스트 알림"}
          </button>
          <button
            type="button"
            onClick={disable}
            disabled={!!busy}
            className="flex h-11 items-center justify-center rounded-xl border border-border bg-card text-label font-semibold text-muted-foreground transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {busy === "disable" ? "끄는 중…" : "이 기기 알림 끄기"}
          </button>
        </div>
      </section>
    );
  }

  // ── 켤 수 없는 기기 · 막힘 ──
  if (state.kind === "unsupported" || state.kind === "denied") {
    const t =
      state.kind === "denied"
        ? { title: "휴대폰 알림이 막혀 있어요", body: deniedHelp() }
        : BLOCK_TEXT[state.why];
    const Icon = state.kind === "unsupported" && state.why === "ios-install" ? Share : Smartphone;
    return (
      <section aria-label="휴대폰 알림" className={cn(shell, className)}>
        {!inbox && <h2 className="mb-3 text-body font-bold text-foreground">휴대폰 알림</h2>}
        <div className="flex gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-body font-bold leading-snug text-foreground">{t.title}</p>
            <p className="mt-1 text-label leading-relaxed text-muted-foreground">{t.body}</p>
            {showReward && state.kind === "unsupported" && state.why === "ios-install" && (
              <p className="mt-1.5 text-label font-semibold text-primary">켜면 {rewardText}</p>
            )}
          </div>
          {/* 닫기 — 오른쪽 위 ✕ 하나 (2주 동안 접힘) */}
          {inbox && (
            <button
              type="button"
              onClick={hideForNow}
              aria-label="닫기"
              className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground active:bg-secondary"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </section>
    );
  }

  // ── 꺼짐 — 켜기 ──
  return (
    <section aria-label="휴대폰 알림 켜기" className={cn(shell, className)}>
      {!inbox && <h2 className="mb-3 text-body font-bold text-foreground">휴대폰 알림</h2>}
      <div className="flex gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <BellRing className="h-5 w-5" strokeWidth={2.2} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body font-bold leading-snug text-foreground">
            {manager
              ? "💳 결제 알림을 휴대폰으로 받기"
              : team
              ? "모임 공지를 휴대폰으로 받기"
              : hold
              ? "홀딩 승인 소식을 휴대폰으로 받기"
              : showReward
              ? `알림 켜고 ${rewardText} 받기`
              : "휴대폰으로도 알림 받기"}
          </p>
          {/* 설명은 한 줄 (2026-10-28 리디자인) */}
          <p className="mt-0.5 text-label leading-relaxed text-muted-foreground">
            {manager
              ? "앱에서 결제·취소되면 1분 안에 이 기기가 울려요. 공지 소식도 함께 와요."
              : team
              ? `합동훈련이 올라오거나 바뀌면 바로 알려 드려요${showReward ? ` · 켜면 ${rewardText}` : ""}`
              : hold
              ? `승인되면 쉬는 기간과 새 만료일을 알려 드려요${showReward ? ` · 켜면 ${rewardText}` : ""}`
              : showReward
              ? `새 기술 영상이 올라오면 바로 알려 드려요 · 출석마다 XP +${reward?.dailyXp || 3}`
              : "앱을 열지 않아도 공지 · 출석 소식을 바로 알려 드려요"}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={enable}
          disabled={!!busy}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-label font-bold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-60"
        >
          <BellRing className="h-4 w-4" />
          {busy === "enable" ? "켜는 중…" : "알림 켜기"}
        </button>
        {inbox && (
          <button
            type="button"
            onClick={hideForNow}
            className="h-11 shrink-0 rounded-xl px-3 text-label font-semibold text-muted-foreground active:bg-secondary"
          >
            나중에
          </button>
        )}
      </div>
    </section>
  );
};

export default PushOptInCard;

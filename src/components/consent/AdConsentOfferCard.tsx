/**
 * 🪙 홈 「광고 소식 받고 3,000 마일리지 받기」 카드 (2026-12-22 대표님 「추천대로 가자」 · 문서 93)
 *   대상: 이용 동의는 했지만 광고 소식을 모두 끈 회원 · 아직 감사 마일리지를 안 받은 회원(서버 reward_amount > 0).
 *   「동의하고 3,000 받기」 = 앱 알림 · 문자 · 카카오톡을 모두 켠다 · 하나만 고르려면 「받을 방법 고르기」(설정 「광고 수신」).
 *   접기 단추는 같은 크기로 나란히 — 서버가 센다: 1번째 7일 · 2번째 30일 · 3번째부터 다시 안 띄움(전자상거래법 반복간섭 예외).
 *   「광고 안내 보기」로 보내는 곳 · 시간 · 기간 · 혜택을 그 자리에서 읽는다(정보통신망법 제50조).
 *   그릴지는 홈이 먼저 정한다(useAdConsentState + showAdOffer) — 이 카드도 한 번 더 본다.
 */
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Coins } from "lucide-react";
import { toast } from "sonner";
import { useAdConsentState } from "@/hooks/useAdConsentState";
import { CONSENT_COPY, REWARD_COPY, adDetailRows, offerDismissLabel, pendingReward, showAdOffer } from "@/lib/marketingConsent";
import { CONSENT_KEY, applySavedConsent, dismissAdOffer, saveMyConsent } from "@/services/marketingConsentService";
import { cn } from "@/lib/utils";
import { ConsentDetail } from "./ConsentScreen";

const AdConsentOfferCard = ({ className }: { className?: string }) => {
  const { uid, consent } = useAdConsentState();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const [open, setOpen] = useState(false);

  if (!consent || !showAdOffer(consent)) return null;
  const reward = pendingReward(consent);

  const accept = async () => {
    if (busy) return;
    setBusy("yes");
    try {
      const next = await saveMyConsent({ push: true, sms: true, kakao: true }, "settings");
      applySavedConsent(qc, uid, next);
      if (next.rewardedNow) {
        toast.success(REWARD_COPY.toast(next.rewardAmount), { description: REWARD_COPY.toastNote });
      } else {
        toast.success(CONSENT_COPY.saved, { description: CONSENT_COPY.savedNote });
      }
    } catch {
      toast.error(CONSENT_COPY.failed);
    } finally {
      setBusy(null);
    }
  };

  const dismiss = async () => {
    if (busy) return;
    setBusy("no");
    try {
      const next = await dismissAdOffer();
      qc.setQueryData([...CONSENT_KEY, uid], next);
    } catch {
      toast.error(CONSENT_COPY.failed);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      className={cn("rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-left", className)}
      aria-label={REWARD_COPY.offerTitle(reward)}
    >
      <p className="flex items-center gap-1.5 text-body font-black text-foreground">
        <Coins className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
        <span className="break-keep">{REWARD_COPY.offerTitle(reward)}</span>
      </p>
      <p className="mt-1 break-keep text-label text-muted-foreground">{REWARD_COPY.offerBody}</p>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="mt-1.5 flex items-center gap-0.5 text-label font-bold text-muted-foreground"
      >
        {open ? "광고 안내 접기" : "광고 안내 보기"}
        <ChevronDown aria-hidden className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open && <ConsentDetail rows={adDetailRows(reward)} />}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void accept()}
          className="min-h-11 rounded-xl bg-primary px-2 text-label font-black text-primary-foreground transition-opacity disabled:opacity-40"
        >
          {busy === "yes" ? CONSENT_COPY.saving : REWARD_COPY.offerYes(reward)}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void dismiss()}
          className="min-h-11 rounded-xl border border-border bg-card px-2 text-label font-bold text-foreground transition-opacity disabled:opacity-40"
        >
          {offerDismissLabel(consent.offerDismissCount)}
        </button>
      </div>
      <button
        type="button"
        onClick={() => navigate("/settings?focus=ad-consent")}
        className="mt-2 text-label font-bold text-muted-foreground underline underline-offset-2"
      >
        {REWARD_COPY.offerPick}
      </button>
    </section>
  );
};

export default AdConsentOfferCard;

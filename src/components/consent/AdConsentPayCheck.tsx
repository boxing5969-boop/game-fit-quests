/**
 * 🪙 결제 확인 창 「(선택) 광고 소식 받고 3,000 마일리지 받기」 (2026-12-22 대표님 「추천대로 가자」 · 문서 93)
 *   비어 있는 칸 하나 — 체크하면 그 자리에서 저장(앱 알림 · 문자 · 카카오톡 받기)하고, 마일리지가 바로 들어와
 *   위 「153 마일리지 쓰기」 칸이 새 잔액을 다시 읽는다 → 이번 결제에도 쓸 수 있다.
 *   결제와는 따로다: 체크하지 않아도 결제는 그대로 · 결제 계산은 건드리지 않는다.
 *   받은 뒤에는 칸 대신 확인 한 줄(거두기는 설정 > 광고 수신). 답한 적 없거나 광고를 이미 받는 회원 · 받을 수 없는 계정은 그리지 않는다.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { useAdConsentState } from "@/hooks/useAdConsentState";
import { CONSENT_COPY, REWARD_COPY, adDetailRows, anyAd, pendingReward } from "@/lib/marketingConsent";
import { applySavedConsent, saveMyConsent } from "@/services/marketingConsentService";
import { cn } from "@/lib/utils";
import { ConsentDetail } from "./ConsentScreen";

const AdConsentPayCheck = ({ className }: { className?: string }) => {
  const { uid, consent } = useAdConsentState();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  /** 저장이 끝남 — 받은 마일리지(받지 못했으면 0) */
  const [done, setDone] = useState<number | null>(null);

  if (done !== null) {
    return (
      <p className={cn("flex items-start gap-1.5 rounded-xl bg-amber-500/10 px-3 py-2.5 text-label font-bold text-amber-700", className)} role="status">
        <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span className="break-keep">{done > 0 ? REWARD_COPY.payDone(done) : CONSENT_COPY.saved}</span>
      </p>
    );
  }
  if (!consent || !consent.answered || consent.reconfirm || anyAd(consent)) return null;
  const reward = pendingReward(consent);
  if (reward <= 0) return null;

  const agree = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await saveMyConsent({ push: true, sms: true, kakao: true }, "settings");
      applySavedConsent(qc, uid, next);
      setDone(next.rewardedNow ? next.rewardAmount : 0);
      if (next.rewardedNow) toast.success(REWARD_COPY.toast(next.rewardAmount), { description: REWARD_COPY.toastNote });
    } catch {
      toast.error(CONSENT_COPY.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={cn("rounded-xl border border-border bg-card p-3 text-left", className)} aria-label={REWARD_COPY.payLabel(reward)}>
      <div className="flex items-start gap-2.5">
        <Checkbox
          id="pay-ad-consent"
          checked={busy}
          disabled={busy}
          onCheckedChange={(v) => {
            if (v === true) void agree();
          }}
          className="mt-0.5 h-5 w-5"
        />
        <label htmlFor="pay-ad-consent" className="min-w-0 flex-1 cursor-pointer break-keep text-body font-bold text-foreground">
          {REWARD_COPY.payLabel(reward)}
        </label>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex shrink-0 items-center gap-0.5 text-label font-bold text-muted-foreground"
        >
          {open ? CONSENT_COPY.hide : CONSENT_COPY.view}
          <ChevronDown aria-hidden className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>
      <p className="ml-[1.875rem] mt-1 break-keep text-label text-muted-foreground">{REWARD_COPY.payNote}</p>
      {open && <ConsentDetail rows={adDetailRows(reward)} />}
    </section>
  );
};

export default AdConsentPayCheck;

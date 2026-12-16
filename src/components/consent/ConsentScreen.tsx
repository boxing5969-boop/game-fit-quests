/**
 * 📨 이용 동의 화면 — 필수(개인정보 수집·이용) · 선택(광고 수신: 앱 알림 · 문자 · 카카오톡) (2026-12-17 · 문서 93)
 *   선택 칸은 처음에 모두 꺼져 있다(다시 확인할 때만 지금 동의를 그대로 켜 둔다).
 *   「보기」를 누르면 그 자리에서 펼쳐 읽는다 · 개인정보처리방침 전문은 /privacy.
 *   저장은 부르는 쪽(ConsentGate)이 한다 — 이 화면은 고른 것만 넘긴다.
 */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AD_CHANNELS,
  AD_CHANNEL_LABEL,
  AD_DETAIL,
  CONSENT_COPY,
  PRIVACY_DETAIL,
  PRIVACY_POLICY_PATH,
  allChecked,
  anyAd,
  type AdChannel,
  type ConsentChoice,
} from "@/lib/marketingConsent";
import { cn } from "@/lib/utils";

const Detail = ({ rows, link }: { rows: readonly { label: string; text: string }[]; link?: boolean }) => (
  <dl className="mt-2 space-y-1.5 rounded-xl bg-muted/60 px-3.5 py-3">
    {rows.map((r) => (
      <div key={r.label} className="text-label">
        <dt className="font-bold text-foreground">{r.label}</dt>
        <dd className="break-keep text-muted-foreground">{r.text}</dd>
      </div>
    ))}
    {link && (
      <a href={PRIVACY_POLICY_PATH} className="inline-block pt-1 text-label font-bold text-primary underline underline-offset-2">
        개인정보처리방침 전문 보기
      </a>
    )}
  </dl>
);

const Tag = ({ need }: { need: boolean }) => (
  <span className={cn("mr-1.5 shrink-0 rounded-md px-1.5 py-0.5 text-micro font-black", need ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
    {need ? CONSENT_COPY.required : CONSENT_COPY.optional}
  </span>
);

interface Props {
  initial: ConsentChoice;
  reconfirm: boolean;
  busy: boolean;
  error: string | null;
  onSubmit: (c: ConsentChoice) => void;
}

const ConsentScreen = ({ initial, reconfirm, busy, error, onSubmit }: Props) => {
  const [c, setC] = useState<ConsentChoice>(initial);
  const [open, setOpen] = useState<{ privacy: boolean; ad: boolean }>({ privacy: false, ad: false });
  const setAll = (v: boolean) => setC({ privacy: v, push: v, sms: v, kakao: v });
  const setAd = (v: boolean) => setC((p) => ({ ...p, push: v, sms: v, kakao: v }));
  const toggle = (ch: AdChannel) => setC((p) => ({ ...p, [ch]: !p[ch] }));

  const row = "flex items-start gap-3";
  const viewBtn = (k: "privacy" | "ad") => (
    <button
      type="button"
      onClick={() => setOpen((o) => ({ ...o, [k]: !o[k] }))}
      aria-expanded={open[k]}
      className="flex shrink-0 items-center gap-0.5 text-label font-bold text-muted-foreground"
    >
      {open[k] ? CONSENT_COPY.hide : CONSENT_COPY.view}
      <ChevronDown aria-hidden className={cn("h-3.5 w-3.5 transition-transform", open[k] && "rotate-180")} />
    </button>
  );

  return (
    <main className="fixed inset-0 z-[60] flex flex-col bg-background" aria-labelledby="consent-title">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 pt-[max(2rem,env(safe-area-inset-top))]">
        <p className="text-label font-black tracking-wide text-primary">MY BOXER 153</p>
        <h1 id="consent-title" className="mt-1 text-title text-foreground">{CONSENT_COPY.title}</h1>
        <p className="mt-1 break-keep text-body text-muted-foreground">{reconfirm ? CONSENT_COPY.reconfirmSub : CONSENT_COPY.sub}</p>

        <label className={cn(row, "mt-6 cursor-pointer rounded-2xl border border-border bg-card px-4 py-3.5")}>
          <Checkbox checked={allChecked(c)} onCheckedChange={(v) => setAll(v === true)} className="mt-0.5 h-5 w-5" aria-label={CONSENT_COPY.all} />
          <span className="min-w-0">
            <span className="block text-body font-bold text-foreground">{CONSENT_COPY.all}</span>
            <span className="block text-label text-muted-foreground">{CONSENT_COPY.allNote}</span>
          </span>
        </label>

        <div className="mt-3 space-y-4 px-1">
          <div>
            <div className={row}>
              <Checkbox
                id="consent-privacy"
                checked={c.privacy}
                onCheckedChange={(v) => setC((p) => ({ ...p, privacy: v === true }))}
                className="mt-0.5 h-5 w-5"
              />
              <label htmlFor="consent-privacy" className="flex min-w-0 flex-1 cursor-pointer items-start text-body text-foreground">
                <Tag need />
                <span className="break-keep">{CONSENT_COPY.privacy}</span>
              </label>
              {viewBtn("privacy")}
            </div>
            {open.privacy && <Detail rows={PRIVACY_DETAIL} link />}
          </div>

          <div>
            <div className={row}>
              <Checkbox id="consent-ad" checked={anyAd(c)} onCheckedChange={(v) => setAd(v === true)} className="mt-0.5 h-5 w-5" />
              <label htmlFor="consent-ad" className="flex min-w-0 flex-1 cursor-pointer items-start text-body text-foreground">
                <Tag need={false} />
                <span className="break-keep">{CONSENT_COPY.ad}</span>
              </label>
              {viewBtn("ad")}
            </div>
            <p className="ml-8 mt-2 text-label text-muted-foreground">{CONSENT_COPY.adHow}</p>
            <div className="ml-8 mt-1.5 flex flex-wrap gap-2" role="group" aria-label={CONSENT_COPY.adHow}>
              {AD_CHANNELS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  aria-pressed={c[ch]}
                  onClick={() => toggle(ch)}
                  className={cn(
                    "min-h-10 rounded-full border px-4 text-label font-bold transition-colors",
                    c[ch] ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground",
                  )}
                >
                  {AD_CHANNEL_LABEL[ch]}
                </button>
              ))}
            </div>
            {c.kakao && <p className="ml-8 mt-2 break-keep text-label text-muted-foreground">{CONSENT_COPY.kakaoNote}</p>}
            {open.ad && <Detail rows={AD_DETAIL} />}
          </div>
        </div>

        <p className="mt-6 break-keep text-label text-muted-foreground">{CONSENT_COPY.note}</p>
      </div>

      <div className="shrink-0 border-t border-border bg-background px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {error && (
          <p role="alert" className="mb-2 text-label font-bold text-destructive">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={!c.privacy || busy}
          onClick={() => onSubmit(c)}
          className="min-h-12 w-full rounded-2xl bg-primary text-body font-black text-primary-foreground transition-opacity disabled:opacity-40"
        >
          {busy ? CONSENT_COPY.saving : c.privacy ? CONSENT_COPY.submit : CONSENT_COPY.needRequired}
        </button>
      </div>
    </main>
  );
};

export default ConsentScreen;

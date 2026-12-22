/**
 * 📨 이용 동의 화면 — 필수(개인정보 수집·이용) · 선택(광고 수신: 앱 알림 · 문자 · 카카오톡) (2026-12-17 · 문서 93)
 *   선택 칸은 처음에 모두 꺼져 있다(다시 확인할 때만 지금 동의를 그대로 켜 둔다).
 *   「보기」를 누르면 그 자리에서 펼쳐 읽는다 · 개인정보처리방침 전문은 /privacy.
 *   저장은 부르는 쪽(ConsentGate)이 한다 — 이 화면은 고른 것만 넘긴다.
 *   아래 단추 둘은 같은 크기 (2026-12-22 동의 감사 마일리지 · 억지 동의 없이):
 *     「전체 동의하고 3,000 마일리지 받기」 · 「필수만 동의하고 시작하기」(광고 칸을 골랐으면 「고른 내용으로 동의하고 시작하기」).
 *     두 단추 모두 누르는 것이 필수 항목 동의 — 단추 글에 「동의」가 들어 있다.
 */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AD_CHANNELS,
  AD_CHANNEL_LABEL,
  CONSENT_COPY,
  PRIVACY_DETAIL,
  PRIVACY_POLICY_PATH,
  REWARD_COPY,
  adDetailRows,
  allChecked,
  anyAd,
  type AdChannel,
  type ConsentChoice,
} from "@/lib/marketingConsent";
import { cn } from "@/lib/utils";

/** 「보기」 펼친 내용 — 홈 권유 카드 · 결제 창 선택 칸도 같이 쓴다 */
export const ConsentDetail = ({ rows, link }: { rows: readonly { label: string; text: string }[]; link?: boolean }) => (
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
  /** 지금 동의하면 받을 마일리지 — 0 이면 혜택 글을 그리지 않는다 */
  reward?: number;
}

const ConsentScreen = ({ initial, reconfirm, busy, error, onSubmit, reward = 0 }: Props) => {
  const [c, setC] = useState<ConsentChoice>(initial);
  const submitWith = (next: ConsentChoice) => {
    setC(next);
    onSubmit(next);
  };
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
            {open.privacy && <ConsentDetail rows={PRIVACY_DETAIL} link />}
          </div>

          <div>
            <div className={row}>
              <Checkbox id="consent-ad" checked={anyAd(c)} onCheckedChange={(v) => setAd(v === true)} className="mt-0.5 h-5 w-5" />
              <label htmlFor="consent-ad" className="flex min-w-0 flex-1 cursor-pointer items-start text-body text-foreground">
                <Tag need={false} />
                <span className="break-keep">{CONSENT_COPY.ad}</span>
                {reward > 0 && (
                  <span className="ml-1.5 shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-micro font-black text-amber-700">{REWARD_COPY.chip(reward)}</span>
                )}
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
            {reward > 0 && <p className="ml-8 mt-2 break-keep text-label font-bold text-amber-700">{REWARD_COPY.note(reward)}</p>}
            {open.ad && <ConsentDetail rows={adDetailRows(reward)} />}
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
        <div className="grid gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => submitWith({ privacy: true, push: true, sms: true, kakao: true })}
            className="min-h-12 w-full rounded-2xl bg-primary px-3 text-body font-black text-primary-foreground transition-opacity disabled:opacity-40"
          >
            {busy ? CONSENT_COPY.saving : reward > 0 ? REWARD_COPY.allSubmit(reward) : CONSENT_COPY.allSubmit}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => submitWith({ ...c, privacy: true })}
            className="min-h-12 w-full rounded-2xl border border-border bg-card px-3 text-body font-bold text-foreground transition-opacity disabled:opacity-40"
          >
            {anyAd(c) ? CONSENT_COPY.picked : CONSENT_COPY.requiredOnly}
          </button>
        </div>
      </div>
    </main>
  );
};

export default ConsentScreen;

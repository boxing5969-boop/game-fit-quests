/**
 * 🎥 훈련 영상 촬영 동의 — 「동의하고 찍기」 한 번 (2026-12-22 대표님 「동의 없어도 될것같은데」 → 「그렇게하자」 · 문서 64)
 *
 *   전에는 긴 스파링 안전 동의서 안에 영상 동의가 있어 대부분의 회원이 못 찍었다. 영상 동의만 떼어 처음 한 번 누르게 한다.
 *   스파링 안전 동의서(건강 · 부상)는 그대로 따로. 만 18세 미만은 보호자와 함께 쓰는 그 동의서로만(서버 sparvid_film_set 도 막음).
 *   글(FILM_POINTS)을 바꾸면 서버 terms 판(fc1)도 올린다.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Video } from "lucide-react";
import { toast } from "sonner";
import { useModalDismiss } from "@/hooks/useModalDismiss";
import { FILM_POINTS } from "@/lib/sparringVideo";
import { setFilmConsent } from "@/services/sparringVideoService";

/** 무엇을 · 누가 보나 · 언제까지 · 안 해도 되나 — 짧게 네 줄 */
export const FilmPoints = () => (
  <ul className="space-y-1.5">
    {FILM_POINTS.map((t) => (
      <li key={t} className="flex gap-2 text-label leading-relaxed text-foreground">
        <span className="mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
        {t}
      </li>
    ))}
  </ul>
);

export const AdultCheck = ({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex min-h-[44px] items-center gap-2 text-label font-bold text-foreground">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 accent-primary" />
    만 18세 이상이에요
  </label>
);

const FilmConsentSheet = ({
  needAdult,
  actionLabel,
  onClose,
  onAgreed,
}: {
  /** 생년월일이 없는 회원 — 만 18세 이상인지 묻는다 */
  needAdult: boolean;
  actionLabel: string;
  onClose: () => void;
  onAgreed: () => void;
}) => {
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  // 저장하는 동안은 닫지 않는다 — 「안 할래요」로 닫혀도 저장이 끝나면 촬영이 시작되던 것 (2026-12-28 검수)
  const busyRef = useRef(false);
  const goneRef = useRef(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    goneRef.current = false;
    return () => {
      goneRef.current = true;
    };
  }, []);
  const close = () => {
    if (!busyRef.current) onClose();
  };
  useModalDismiss(true, close, { back: true });
  const agree = async () => {
    if (busy || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    // 통신이 멈추면 갇히지 않게 15초 뒤에는 닫을 수 있다(닫힌 뒤 답이 와도 촬영은 시작하지 않는다)
    const unlock = window.setTimeout(() => {
      busyRef.current = false;
      if (!goneRef.current) setSlow(true);
    }, 15_000);
    try {
      await setFilmConsent(true, adult);
      if (!goneRef.current) onAgreed();
    } catch (e) {
      toast.error((e as Error).message);
      busyRef.current = false;
      setBusy(false);
      setSlow(false);
    } finally {
      window.clearTimeout(unlock);
    }
  };
  return createPortal(
    <div className="fixed inset-0 z-[130] flex items-end bg-black/50" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="영상 촬영 동의"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-5"
      >
        <p className="flex items-center gap-2 text-heading text-foreground">
          <Video className="h-5 w-5 shrink-0 text-primary" aria-hidden /> 처음 한 번만 물어볼게요
        </p>
        <div className="mt-3">
          <FilmPoints />
        </div>
        {needAdult && (
          <div className="mt-2">
            <AdultCheck checked={adult} onChange={setAdult} />
          </div>
        )}
        <button
          type="button"
          onClick={() => void agree()}
          disabled={busy || (needAdult && !adult)}
          className="mt-4 h-14 w-full rounded-2xl bg-primary text-heading text-primary-foreground active:scale-[0.99] disabled:opacity-40"
        >
          {busy ? "잠깐만요…" : actionLabel}
        </button>
        <button type="button" onClick={close} disabled={busy && !slow} className="mt-1 h-11 w-full text-label font-bold text-muted-foreground disabled:opacity-40">
          안 할래요
        </button>
      </div>
    </div>,
    document.body,
  );
};

export default FilmConsentSheet;

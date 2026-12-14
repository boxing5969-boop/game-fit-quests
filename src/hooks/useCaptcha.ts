import { useCallback, useEffect, useRef, useState } from "react";
import { CAPTCHA_WAIT_MS, CaptchaSlot, captchaSiteKey, loadTurnstile, type TurnstileApi } from "@/lib/captcha";

/**
 * 로그인 · 가입 화면의 사람 확인(Cloudflare Turnstile) — 설명은 src/lib/captcha.ts · 문서 90.
 *
 *   const captcha = useCaptcha();
 *   {captcha.on && <div ref={captcha.ref} style={captcha.needsTap ? undefined : { marginTop: 0 }} />}
 *                                        보통은 안 보이고(높이 0 · 위 간격 0), 확인이 필요할 때만 체크 칸이 뜬다
 *   const captchaToken = await captcha.take();
 *   await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
 *
 * 사이트 키가 없거나 active=false 면 아무것도 그리지 않고 take() 는 바로 undefined(지금과 똑같이 동작).
 * 칸이 화면에 붙을 때 위젯을 만들고 떨어질 때 지운다(ref 콜백) — 접혔다 펼쳐지는 칸에도 그대로 쓴다.
 */
export function useCaptcha(active = true) {
  const siteKey = captchaSiteKey();
  const on = active && siteKey !== "";
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  /** 체크 칸을 눌러야 하는 확인이 떠 있다(그동안만 칸이 자리를 차지한다) */
  const [needsTap, setNeedsTap] = useState(false);
  const slotRef = useRef<CaptchaSlot | null>(null);

  useEffect(() => {
    if (!on || !el) return;
    let gone = false;
    let api: TurnstileApi | null = null;
    let widgetId: string | null | undefined;
    const slot = new CaptchaSlot(() => {
      try {
        if (api && widgetId) api.reset(widgetId);
      } catch {
        /* 위젯이 이미 내려갔다 */
      }
    });
    slotRef.current = slot;
    void loadTurnstile().then((t) => {
      if (gone) return;
      if (!t) {
        // 스크립트를 못 받았다(통신 · 차단) — 기다리지 않고 토큰 없이 보낸다
        slot.close();
        return;
      }
      api = t;
      try {
        widgetId = t.render(el, {
          sitekey: siteKey,
          theme: "light",
          language: "ko",
          appearance: "interaction-only",
          size: "flexible",
          retry: "auto",
          "refresh-expired": "auto",
          callback: (token) => slot.put(token),
          // 체크 칸이 떴다 — 그동안 로그인 · 가입은 사람이 누를 시간만큼 기다린다
          "before-interactive-callback": () => {
            setNeedsTap(true);
            slot.setInteractive(true);
          },
          "after-interactive-callback": () => {
            setNeedsTap(false);
            slot.setInteractive(false);
          },
          "expired-callback": () => slot.clear(),
          "error-callback": () => {
            slot.clear();
            return true;
          },
        });
      } catch {
        slot.close();
      }
    });
    return () => {
      gone = true;
      setNeedsTap(false);
      slot.close();
      if (slotRef.current === slot) slotRef.current = null;
      try {
        if (api && widgetId) api.remove(widgetId);
      } catch {
        /* noop */
      }
    };
  }, [on, el, siteKey]);

  /** 로그인 · 가입 직전에 부른다 — 한 번 쓸 토큰(없으면 undefined) */
  const take = useCallback(async (): Promise<string | undefined> => {
    const slot = slotRef.current;
    if (!on || !slot) return undefined;
    return slot.take(CAPTCHA_WAIT_MS);
  }, [on]);

  return { ref: setEl, take, on, needsTap };
}

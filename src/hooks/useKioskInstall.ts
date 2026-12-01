/**
 * 「153 얼굴출석」 앱 설치 · 화면 켜 두기 (2026-11-30 대표님 「앱으로 설치해서 패드나 스마트폰에서 사용할수있도록 만들자」).
 *   계산은 lib/kioskInstall.ts. 설치 창(beforeinstallprompt)은 index.html 이 /face-kiosk 에서 먼저 잡아
 *   window.__kioskInstallPrompt 에 둔다 — 키오스크 화면이 늦게 떠도 놓치지 않게.
 */
import { useCallback, useEffect, useState } from "react";
import { installKindOf, isIosUa, isSamsungInternetUa, isStandaloneDisplay, type KioskInstallKind } from "@/lib/kioskInstall";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
type WinWithPrompt = Window & { __kioskInstallPrompt?: InstallPromptEvent | null };

export function useKioskInstall(): { kind: KioskInstallKind; install: () => Promise<boolean> } {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(() =>
    typeof window === "undefined" ? null : (window as WinWithPrompt).__kioskInstallPrompt ?? null,
  );
  const [standalone, setStandalone] = useState(isStandaloneDisplay);

  useEffect(() => {
    const w = window as WinWithPrompt;
    const onBefore = (e: Event) => {
      e.preventDefault(); // 브라우저 기본 띠 대신 우리 단추로
      w.__kioskInstallPrompt = e as InstallPromptEvent;
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => {
      w.__kioskInstallPrompt = null;
      setPrompt(null);
      setStandalone(true);
    };
    window.addEventListener("beforeinstallprompt", onBefore);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBefore);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!prompt) return false;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      // 설치 창은 한 번만 쓸 수 있다
      (window as WinWithPrompt).__kioskInstallPrompt = null;
      setPrompt(null);
      return choice.outcome === "accepted";
    } catch {
      // 창이 안 뜨면(삼성 인터넷 등) 그 설치 창은 버린다 — 단추 대신 주소창 · 메뉴 안내가 보이게(2026-12-01)
      (window as WinWithPrompt).__kioskInstallPrompt = null;
      setPrompt(null);
      return false;
    }
  }, [prompt]);

  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const ios = typeof navigator !== "undefined" && isIosUa(ua, navigator.maxTouchPoints ?? 0);
  return { kind: installKindOf({ standalone, canPrompt: !!prompt, ios, samsung: isSamsungInternetUa(ua) }), install };
}

/** 키오스크 화면이 꺼지지 않게(화면 깨우기 잠금) — 다른 앱 · 잠금에서 돌아오면 다시 잡는다. 안 되는 기기는 그냥 둔다 */
export function useScreenWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || typeof document === "undefined") return;
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    const wl = nav.wakeLock;
    if (!wl) return;
    let lock: Sentinel | null = null;
    let stopped = false;
    const grab = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const l = await wl.request("screen");
        if (stopped) void l.release().catch(() => undefined);
        else lock = l;
      } catch {
        // 배터리 절약 모드 등 — 그냥 둔다
      }
    };
    const onVis = () => {
      if (document.visibilityState === "visible") void grab();
    };
    void grab();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVis);
      if (lock) void lock.release().catch(() => undefined);
    };
  }, [active]);
}

/**
 * 📱 153 확언 위젯 연결 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 2단계 아이폰)
 *   아이폰 앱(Capacitor)의 AffirmWidget 플러그인(ios-app/ios/App/App/SceneDelegate.swift)에 위젯 열쇠 · 서버 주소 · 공개 키를 넘기면
 *   잠금화면 · 홈 위젯(ios-app/ios/App/AffirmWidget)이 DB affirm_widget 을 불러 오늘의 확언을 보여 준다.
 *   웹 · 안드로이드 · 위젯이 없는 옛 아이폰 앱은 아무것도 하지 않는다. 아이폰 앱 코드는 따로 받는 조각(affirmWidgetNative)에만.
 *   아이폰 앱은 App Store 출시 전 — TestFlight 로 먼저 쓴다(대표님 12/6 「출시 없이 사용하다가 나중에 정식 출시」).
 *   3단계 안드로이드(구글 플레이 앱 · 대표님 12/6 「알림창 고정 + 홈 위젯」): 앱(android-app/ AffirmSetupActivity)에
 *   intent://affirm/setup?t=열쇠&k=공개키 로 넘긴다 — 알림창에 늘 떠 있는 확언 + 홈 위젯이 한 시간마다 DB affirm_widget 을 부른다.
 */
import { supabase } from "@/integrations/supabase/client";
import { ANDROID_APP_PACKAGE, PLAY_STORE_URL } from "@/lib/androidApp";
import { isIosApp } from "@/lib/iosApp";

export type AffirmWidgetSync = "ok" | "unsupported" | "error";

let synced: Promise<AffirmWidgetSync> | null = null;

/** 위젯에 열쇠 넘기기 — 앱을 켠 동안 한 번(실패하면 다음에 다시) */
export function syncAffirmWidget(force = false): Promise<AffirmWidgetSync> {
  if (!isIosApp()) return Promise.resolve("unsupported");
  if (synced && !force) return synced;
  synced = import("./affirmWidgetNative")
    .then((m) => m.syncNative())
    .catch((): AffirmWidgetSync => "error")
    .then((r) => {
      if (r === "error") synced = null;
      return r;
    });
  return synced;
}

/** 확언 · 설정 · 테마가 바뀌면 위젯을 새로 그린다 */
export function reloadAffirmWidget(): void {
  if (!isIosApp()) return;
  void import("./affirmWidgetNative").then((m) => m.reloadNative()).catch(() => undefined);
}

/** 로그아웃 — 이 기기 위젯의 열쇠를 지운다(다음 사람에게 앞사람 확언이 보이지 않게) */
export async function clearAffirmWidget(): Promise<void> {
  if (!isIosApp()) return;
  synced = null;
  await import("./affirmWidgetNative").then((m) => m.clearNative()).catch(() => undefined);
}

/** 위젯 열쇠 받기(없으면 만들기 · 로그인 필요) */
export async function getAffirmWidgetToken(): Promise<string | null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any).rpc("affirm_widget_key");
    return !error && typeof data === "string" && /^[0-9a-f]{32}$/.test(data) ? data : null;
  } catch {
    return null;
  }
}

/**
 * 안드로이드 앱에 열쇠를 넘기는 주소 — 앱이 없거나 옛 판이면 구글 플레이(업데이트)로.
 *   켜기 myboxer153://affirm/setup?t=…&k=… · 끄기 myboxer153://affirm/off
 */
export function androidAffirmIntent(o: { token: string; key: string } | "off"): string {
  const path = o === "off" ? "off" : `setup?t=${encodeURIComponent(o.token)}&k=${encodeURIComponent(o.key)}`;
  const fallback = encodeURIComponent(PLAY_STORE_URL);
  return `intent://affirm/${path}#Intent;scheme=myboxer153;package=${ANDROID_APP_PACKAGE};S.browser_fallback_url=${fallback};end`;
}

/**
 * 안드로이드 「알림창 확언」 카드를 보여 줄지 — 새 앱(2.0.0 · 버전 코드 2026120601)이 구글 플레이에 올라간 뒤 true 로.
 * 옛 앱에서 누르면 구글 플레이(업데이트 없음)로만 가서 헷갈리니 그 전엔 숨긴다. 미리 보려면 주소에 ?affirmAndroid=1.
 */
export const ANDROID_AFFIRM_READY = false;
export function showAndroidAffirm(search = typeof location === "undefined" ? "" : location.search): boolean {
  return ANDROID_AFFIRM_READY || /[?&]affirmAndroid=1\b/.test(search);
}

export const affirmPublishableKey = (): string => (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? "";

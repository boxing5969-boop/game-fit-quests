/**
 * 📱 153 확언 위젯 연결 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 2단계 아이폰)
 *   아이폰 앱(Capacitor)의 AffirmWidget 플러그인(ios-app/ios/App/App/SceneDelegate.swift)에 위젯 열쇠 · 서버 주소 · 공개 키를 넘기면
 *   잠금화면 · 홈 위젯(ios-app/ios/App/AffirmWidget)이 DB affirm_widget 을 불러 오늘의 확언을 보여 준다.
 *   웹 · 안드로이드 · 위젯이 없는 옛 아이폰 앱은 아무것도 하지 않는다. 아이폰 앱 코드는 따로 받는 조각(affirmWidgetNative)에만.
 *   아이폰 앱은 App Store 출시 전 — TestFlight 로 먼저 쓴다(대표님 12/6 「출시 없이 사용하다가 나중에 정식 출시」).
 */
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

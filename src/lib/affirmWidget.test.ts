import { describe, expect, it, vi } from "vitest";

let ios = false;
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/iosApp", () => ({ isIosApp: () => ios }));
const syncNative = vi.fn(async () => "ok" as const);
const reloadNative = vi.fn(async () => undefined);
vi.mock("./affirmWidgetNative", () => ({ syncNative, reloadNative, clearNative: vi.fn(async () => undefined) }));

import { androidAffirmIntent, reloadAffirmWidget, showAndroidAffirm, syncAffirmWidget } from "./affirmWidget";

describe("확언 위젯 연결 (2026-12-06 · 아이폰 앱만)", () => {
  it("웹 · 안드로이드는 아무것도 안 한다", async () => {
    ios = false;
    expect(await syncAffirmWidget()).toBe("unsupported");
    reloadAffirmWidget();
    expect(syncNative).not.toHaveBeenCalled();
  });

  it("아이폰 앱은 한 번만 넘기고 · 다시 하기는 force", async () => {
    ios = true;
    expect(await syncAffirmWidget()).toBe("ok");
    expect(await syncAffirmWidget()).toBe("ok");
    expect(syncNative).toHaveBeenCalledTimes(1);
    await syncAffirmWidget(true);
    expect(syncNative).toHaveBeenCalledTimes(2);
  });

  it("안드로이드 앱 주소 — 켜기 · 끄기 · 옛 판은 구글 플레이", () => {
    const on = androidAffirmIntent({ token: "a".repeat(32), key: "sb_publishable_x" });
    expect(on.startsWith("intent://affirm/setup?t=" + "a".repeat(32) + "&k=sb_publishable_x#Intent;scheme=myboxer153;package=kr.boxing153.myboxer;")).toBe(true);
    expect(on).toContain("S.browser_fallback_url=https%3A%2F%2Fplay.google.com");
    expect(androidAffirmIntent("off").startsWith("intent://affirm/off#Intent;scheme=myboxer153;")).toBe(true);
    // 새 앱이 플레이에 올라가기 전엔 숨김 · ?affirmAndroid=1 로 미리 보기
    expect(showAndroidAffirm("")).toBe(false);
    expect(showAndroidAffirm("?affirm=1&affirmAndroid=1")).toBe(true);
  });
});

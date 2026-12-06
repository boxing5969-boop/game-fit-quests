import { describe, expect, it, vi } from "vitest";

let ios = false;
vi.mock("@/lib/iosApp", () => ({ isIosApp: () => ios }));
const syncNative = vi.fn(async () => "ok" as const);
const reloadNative = vi.fn(async () => undefined);
vi.mock("./affirmWidgetNative", () => ({ syncNative, reloadNative, clearNative: vi.fn(async () => undefined) }));

import { reloadAffirmWidget, syncAffirmWidget } from "./affirmWidget";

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
});

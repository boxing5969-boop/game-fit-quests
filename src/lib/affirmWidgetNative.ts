/**
 * 📱 153 확언 위젯 — 아이폰 앱 쪽 (lib/affirmWidget 이 아이폰 앱에서만 불러온다 · 2026-12-06)
 *   플러그인 AffirmWidget(SceneDelegate.swift) — setup(열쇠 · 주소 · 공개 키 → 공유 키체인 + 위젯 새로 그리기) · reload · clear · status.
 *   위젯이 없는 옛 앱은 UNIMPLEMENTED → "unsupported"(열쇠를 만들지 않는다).
 */
import { registerPlugin } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import type { AffirmWidgetSync } from "./affirmWidget";

interface AffirmWidgetPlugin {
  setup(o: { token: string; url: string; key: string }): Promise<{ ok: boolean }>;
  reload(): Promise<void>;
  clear(): Promise<void>;
  status(): Promise<{ hasToken: boolean }>;
}

const Widget = registerPlugin<AffirmWidgetPlugin>("AffirmWidget");

const unimplemented = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null;
  return x?.code === "UNIMPLEMENTED" || /not implemented|unimplemented/i.test(String(x?.message ?? ""));
};

export async function syncNative(): Promise<AffirmWidgetSync> {
  try {
    await Widget.status();
  } catch (e) {
    return unimplemented(e) ? "unsupported" : "error";
  }
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!url || !key) return "error";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc("affirm_widget_key");
  if (error || typeof data !== "string") return "error";
  try {
    const r = await Widget.setup({ token: data, url, key });
    return r?.ok ? "ok" : "error";
  } catch (e) {
    return unimplemented(e) ? "unsupported" : "error";
  }
}

export async function reloadNative(): Promise<void> {
  await Widget.reload().catch(() => undefined);
}

export async function clearNative(): Promise<void> {
  await Widget.clear().catch(() => undefined);
}

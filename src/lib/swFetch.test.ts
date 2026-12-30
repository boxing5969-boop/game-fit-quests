/**
 * public/sw.js — 요청 처리기 규칙 (2026-12-30 · 문서 96 「7단계」)
 *   · 아이폰(사파리 엔진)은 처리기가 비어 있어도 달려 있기만 하면 앱을 켤 때마다 화면 파일을 전부 새로 받는다 → 달지 않는다
 *   · 크롬 계열은 「홈 화면에 추가」 안내 때문에 빈 처리기를 둔다 — 요청을 가로채지(respondWith) 않는다
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = readFileSync(resolve(__dirname, "../../public/sw.js"), "utf8");

/** 그 휴대폰에서 서비스워커가 다는 처리기들 */
function handlers(userAgent: string) {
  const on = new Map<string, (e: unknown) => unknown>();
  const self = {
    navigator: { userAgent },
    addEventListener: (type: string, fn: (e: unknown) => unknown) => void on.set(type, fn),
    skipWaiting: () => undefined,
    clients: {},
    registration: {},
  };
  new Function("self", "caches", SRC)(self, {});
  return on;
}

const IPHONE = {
  사파리: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1",
  "홈 화면 앱": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  크롬: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1",
};
const ANDROID = {
  크롬: "Mozilla/5.0 (Linux; Android 16; SM-S931N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
  "삼성 인터넷": "Mozilla/5.0 (Linux; Android 16; SAMSUNG SM-S931N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36",
};

describe("sw.js 요청 처리기", () => {
  it.each(Object.entries(IPHONE))("아이폰 %s — 요청 처리기를 달지 않는다", (_name, ua) => {
    const on = handlers(ua);
    expect(on.has("fetch")).toBe(false);
    expect([...on.keys()]).toEqual(expect.arrayContaining(["install", "activate", "push", "notificationclick"]));
  });

  it.each(Object.entries(ANDROID))("안드로이드 %s — 비어 있는 처리기를 둔다", (_name, ua) => {
    const on = handlers(ua);
    expect(on.has("fetch")).toBe(true);
    let answered = false;
    on.get("fetch")?.({ request: {}, respondWith: () => { answered = true; } });
    expect(answered).toBe(false);
    expect([...on.keys()]).toEqual(expect.arrayContaining(["install", "activate", "push", "notificationclick"]));
  });
});

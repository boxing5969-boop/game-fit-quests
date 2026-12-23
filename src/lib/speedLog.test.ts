import { describe, expect, it } from "vitest";
import { collect, deviceOf } from "./speedLog";

describe("회원 폰 속도 기록 (2026-12-23)", () => {
  it("기기를 폰 · 태블릿 · PC 로 나눈다", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148")).toEqual({ device: "phone", os: "ios" });
    expect(deviceOf("Mozilla/5.0 (Linux; Android 15; SM-S921N) Mobile Safari/537.36")).toEqual({ device: "phone", os: "android" });
    expect(deviceOf("Mozilla/5.0 (Linux; Android 14; SM-X810) Safari/537.36")).toEqual({ device: "tablet", os: "android" });
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0")).toEqual({ device: "pc", os: "other" });
  });

  it("홈 표시 뒤 3초 안에 시작한 DB 요청만 센다 · 주소는 남기지 않는다", () => {
    const marks: Record<string, { startTime: number }[]> = { "mb153:app": [{ startTime: 300.4 }], "mb153:home": [{ startTime: 640 }] };
    const res = [
      { name: "https://x.supabase.co/rest/v1/profiles?id=eq.1", startTime: 350, responseEnd: 420 },
      { name: "https://x.supabase.co/functions/v1/os-app-content", startTime: 700, responseEnd: 1300 },
      { name: "https://x.supabase.co/rest/v1/rpc/late", startTime: 5000, responseEnd: 5100 },
      { name: "https://myboxer153.com/assets/a.js", startTime: 100, responseEnd: 9000 },
    ];
    const perf = {
      getEntriesByName: (n: string) => marks[n] ?? [],
      getEntriesByType: () => res,
    } as unknown as Performance;
    expect(collect(perf)).toEqual({ app_ms: 300, home_ms: 640, db_ms: 1300, db_n: 2 });
  });
});

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { spaRules } from "../../scripts/spa-rules";

describe("spaRules — 화면 주소를 _redirects 로", () => {
  const rules = spaRules(readFileSync("src/App.tsx", "utf8"));
  it("홈 · 값이 들어가는 주소가 있다", () => {
    expect(rules).toContain("/home   /   200");
    expect(rules).toContain("/inquiries/*   /   200");
    expect(rules).toContain("/tv/*   /   200");
  });
  it("화면 파일 · 전체를 잡는 줄은 없다", () => {
    expect(rules.some((r) => r.startsWith("/*") || r.startsWith("/assets"))).toBe(false);
  });
  it("* 주소와 같은 이름의 public 폴더가 없다 — 있으면 그 안의 그림이 HTML 로 온다", () => {
    const clash = rules.filter((x) => x.includes("/*")).map((x) => x.split("/*")[0]).filter((d) => existsSync(`public${d}`));
    expect(clash).toEqual([]);
  });
  it("화면 주소를 못 찾으면 빌드를 멈춘다", () => {
    expect(() => spaRules("<Route />")).toThrow();
  });
});

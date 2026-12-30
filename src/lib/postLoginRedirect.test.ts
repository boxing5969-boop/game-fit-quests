import { beforeEach, describe, expect, it } from "vitest";
import { clearPostLoginPath, peekPostLoginPath, rememberPostLoginPath } from "./postLoginRedirect";

// 로그인 뒤 원래 가려던 곳 — 허용 목록 밖은 적지도 읽지도 않는다(열린 리다이렉트 방지)
describe("로그인 뒤 원래 가려던 곳", () => {
  beforeEach(() => sessionStorage.clear());

  it("받은 설문함 — 153OS 낮은 점수 문자의 「결과 보기」 링크로 돌아온다 (2026-12-22)", () => {
    rememberPostLoginPath("/survey?inbox=1&tab=workout");
    expect(peekPostLoginPath()).toBe("/survey?inbox=1&tab=workout");
    // 읽기만 한다 — 도착한 화면(SurveyPage)이 지운다
    expect(peekPostLoginPath()).toBe("/survey?inbox=1&tab=workout");
    clearPostLoginPath();
    expect(peekPostLoginPath()).toBeNull();

    for (const p of ["/survey?inbox=1", "/survey?inbox=1&tab=voice"]) {
      sessionStorage.clear();
      rememberPostLoginPath(p);
      expect(peekPostLoginPath()).toBe(p);
    }
  });

  it("수강권 화면 — TV 의 「다음 수강권 보기」 QR · 결제하고 돌아온 창 (2026-12-31)", () => {
    for (const p of ["/membership", "/membership?paid=1", "/membership?buy=1", "/membership?cat=rental"]) {
      sessionStorage.clear();
      rememberPostLoginPath(p);
      expect(peekPostLoginPath()).toBe(p);
    }
  });

  it("허용 밖 주소는 적지 않는다", () => {
    for (const p of [
      "/survey",
      "/survey?inbox=1&tab=other",
      "/survey?inbox=1&tab=workout&next=//evil.example",
      "/survey?tab=workout&inbox=1",
      "//evil.example/survey?inbox=1",
      "/home",
      "/membership?next=//evil.example",
      "/membership?paid=1&x=1",
      "/membership/x",
    ]) {
      sessionStorage.clear();
      rememberPostLoginPath(p);
      expect(peekPostLoginPath()).toBeNull();
    }
  });

  it("예전 허용 주소(QR 출석 · 보호자 연결)는 그대로", () => {
    rememberPostLoginPath("/qr-checkin?b=x&t=y");
    expect(peekPostLoginPath()).toBe("/qr-checkin?b=x&t=y");
    sessionStorage.clear();
    rememberPostLoginPath("/guardian/join?self=1");
    expect(peekPostLoginPath()).toBe("/guardian/join?self=1");
  });
});

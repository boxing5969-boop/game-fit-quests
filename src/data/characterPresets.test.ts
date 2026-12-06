import { describe, expect, it } from "vitest";
import { PREBUILT_CHARACTERS } from "@/data/characterPresets";

// 2026-12-06 대표님 「추천대로 진행」 — 캐릭터 업그레이드 보고서 「지켜야 할 것」:
//   실존 인물을 떠올리게 하는 이름 · 회원 화면에 쓰지 않기로 한 '국가대표' · 겹치는 이름을 다시 넣지 않게 지킨다.
describe("복서 프리셋 이름", () => {
  it("이름이 겹치지 않는다", () => {
    const labels = PREBUILT_CHARACTERS.map((c) => c.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("실존 복서 · '국가대표'를 떠올리게 하는 이름이 없다", () => {
    const banned = ["알리", "타이슨", "마이크", "파퀴아오", "메이웨더", "카넬로", "국가대표"];
    for (const c of PREBUILT_CHARACTERS) {
      for (const word of banned) expect(c.label.includes(word), `${c.style} ${c.label}`).toBe(false);
    }
  });

  it("style 이 겹치지 않는다", () => {
    const styles = PREBUILT_CHARACTERS.map((c) => c.style);
    expect(new Set(styles).size).toBe(styles.length);
  });
});

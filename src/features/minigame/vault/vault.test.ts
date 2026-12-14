import { describe, expect, it } from "vitest";
import {
  checkAnswer,
  DIRS,
  dirBetween,
  eunNeun,
  initialInput,
  inputStyleOf,
  LEAGUE_ORDER,
  leagueOfLevel,
  makeMission,
  makePath,
  makeRng,
  partialText,
  revealCounts,
  type Cell,
  type VaultLevel,
} from "./vaultPuzzles";
import {
  exerciseOrder,
  exerciseTotals,
  friendlyAmount,
  MAX_REPS,
  MAX_SEC,
  penaltyAmount,
  VAULT_EXERCISES,
} from "./vaultExercises";
import { clockText, initialVaultState, remainingMs, starsOf, vaultReducer, type VaultAction, type VaultState } from "./vaultEngine";
import { bestMs, kstDay, todayEscapes, type VaultRecord } from "./vaultStore";

const LEVELS: VaultLevel[] = ["sprout", "champ"];
const adj = (a: Cell, b: Cell) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;

describe("미션 만들기 — 시드 2,000개 × 난이도 × 방 개수", () => {
  it("같은 미션 번호면 같은 문제", () => {
    expect(JSON.stringify(makeMission(4821, "champ", 4))).toBe(JSON.stringify(makeMission(4821, "champ", 4)));
    expect(JSON.stringify(makeMission(4821, "champ", 4))).not.toBe(JSON.stringify(makeMission(4822, "champ", 4)));
  });

  it("모든 자물쇠: 답 길이 · 기호 · 힌트 4단계(4단계 = 정답) · 마지막 금고 = 열쇠를 리그 순서대로", () => {
    for (const level of LEVELS) {
      for (const rooms of [2, 3, 4]) {
        for (let seed = 1000; seed < 1700; seed++) {
          const m = makeMission(seed, level, rooms);
          expect(m.rooms).toHaveLength(rooms);
          const keyLeagues = m.rooms.map((r) => r.key.league);
          expect(new Set(keyLeagues).size).toBe(rooms); // 방마다 다른 색
          expect(new Set(m.rooms.map((r) => r.key.digit)).size).toBe(rooms); // 숫자도 서로 다르게
          for (const lock of [...m.rooms.map((r) => r.lock), m.final]) {
            const style = inputStyleOf(lock);
            expect(lock.hints).toHaveLength(4);
            expect(lock.hints[3]).toContain(partialText(style, lock.answer, lock.answer.length));
            for (const s of lock.answer) {
              if (style === "wheel" || style === "digits") expect(s).toMatch(/^\d$/);
              else if (style === "dirs") expect(DIRS).toContain(s);
              else expect(LEAGUE_ORDER).toContain(s);
            }
            expect(JSON.stringify(lock)).not.toMatch(/undefined|NaN/);
          }
          const sorted = [...m.rooms.map((r) => r.key)].sort(
            (a, b) => LEAGUE_ORDER.indexOf(a.league) - LEAGUE_ORDER.indexOf(b.league),
          );
          expect(m.final.answer).toEqual(sorted.map((k) => k.digit));
        }
      }
    }
  });

  it("숫자 자물쇠: 문제마다 0~9 한 자리 · 문제 수 = 칸 수 · 같은 문제 두 번 없음", () => {
    for (const level of LEVELS) {
      for (let seed = 1000; seed < 3000; seed++) {
        const m = makeMission(seed, level, 4);
        for (const r of m.rooms) {
          if (r.lock.kind !== "quiz") continue;
          expect(r.lock.questions).toHaveLength(level === "sprout" ? 3 : 4);
          expect(new Set(r.lock.questions.map((q) => q.text)).size).toBe(r.lock.questions.length);
          r.lock.questions.forEach((q, i) => {
            expect(q.answer).toBeGreaterThanOrEqual(0);
            expect(q.answer).toBeLessThanOrEqual(9);
            expect(String(q.answer)).toBe(r.lock.answer[i]);
            if (q.visual) expect(q.visual.reduce((a, v) => a + v.count, 0)).toBe(q.answer);
          });
        }
      }
    }
  });

  it("콤보 자물쇠: 펀치 번호 1~3 · 이름 → 번호 그대로(거꾸로면 뒤집어서)", () => {
    const NO: Record<string, number[]> = { 잽: [1], 스트레이트: [2], 훅: [3], "더블 잽": [1, 1] };
    for (const level of LEVELS) {
      for (let seed = 1000; seed < 3000; seed++) {
        const lock = makeMission(seed, level, 4).rooms.find((r) => r.lock.kind === "combo")?.lock;
        if (!lock || lock.kind !== "combo") continue;
        const digits = lock.tokens.flatMap((t) => NO[t]);
        expect(digits.every((d) => d >= 1 && d <= 3)).toBe(true);
        expect((lock.reversed ? [...digits].reverse() : digits).map(String)).toEqual(lock.answer);
        expect(new Set(digits).size).toBeGreaterThan(1);
        if (level === "sprout") {
          expect(lock.reversed).toBe(false);
          expect(lock.tokens).not.toContain("더블 잽");
        }
      }
    }
  });

  it("스텝 자물쇠: 칸 안 · 한 칸씩 · 지나온 칸에 다시 닿지 않음 → 번호 없어도 길이 하나", () => {
    for (let seed = 1; seed < 3000; seed++) {
      const r = makeRng(seed);
      for (const len of [4, 5]) {
        const { start, steps } = makePath(r, 5, len);
        const cells = [start, ...steps];
        expect(steps).toHaveLength(len);
        cells.forEach((c) => {
          expect(c[0]).toBeGreaterThanOrEqual(0);
          expect(c[1]).toBeLessThan(5);
        });
        for (let i = 1; i < cells.length; i++) {
          expect(adj(cells[i - 1], cells[i])).toBe(true);
          // i 번째 칸에 닿는 앞 칸은 바로 앞(i-1)뿐
          for (let j = 0; j < i - 1; j++) expect(adj(cells[j], cells[i])).toBe(false);
        }
        expect(new Set(cells.map((c) => c.join())).size).toBe(cells.length);
      }
    }
    // 정답 화살표 = 칸 사이 방향
    const lock = makeMission(1234, "sprout", 3).rooms.find((x) => x.lock.kind === "path")!.lock;
    if (lock.kind !== "path") throw new Error("path");
    const cells = [lock.start, ...lock.steps];
    expect(lock.answer).toEqual(lock.steps.map((c, i) => dirBetween(cells[i], c)));
  });

  it("색깔 자물쇠: 새싹은 색마다 개수가 달라 답이 하나 · 챔피언은 레벨 → 리그", () => {
    for (let seed = 1000; seed < 3000; seed++) {
      const s = makeMission(seed, "sprout", 3).rooms.find((x) => x.lock.kind === "league")!.lock;
      if (s.kind !== "league") throw new Error("league");
      const counts = new Map<string, number>();
      s.gloves.forEach((g) => counts.set(g, (counts.get(g) ?? 0) + 1));
      expect(counts.size).toBe(3);
      expect(new Set(counts.values()).size).toBe(3);
      expect([...counts.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0])).toEqual(s.answer);

      const c = makeMission(seed, "champ", 4).rooms.find((x) => x.lock.kind === "league")!.lock;
      if (c.kind !== "league") throw new Error("league");
      expect(c.levels).toHaveLength(4);
      c.levels.forEach((lv) => expect(lv).toBeGreaterThanOrEqual(1));
      c.levels.forEach((lv) => expect(lv).toBeLessThanOrEqual(40));
      expect(c.levels.map((lv) => leagueOfLevel(lv))).toEqual(c.answer);
      expect(new Set(c.answer).size).toBeGreaterThan(1);
    }
    expect([1, 10, 11, 20, 21, 30, 31, 40].map(leagueOfLevel)).toEqual([
      "white", "white", "blue", "blue", "red", "red", "black", "black",
    ]);
  });

  it("힌트 공개 칸 수 · 조사 · 앞 칸 글", () => {
    expect(revealCounts(3)).toEqual([1, 2]);
    expect(revealCounts(4)).toEqual([2, 3]);
    expect(revealCounts(5)).toEqual([2, 4]);
    expect(eunNeun("잽")).toBe("은");
    expect(eunNeun("스트레이트")).toBe("는");
    expect(partialText("wheel", ["3", "4", "7"], 1)).toBe("3 _ _");
    expect(partialText("dirs", ["U", "L"], 2)).toBe("↑ ←");
    expect(partialText("leagues", ["blue", "red"], 1)).toBe("블루 · _");
  });
});

describe("벌칙 운동", () => {
  it("틀릴수록 1 → 1.5 → 2배 (더 늘지 않음) · 보기 좋은 숫자 · 위아래 한도", () => {
    const squat = VAULT_EXERCISES.find((e) => e.id === "squat")!;
    expect(penaltyAmount(squat, "sprout", "normal", 1)).toBe(10);
    expect(penaltyAmount(squat, "sprout", "normal", 2)).toBe(15);
    expect(penaltyAmount(squat, "sprout", "normal", 3)).toBe(20);
    expect(penaltyAmount(squat, "sprout", "normal", 9)).toBe(20);
    expect(penaltyAmount(squat, "champ", "hard", 3)).toBe(MAX_REPS); // 15×1.3×2 = 39 → 40
    const plank = VAULT_EXERCISES.find((e) => e.id === "plank")!;
    expect(penaltyAmount(plank, "champ", "hard", 3)).toBe(MAX_SEC);
    expect(friendlyAmount("sec", 3)).toBe(10);
    expect(friendlyAmount("reps", 1)).toBe(3);
    for (const ex of VAULT_EXERCISES)
      for (const lv of LEVELS)
        for (const k of ["easy", "normal", "hard"] as const)
          for (const st of [1, 2, 3]) {
            const n = penaltyAmount(ex, lv, k, st, "boss");
            expect(n).toBeGreaterThan(0);
            expect(n).toBeLessThanOrEqual(ex.unit === "sec" ? MAX_SEC : MAX_REPS);
          }
  });

  it("종목 순서: 뺀 운동은 안 나오고, 다 빼도 비지 않음 · 합계", () => {
    const order = exerciseOrder(4821, ["burpee", "frog"]);
    expect(order).not.toContain("burpee");
    expect(order).toHaveLength(VAULT_EXERCISES.length - 2);
    expect(exerciseOrder(4821, VAULT_EXERCISES.map((e) => e.id))).toEqual(expect.arrayContaining(["squat", "jack"]));
    expect(
      exerciseTotals([
        { exId: "squat", amount: 10, unit: "reps" },
        { exId: "plank", amount: 20, unit: "sec" },
        { exId: "squat", amount: 15, unit: "reps" },
      ]),
    ).toEqual([
      { exId: "squat", name: "스쿼트", unit: "reps", total: 25, times: 2 },
      { exId: "plank", name: "플랭크", unit: "sec", total: 20, times: 1 },
    ]);
  });
});

describe("진행(reducer)", () => {
  const run = (s: VaultState, ...actions: VaultAction[]) => actions.reduce(vaultReducer, s);
  const begin = (patch: Partial<VaultState["settings"]> = {}) =>
    run(initialVaultState({ seed: 4821, level: "sprout", rooms: 3, minutes: 12, ...patch }), { type: "begin" }, { type: "start", now: 0 });
  const enterAndAnswer = (s: VaultState, now: number): VaultState => {
    let t = run(s, { type: "enter" });
    const lock = t.mission!.rooms[t.room]?.lock ?? t.mission!.final;
    if (inputStyleOf(lock) === "wheel") {
      lock.answer.forEach((d, i) => {
        t = run(t, { type: "wheel", index: i, delta: Number(d) - Number(t.input[i]) });
      });
    } else {
      t = run(t, { type: "clear" });
      lock.answer.forEach((sym) => (t = run(t, { type: "push", sym })));
    }
    return run(t, { type: "submit", now });
  };

  it("틀림 → 경보 → 벌칙 운동 → 힌트 1 → 다시 · 또 틀리면 1.5배 · 맞히면 열쇠 카드", () => {
    let s = begin();
    expect(s.phase).toBe("room-intro");
    s = run(s, { type: "enter" });
    expect(s.phase).toBe("solve");
    expect(s.input).toEqual(initialInput(s.mission!.rooms[0].lock));
    const lock = s.mission!.rooms[0].lock;
    // 일부러 틀린 답
    const wrong = lock.answer.map((d) => String((Number(d) + 1) % 10));
    wrong.forEach((d, i) => (s = run(s, { type: "wheel", index: i, delta: Number(d) - Number(s.input[i]) })));
    s = run(s, { type: "submit", now: 10_000 });
    expect(s.phase).toBe("alarm");
    expect(s.strikes).toBe(1);
    const first = s.pending!;
    s = run(s, { type: "alarmDone" }, { type: "exerciseDone", now: 40_000 });
    expect(s.phase).toBe("hint");
    expect(s.hintsOpen).toBe(1);
    expect(s.done).toHaveLength(1);
    s = run(s, { type: "hintSeen" }, { type: "submit", now: 50_000 });
    expect(s.strikes).toBe(2);
    expect(s.pending!.exId).not.toBe(first.exId); // 종목이 바뀐다
    s = run(s, { type: "alarmDone" }, { type: "exerciseDone", now: 70_000 }, { type: "hintSeen" });
    expect(s.hintsOpen).toBe(2);
    // 바퀴는 돌려 둔 그대로 — 정답으로 맞춘다
    lock.answer.forEach((d, i) => (s = run(s, { type: "wheel", index: i, delta: Number(d) - Number(s.input[i]) })));
    expect(checkAnswer(lock, s.input)).toBe(true);
    s = run(s, { type: "submit", now: 80_000 });
    expect(s.phase).toBe("unlocked");
    expect(s.keys).toEqual([s.mission!.rooms[0].key]);
    s = run(s, { type: "next" });
    expect(s.phase).toBe("room-intro");
    expect(s.room).toBe(1);
    expect(s.strikes).toBe(0);
    expect(s.hintsOpen).toBe(0);
  });

  it("끝까지 — 마지막 금고를 열면 탈출 · 시간 멈춤 · 별 3개", () => {
    let s = begin();
    for (let room = 0; room < 3; room++) {
      s = enterAndAnswer(s, (room + 1) * 60_000);
      expect(s.phase).toBe("unlocked");
      s = run(s, { type: "next" });
    }
    expect(s.phase).toBe("final-intro");
    s = enterAndAnswer(s, 240_000);
    expect(s.phase).toBe("escaped");
    expect(s.running).toBe(false);
    expect(s.elapsedMs).toBeGreaterThan(0);
    expect(starsOf(s)).toBe(3);
    const frozen = s.elapsedMs;
    expect(run(s, { type: "tick", now: 999_999 }).elapsedMs).toBe(frozen);
  });

  it("마지막 금고에서 틀리면 보스 벌칙(1.25배)", () => {
    let s = begin({ rooms: 2 });
    for (let room = 0; room < 2; room++) s = run(enterAndAnswer(s, 1000 * (room + 1)), { type: "next" });
    s = run(s, { type: "enter" }, { type: "push", sym: "9" }, { type: "push", sym: "9" });
    if (s.mission!.final.answer.join("") === "99") return;
    s = run(s, { type: "submit", now: 5000 });
    expect(s.pending!.reason).toBe("boss");
    expect(s.input).toEqual([]); // 숫자판은 비운다
  });

  it("시간이 다 되면 연장 미션 → 시계는 멈춰 있다가 2분 더해서 다시", () => {
    let s = begin({ minutes: 8 });
    s = run(s, { type: "enter" });
    for (let t = 0; t <= 8 * 60_000 + 1000; t += 1000) s = run(s, { type: "tick", now: t });
    expect(s.phase).toBe("timeup");
    expect(s.pending!.reason).toBe("overtime");
    const at = s.elapsedMs;
    s = run(s, { type: "tick", now: 600_000 });
    expect(s.elapsedMs).toBe(at); // 연장 미션 하는 동안은 안 흐름
    s = run(s, { type: "exerciseDone", now: 600_000 });
    expect(s.phase).toBe("solve");
    expect(s.extensions).toBe(1);
    expect(remainingMs(s)).toBeGreaterThan(110_000);
    expect(starsOf({ ...s, phase: "escaped" })).toBe(1);
  });

  it("벌칙 운동 · 힌트 중에 시간이 넘쳐도 연장 미션이 끝나면 2분이 온전히 남는다 · 연장이 연달아 나오지 않음", () => {
    let s = run(begin({ minutes: 8 }), { type: "enter" });
    for (let t = 0; t <= 470_000; t += 1000) s = run(s, { type: "tick", now: t }); // 7:50
    const lock = s.mission!.rooms[0].lock;
    const wrong = lock.answer.map((d) => String((Number(d) + 1) % 10));
    wrong.forEach((d, i) => (s = run(s, { type: "wheel", index: i, delta: Number(d) - Number(s.input[i]) })));
    s = run(s, { type: "submit", now: 470_000 }, { type: "alarmDone" });
    // 벌칙 3분 — 그동안 시계는 흐른다(빨리 할수록 시간이 남는 규칙 그대로)
    for (let t = 471_000; t <= 650_000; t += 1000) s = run(s, { type: "tick", now: t });
    expect(s.phase).toBe("exercise");
    s = run(s, { type: "exerciseDone", now: 650_000 }, { type: "hintSeen" }, { type: "tick", now: 650_250 });
    expect(s.phase).toBe("timeup");
    expect(remainingMs(s)).toBe(0); // 넘친 몫은 봐줬다
    s = run(s, { type: "exerciseDone", now: 700_000 });
    expect(s.phase).toBe("solve");
    expect(remainingMs(s)).toBe(120_000); // 「끝내면 2분 더」 그대로
    s = run(s, { type: "tick", now: 701_000 });
    expect(s.phase).toBe("solve"); // 연장이 바로 또 나오지 않는다
    expect(remainingMs(s)).toBe(119_000);
  });

  it("일시정지 중엔 키보드로 들어온 답 · 열기를 받지 않는다 · 탈출 뒤 다시 시작해도 시계가 돌지 않는다", () => {
    let s = run(begin(), { type: "enter" }, { type: "pause", now: 1000 });
    const before = s.input;
    s = run(s, { type: "wheel", index: 0, delta: 1 }, { type: "submit", now: 2000 });
    expect(s.input).toEqual(before);
    expect(s.phase).toBe("solve");
    // 마지막 금고까지 열고(일시정지 없이) 탈출 → 멈춤 상태에서 다시 시작
    let e = begin();
    for (let i = 0; i < e.mission!.rooms.length; i++) e = run(enterAndAnswer(e, 1000 + i), { type: "next" });
    e = enterAndAnswer(e, 9000);
    expect(e.phase).toBe("escaped");
    e = run({ ...e, paused: true }, { type: "resume", now: 9500 });
    expect(e.running).toBe(false);
  });

  it("새 자물쇠는 흔들림 없이 시작", () => {
    let s = run(begin(), { type: "enter" });
    const lock = s.mission!.rooms[0].lock;
    const wrong = lock.answer.map((d) => String((Number(d) + 1) % 10));
    wrong.forEach((d, i) => (s = run(s, { type: "wheel", index: i, delta: Number(d) - Number(s.input[i]) })));
    s = run(s, { type: "submit", now: 1000 });
    expect(s.shake).toBe(1);
    s = run(s, { type: "skip", now: 2000 }); // alarm 에서는 무시
    s = run(s, { type: "alarmDone" }, { type: "exerciseDone", now: 3000 }, { type: "hintSeen" }, { type: "skip", now: 4000 }, { type: "next" });
    expect(s.room).toBe(1);
    expect(s.shake).toBe(0);
  });

  it("일시정지 · 물 마시기는 시계를 멈춘다 · 정답 보기 · 건너뛰기는 기록에 남는다", () => {
    let s = run(begin(), { type: "enter" }, { type: "tick", now: 10_000 });
    const t0 = s.elapsedMs;
    s = run(s, { type: "pause", now: 10_000 }, { type: "tick", now: 70_000 });
    expect(s.elapsedMs).toBe(t0);
    s = run(s, { type: "resume", now: 70_000 }, { type: "tick", now: 71_000 });
    expect(s.elapsedMs).toBe(t0 + 1000);
    s = run(s, { type: "water", now: 71_000 });
    expect(s.phase).toBe("water");
    s = run(s, { type: "tick", now: 100_000 }, { type: "tick", now: 101_001 });
    expect(s.phase).toBe("solve");
    expect(s.elapsedMs).toBe(t0 + 1000);
    s = run(s, { type: "reveal" });
    expect(checkAnswer(s.mission!.rooms[0].lock, s.input)).toBe(true);
    expect(s.revealed).toBe(1);
    s = run(s, { type: "next" }); // solve 에서는 무시
    expect(s.phase).toBe("solve");
    s = run(s, { type: "skip", now: 102_000 });
    expect(s.phase).toBe("unlocked");
    expect(s.skipped).toBe(1);
  });

  it("다 채우기 전엔 열기 안 됨 · 잘못된 단계의 입력은 무시", () => {
    let s = run(begin(), { type: "enter" });
    // 바퀴 자물쇠에 push 는 무시
    expect(run(s, { type: "push", sym: "1" }).input).toEqual(s.input);
    s = run(s, { type: "next" });
    expect(s.phase).toBe("solve");
    // 스텝 자물쇠(방 2)까지 가서 반만 채우고 열기
    s = run(enterAndAnswer(begin(), 1000), { type: "next" }, { type: "enter" }, { type: "push", sym: "U" });
    expect(run(s, { type: "submit", now: 2000 }).phase).toBe("solve");
  });

  it("시계 글 · 기록", () => {
    expect(clockText(0)).toBe("0:00");
    expect(clockText(61_000)).toBe("1:01");
    expect(clockText(59_001)).toBe("1:00");
    const rec = (ms: number, extra: Partial<VaultRecord> = {}): VaultRecord => ({
      at: Date.parse("2026-12-14T03:00:00Z"), seed: 1000, level: "sprout", rooms: 3, ms, wrongs: 0, hints: 0,
      extensions: 0, revealed: 0, skipped: 0, stars: 3, reps: 0, secs: 0, ...extra,
    });
    expect(bestMs([rec(300_000), rec(200_000, { revealed: 1 }), rec(250_000)], "sprout", 3)).toBe(250_000);
    expect(bestMs([rec(300_000)], "champ", 3)).toBeNull();
    expect(kstDay(Date.parse("2026-12-14T16:00:00Z"))).toBe("2026-12-15");
    expect(todayEscapes([rec(1), rec(2)], Date.parse("2026-12-14T05:00:00Z"))).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import {
  CAL_OFF,
  applyDone,
  applySticker,
  calendarRange,
  canEditDay,
  WORK_ITEM_MAX,
  checkItemError,
  checkItemPayload,
  checkItemSchedulePayload,
  checkItemOn,
  checkGoalOf,
  checkMaxOf,
  checkProgress,
  dayChecks,
  draftFromItem,
  emptyCheckDraft,
  isStarDay,
  itemLabel,
  itemsForDay,
  kindItems,
  kindOf,
  isEndedItem,
  isOnceItem,
  lastDayOfMonth,
  needsScheduleServer,
  normalizeCalendar,
  stickerOf,
  workProgress,
  type CheckItem,
} from "./calendarChecks";

// 2026-11-12 = 목요일
const JAB: CheckItem = { id: "jab", label: "잽", target: 100, unit: "번", weekdays: null, weekGoal: null, createdOn: "2026-11-01", archivedOn: null };
const ROPE: CheckItem = { id: "rope", label: "줄넘기", target: 10, unit: "분", weekdays: [1, 3, 5], weekGoal: null, createdOn: "2026-11-01", archivedOn: null };
const OLD: CheckItem = { id: "old", label: "스트레칭", target: null, unit: null, weekdays: null, weekGoal: null, createdOn: "2026-11-01", archivedOn: "2026-11-10" };

describe("운동 달력 체크 — 서버 값 읽기", () => {
  it("꺼짐 · 잘못된 줄 빼기 · 정리", () => {
    expect(normalizeCalendar(null)).toBe(CAL_OFF);
    expect(normalizeCalendar({ on: false }).on).toBe(false);
    const s = normalizeCalendar({
      on: true,
      today: "2026-11-12",
      items: [
        { id: "jab", label: "잽", target: 100, unit: "번", weekdays: null, created_on: "2026-11-01", archived_on: null },
        { id: "x", label: "", created_on: "2026-11-01" },
        { id: "w", label: "줄넘기", target: null, unit: "분", weekdays: [5, 1, 3, 3, 9], created_on: "2026-11-01" },
        { id: "all", label: "매일", weekdays: [0, 1, 2, 3, 4, 5, 6], created_on: "2026-11-01" },
      ],
      days: [
        { day: "2026-11-11", cheer: true, give153: false, journal: { id: "j", content: " 오늘 미트 ", mood: "💪 좋음", photo_url: null, visibility: "private" }, done: ["jab"], sticker: "proud" },
        { day: "bad" },
        { day: "2026-11-12", sticker: "cool", done: null },
      ],
    });
    expect(s.on).toBe(true);
    expect(s.items.map((i) => i.id)).toEqual(["jab", "w", "all"]);
    expect(s.items[1]).toMatchObject({ weekdays: [1, 3, 5], target: null, unit: null });
    expect(s.items[2].weekdays).toBeNull(); // 7요일 = 매일
    expect(s.days.get("2026-11-11")).toMatchObject({ cheer: true, done: ["jab"], sticker: "proud", journal: { content: "오늘 미트", visibility: "private" } });
    expect(s.days.get("2026-11-12")).toMatchObject({ sticker: null, done: [] });
    expect(s.days.size).toBe(2);
    // 2-2 칸이 없는 옛 서버 값도 읽힌다
    expect(s.events).toEqual([]);
    expect(s.calls).toEqual([]);
    expect(s.nudge).toEqual({ on: false, at: "20:00" });
  });

  it("(2-2) 153 일정 · 저요 한 모집 · 저녁 독려", () => {
    const s = normalizeCalendar({
      on: true,
      today: "2026-11-13",
      items: [],
      days: [],
      events: [{ id: "e", kind: "closed", title: "휴관", start_on: "2026-11-14", end_on: "2026-11-14" }],
      calls: [{ id: "c", day: "2026-11-13", hour: 19, purpose: "mitt", mine: true, joiners: 1 }],
      nudge: { on: true, at: "20:00" },
    });
    expect(s.events).toHaveLength(1);
    expect(s.calls[0]).toMatchObject({ id: "c", hour: 19, mine: true, joiners: 1 });
    expect(s.nudge).toEqual({ on: true, at: "20:00" });
    expect(normalizeCalendar({ on: true, nudge: { on: true, at: "8pm" } }).nudge).toEqual({ on: true, at: "20:00" });
  });
});

describe("운동 달력 체크 — 날짜", () => {
  it("고칠 수 있는 날 = 오늘부터 6일 전까지 · 앞날 안 됨", () => {
    expect(canEditDay("2026-11-12", "2026-11-12")).toBe(true);
    expect(canEditDay("2026-11-06", "2026-11-12")).toBe(true);
    expect(canEditDay("2026-11-05", "2026-11-12")).toBe(false);
    expect(canEditDay("2026-11-13", "2026-11-12")).toBe(false);
  });

  it("보이는 날짜 → 물을 범위", () => {
    expect(calendarRange(["2026-11-16", "2026-11-10", "x"])).toEqual({ from: "2026-11-10", to: "2026-11-16" });
    expect(calendarRange([])).toBeNull();
  });

  it("그날의 나만의 체크 — 만든 날부터 · 뺀 날 전까지 · 그 요일", () => {
    expect(itemsForDay([JAB, ROPE, OLD], "2026-11-12").map((i) => i.id)).toEqual(["jab"]); // 목 — 줄넘기 아님 · 스트레칭은 11/10 에 뺌
    expect(itemsForDay([JAB, ROPE, OLD], "2026-11-09").map((i) => i.id)).toEqual(["jab", "rope", "old"]); // 월
    expect(itemsForDay([JAB], "2026-10-31")).toEqual([]); // 만들기 전
  });
});

describe("운동 달력 체크 — 그날의 체크 · 금색 별", () => {
  it("저절로 3개 + 나만의 체크 · 응원은 응원이나 153", () => {
    const c = dayChecks("2026-11-12", true, { day: "2026-11-12", cheer: false, give153: true, journal: null, done: ["jab"], sticker: null }, [JAB, ROPE]);
    expect(c.map((x) => [x.label, x.done])).toEqual([
      ["체육관", true],
      ["응원", true],
      ["한 줄", false],
      ["잽 100번", true],
    ]);
    expect(isStarDay(c)).toBe(false);
  });

  it("(2-2) 휴관일에 안 왔으면 체육관은 빼고 센다 — 쉬는 날도 별", () => {
    const line = { id: "j", content: "쉬는 날 스트레칭", mood: null, photoUrl: null, visibility: "private" as const, at: "" };
    const cal = { day: "2026-11-12", cheer: true, give153: false, journal: line, done: ["jab"], sticker: null };
    const closed = dayChecks("2026-11-12", false, cal, [JAB], true);
    expect(closed.map((c) => c.key)).toEqual(["cheer", "line", "item:jab"]);
    expect(isStarDay(closed)).toBe(true);
    // 휴관일에 왔으면 체육관도 센다
    expect(dayChecks("2026-11-12", true, cal, [JAB], true)[0]).toMatchObject({ key: "gym", done: true });
    // 휴관일이 아니면 그대로
    expect(isStarDay(dayChecks("2026-11-12", false, cal, [JAB]))).toBe(false);
  });

  it("다 채운 날 = 금색 별 · 기록 없는 날은 별 없음", () => {
    const line = { id: "j", content: "좋았다", mood: null, photoUrl: null, visibility: "private" as const, at: "" };
    const all = dayChecks("2026-11-12", true, { day: "2026-11-12", cheer: true, give153: false, journal: line, done: ["jab"], sticker: null }, [JAB]);
    expect(isStarDay(all)).toBe(true);
    expect(isStarDay(dayChecks("2026-11-12", false, undefined, []))).toBe(false);
  });

  it("한 줄 — 채운 것과 다음 한 걸음만, 못한 것은 말하지 않는다", () => {
    const mk = (done: boolean[]) => done.map((d, i) => ({ key: String(i), kind: "custom" as const, label: "x", done: d }));
    expect(checkProgress(mk([true, true, true]), true)).toBe("오늘 금색 별을 받았어요");
    expect(checkProgress(mk([true, true, true]), false)).toBe("금색 별을 받은 날이에요");
    expect(checkProgress(mk([true, false, false, false]), true)).toBe("1개 채웠어요 · 3개 더 채우면 금색 별");
    expect(checkProgress(mk([true, true, false]), false)).toBe("이날 2개 채웠어요");
    expect(checkProgress(mk([false, false, false]), true)).toBe("하나씩 채우면 금색 별이 돼요");
    expect(checkProgress(mk([false, false, false]), false)).toBeNull();
    for (const d of [[true, false], [false, false], [true, true]]) {
      for (const t of [true, false]) expect(checkProgress(mk(d), t) ?? "").not.toMatch(/못|안 했|놓|빠|실패|0개/);
    }
  });

  it("할 때마다 바로 — 캐시 고치기", () => {
    const s0 = normalizeCalendar({ on: true, today: "2026-11-12", items: [], days: [] });
    const s1 = applyDone(s0, "2026-11-12", "jab", true);
    expect(s1.days.get("2026-11-12")?.done).toEqual(["jab"]);
    const s2 = applyDone(applySticker(s1, "2026-11-12", "fire"), "2026-11-12", "jab", false);
    expect(s2.days.get("2026-11-12")).toMatchObject({ done: [], sticker: "fire" });
    expect(s0.days.size).toBe(0); // 앞 상태는 그대로
  });
});

describe("운동 달력 체크 — 글 · 만들기", () => {
  it("항목 이름 · 스티커", () => {
    expect(itemLabel(JAB)).toBe("잽 100번");
    expect(itemLabel({ label: "줄넘기", target: 1000, unit: "번" })).toBe("줄넘기 1,000번");
    expect(itemLabel({ label: "스트레칭", target: null, unit: null })).toBe("스트레칭");
    expect(stickerOf("proud")?.label).toBe("뿌듯");
    expect(stickerOf("cool")).toBeNull();
  });

  it("검사는 서버와 같은 말 · 보낼 값", () => {
    const d = emptyCheckDraft();
    expect(checkItemError(d)).toBe("체크 이름을 적어 주세요");
    expect(checkItemError({ ...d, label: "가".repeat(21) })).toBe("체크 이름은 20자 안으로 적어 주세요");
    expect(checkItemError({ ...d, label: "잽", target: "0" })).toBe("목표 숫자는 1부터 9,999까지 적어 주세요");
    expect(checkItemError({ ...d, label: "잽", target: "1.5" })).toBe("목표 숫자는 1부터 9,999까지 적어 주세요");
    expect(checkItemError({ ...d, label: "잽", target: "100", weekdays: [7] })).toBe("요일을 다시 골라 주세요");
    expect(checkItemError({ ...d, label: "잽", target: "1,000" })).toBeNull();
    expect(checkItemPayload({ label: "  잽  연습 ", target: "1,000", unit: "번", weekdays: [5, 1, 1] }, "id1")).toEqual({
      p_id: "id1",
      p_label: "잽 연습",
      p_target: 1000,
      p_unit: "번",
      p_weekdays: [1, 5],
    });
    expect(checkItemPayload({ label: "스트레칭", target: "", unit: "분", weekdays: [0, 1, 2, 3, 4, 5, 6] })).toMatchObject({
      p_id: null,
      p_target: null,
      p_unit: null,
      p_weekdays: null,
    });
    expect(draftFromItem(ROPE)).toEqual({
      label: "줄넘기",
      target: "10",
      unit: "분",
      weekdays: [1, 3, 5],
      schedule: "days",
      goal: 3,
      kind: "workout",
      monthDays: [],
      onceDay: null,
      start: null,
      end: null,
      remind: null,
    });
  });
});

// (업무 체크 · 2026-11-26) 운동 3개 · 업무 5개 · 업무는 금색 별 · 한 줄에 세지 않는다 (서버 _cal_check_count 와 같은 식)
describe("운동 달력 체크 — 업무 체크", () => {
  const MAIL: CheckItem = { id: "mail", label: "카톡 · 메일 답장", target: null, unit: null, weekdays: null, weekGoal: null, createdOn: "2026-11-01", archivedOn: null, kind: "work" };
  const CALL: CheckItem = { id: "call", label: "연락", target: 5, unit: "건", weekdays: [1, 2, 3, 4, 5], weekGoal: null, createdOn: "2026-11-01", archivedOn: null, kind: "work" };
  const day = (done: string[]) => ({ day: "2026-11-12", cheer: true, give153: false, journal: { id: "j", content: "미트", mood: null, photoUrl: null, visibility: "private" as const, at: "" }, done, sticker: null });

  it("읽기 — kind 'work' 만 업무 · 없거나 다른 값이면 운동(옛 DB)", () => {
    const s = normalizeCalendar({
      on: true,
      items: [
        { id: "a", label: "잽", created_on: "2026-11-01" },
        { id: "b", label: "연락", target: 5, unit: "건", kind: "work", created_on: "2026-11-01" },
        { id: "c", label: "줄넘기", kind: "dance", created_on: "2026-11-01" },
      ],
    });
    expect(s.items.map((i) => i.kind)).toEqual(["workout", "work", "workout"]);
    expect(kindOf({})).toBe("workout");
    expect(kindItems([JAB, MAIL, CALL, { ...MAIL, id: "gone", archivedOn: "2026-11-05" }], "work").map((i) => i.id)).toEqual(["mail", "call"]);
    expect([checkMaxOf("workout"), checkMaxOf("work"), WORK_ITEM_MAX]).toEqual([3, 10, 10]); // (12/08) 업무 5 → 10
  });

  it("그날 체크 — 업무 칸은 work · 금색 별 · 한 줄에는 안 셈 · 업무 줄은 따로", () => {
    // 목요일 — 체육관 · 응원 · 한 줄 · 잽 + 업무 2(카톡 · 연락 평일)
    const checks = dayChecks("2026-11-12", true, day(["jab"]), [JAB, MAIL, CALL]);
    expect(checks.filter((c) => c.work).map((c) => c.itemId)).toEqual(["mail", "call"]);
    expect(isStarDay(checks)).toBe(true); // 업무를 안 했어도 운동 체크를 다 채웠으면 금색 별
    expect(checkProgress(checks, true)).toBe("오늘 금색 별을 받았어요");
    expect(workProgress(checks, true)).toBe("끝낸 업무를 하나씩 눌러 체크해요");
    expect(workProgress(checks, false)).toBeNull(); // 지난 날 0개는 말 없음
    const one = dayChecks("2026-11-12", true, day(["jab", "mail"]), [JAB, MAIL, CALL]);
    expect(workProgress(one, true)).toBe("업무 1개 끝냈어요 · 1개 더 하면 다 끝나요");
    expect(workProgress(one, false)).toBe("이날 업무 1개 끝냈어요");
    const all = dayChecks("2026-11-12", true, day(["jab", "mail", "call"]), [JAB, MAIL, CALL]);
    expect(workProgress(all, true)).toBe("오늘 업무 체크를 다 끝냈어요");
    expect(workProgress(all, false)).toBe("업무 체크를 다 끝낸 날이에요");
    // 토요일 — 평일 업무(연락)는 그날 칸 없음
    expect(dayChecks("2026-11-14", false, undefined, [MAIL, CALL]).filter((c) => c.work).map((c) => c.itemId)).toEqual(["mail"]);
    // 업무 체크만 있는 날 — 운동 한 줄은 저절로 체크만 센다
    expect(checkProgress(dayChecks("2026-11-12", false, undefined, [MAIL]), true)).toBe("하나씩 채우면 금색 별이 돼요");
    expect(workProgress(dayChecks("2026-11-12", false, undefined, [JAB]), true)).toBeNull();
  });

  it("만들기 — 업무 초안은 평일 · 건 / 단위는 종류마다 · 새 업무만 p_kind", () => {
    const w = emptyCheckDraft("work");
    expect(w).toMatchObject({ kind: "work", unit: "건", schedule: "days", weekdays: [1, 2, 3, 4, 5] });
    expect(emptyCheckDraft()).toMatchObject({ kind: "workout", unit: "번", schedule: "daily", weekdays: [] });
    expect(checkItemError({ ...w, label: "연락", target: "5", unit: "통" })).toBeNull();
    expect(checkItemError({ ...w, label: "보고서", target: "2", unit: "시간" })).toBeNull();
    expect(checkItemError({ ...w, label: "연락", target: "5", unit: "라운드" })).toBe("단위를 다시 골라 주세요");
    expect(checkItemError({ ...emptyCheckDraft(), label: "잽", target: "5", unit: "건" })).toBe("단위를 다시 골라 주세요");
    expect(checkItemPayload({ ...w, label: " 연락 ", target: "5", unit: "건" })).toEqual({
      p_id: null,
      p_label: "연락",
      p_target: 5,
      p_unit: "건",
      p_weekdays: [1, 2, 3, 4, 5],
      p_kind: "work",
    });
    expect(checkItemPayload({ ...w, label: "연락", target: "5", unit: "건" }, "call")).not.toHaveProperty("p_kind"); // 고치기 = 만든 종류 그대로
    expect(checkItemPayload({ ...emptyCheckDraft(), label: "잽", target: "100", unit: "번" })).not.toHaveProperty("p_kind");
    expect(draftFromItem(CALL)).toMatchObject({ label: "연락", target: "5", unit: "건", weekdays: [1, 2, 3, 4, 5], schedule: "days", goal: 3, kind: "work" });
    expect(draftFromItem({ ...MAIL, target: 3, unit: "라운드" }).unit).toBe("건"); // 업무 단위가 아니면 '건'
  });
});

// (3-4) 주 n번 — 아무 날이나 · 금색 별 · 한 줄에 세지 않는다 (서버 _cal_check_count 와 같은 식)
describe("운동 달력 체크 — 주 n번 (3-4)", () => {
  const FLEX: CheckItem = { id: "flex", label: "푸시업", target: 20, unit: "개", weekdays: null, weekGoal: 3, createdOn: "2026-11-01", archivedOn: null };
  const all = (done: string[]) => ({ day: "2026-11-12", cheer: true, give153: false, journal: null, done, sticker: null });

  it("읽기 — week_goal (1 ~ 6 만)", () => {
    const s = normalizeCalendar({
      on: true,
      items: [
        { id: "a", label: "푸시업", week_goal: 3, created_on: "2026-11-01" },
        { id: "b", label: "잽", week_goal: 9, created_on: "2026-11-01" },
      ],
      todos: [{ id: "t1", title: "등록 상담", due_on: "2026-11-14", done: false }, { id: "x" }],
    });
    expect(s.items[0].weekGoal).toBe(3);
    expect(s.items[1].weekGoal).toBeNull();
    expect(s.todos).toEqual([{ id: "t1", title: "등록 상담", dueOn: "2026-11-14", done: false }]);
  });

  it("그날 체크에 보이지만 금색 별 · 한 줄에는 안 셈", () => {
    const line = { id: "j", content: "좋았다", mood: null, photoUrl: null, visibility: "private" as const, at: "" };
    const c = dayChecks("2026-11-12", true, { ...all(["jab"]), journal: line }, [JAB, FLEX]);
    expect(c.find((x) => x.itemId === "flex")).toMatchObject({ flex: true, done: false });
    expect(isStarDay(c)).toBe(true);
    expect(checkProgress(c, true)).toBe("오늘 금색 별을 받았어요");
    // 주 n번만 있고 나머지를 안 채운 날 — 별 없음
    const c2 = dayChecks("2026-11-12", false, all(["flex"]), [FLEX]);
    expect(isStarDay(c2)).toBe(false);
    expect(checkProgress(c2, true)).toBe("1개 채웠어요 · 2개 더 채우면 금색 별");
  });

  it("만들기 — 방식 · 검사 · 보낼 값", () => {
    const d = { ...emptyCheckDraft(), label: "푸시업" };
    expect(d.schedule).toBe("daily");
    expect(checkItemError({ ...d, schedule: "days", weekdays: [] })).toBe("요일을 하나 이상 골라 주세요");
    expect(checkItemError({ ...d, schedule: "goal", goal: 7 })).toBe("주 1번부터 6번까지 골라 주세요");
    expect(checkItemError({ ...d, schedule: "goal", goal: 3 })).toBeNull();
    // 주 n번 · 매일 → 요일은 비워서 보낸다 (주 n번은 저장 뒤 set_my_check_goal)
    expect(checkItemPayload({ ...d, schedule: "goal", goal: 3, weekdays: [1, 3] }).p_weekdays).toBeNull();
    expect(checkGoalOf({ ...d, schedule: "goal", goal: 4 })).toBe(4);
    expect(checkGoalOf({ ...d, schedule: "days", weekdays: [1] })).toBeNull();
    expect(draftFromItem(FLEX)).toMatchObject({ schedule: "goal", goal: 3, weekdays: [] });
  });
});

describe("운동 달력 체크 — 1분 성장 칸 (오늘의 1분 성장 2단계)", () => {
  const line = { id: "j", content: "좋았다", mood: null, photoUrl: null, visibility: "private" as const, at: "" };
  const full = (day: string) => ({ day, cheer: true, give153: false, journal: line, done: ["jab"], sticker: null });
  // 11/12(목)부터 드는 계정 — 11/10 · 11/12 에 읽었다
  const growth = { from: "2026-11-12", days: new Set(["2026-11-10", "2026-11-12"]) };

  it("첫날부터 '한 줄' 다음에 든다 — 읽은 날이면 채워지고, 다 채워야 금색 별", () => {
    const read = dayChecks("2026-11-12", true, full("2026-11-12"), [JAB], false, growth);
    expect(read.map((c) => [c.key, c.done])).toEqual([
      ["gym", true],
      ["cheer", true],
      ["line", true],
      ["growth", true],
      ["item:jab", true],
    ]);
    expect(read[3]).toMatchObject({ kind: "growth", label: "1분 성장" });
    expect(isStarDay(read)).toBe(true);
    // 다음 날 — 아직 안 읽었으면 그 칸만 비어 있고 별은 아직
    const unread = dayChecks("2026-11-13", true, full("2026-11-13"), [JAB], false, growth);
    expect(unread.find((c) => c.key === "growth")).toMatchObject({ done: false });
    expect(isStarDay(unread)).toBe(false);
    expect(checkProgress(unread, true)).toBe("4개 채웠어요 · 1개 더 채우면 금색 별");
  });

  it("첫날 앞은 예전 그대로 — 지난 금색 별이 사라지지 않는다 (그 전에 읽은 날이어도 칸이 없다)", () => {
    for (const day of ["2026-11-10", "2026-11-11"]) {
      const before = dayChecks(day, true, full(day), [JAB], false, growth);
      expect(before).toEqual(dayChecks(day, true, full(day), [JAB]));
      expect(before.some((c) => c.kind === "growth")).toBe(false);
      expect(isStarDay(before)).toBe(true);
    }
  });

  it("조각이 없으면(꺼진 지점 · 옛 서버) 예전과 똑같다 · 틀린 날짜는 칸이 없다", () => {
    const day = "2026-11-12";
    expect(dayChecks(day, true, full(day), [JAB], false, null)).toEqual(dayChecks(day, true, full(day), [JAB]));
    expect(dayChecks("bad", true, undefined, [], false, growth).some((c) => c.kind === "growth")).toBe(false);
  });

  it("휴관일에 안 와도 1분 성장은 센다 — 쉬는 날에도 읽으면 별 (서버 _cal_check_count 와 같은 식)", () => {
    const closed = dayChecks("2026-11-12", false, full("2026-11-12"), [JAB], true, growth);
    expect(closed.map((c) => c.key)).toEqual(["cheer", "line", "growth", "item:jab"]);
    expect(isStarDay(closed)).toBe(true);
  });

  it("서버 값 읽기 · 캐시 고치기는 조각을 그대로 둔다", () => {
    expect(CAL_OFF.growth).toBeNull();
    const s0 = normalizeCalendar({ on: true, today: "2026-11-12", items: [], days: [] });
    expect(s0.growth).toBeNull();
    const s1 = { ...s0, growth };
    expect(applyDone(s1, "2026-11-12", "jab", true).growth).toBe(growth);
    expect(applySticker(s1, "2026-11-12", "fire").growth).toBe(growth);
  });
});

// (12/08 스케줄러) 하루만 · 매월 · 기간 · 알림 · 순서 — 서버 _check_item_on · set_my_check_item 과 같은 식
describe("운동 달력 체크 — 스케줄러 (12/08)", () => {
  const base: CheckItem = { id: "x", label: "보고", target: null, unit: null, weekdays: null, weekGoal: null, createdOn: "2026-12-01", archivedOn: null, kind: "work" };

  it("읽기 — 시작일 · 끝날 · 매월(1~32) · 알림 · 순서", () => {
    const s = normalizeCalendar({
      on: true,
      today: "2026-12-08",
      items: [
        { id: "a", label: "정산", created_on: "2026-12-08", start_on: "2026-12-08", end_on: null, month_days: [25, 10, 32, 40, 0, 10], remind_at: "09:30:00", sort: 2, kind: "work" },
        { id: "b", label: "보고", created_on: "2026-12-08", start_on: "2026-12-09", end_on: "2026-12-09", month_days: null, remind_at: null },
      ],
      days: [],
    });
    expect(s.items[0]).toMatchObject({ startOn: "2026-12-08", endOn: null, monthDays: [10, 25, 32], remindAt: "09:30", sort: 2 });
    expect(s.items[1]).toMatchObject({ startOn: "2026-12-09", endOn: "2026-12-09", monthDays: null, remindAt: null, sort: null });
    expect(isOnceItem(s.items[1])).toBe(true);
    expect(isOnceItem(s.items[0])).toBe(false);
  });

  it("하루만 — 그날만 · 지나면 끝난 체크(목록에서 빠짐 · 달력 기록은 그대로)", () => {
    const once: CheckItem = { ...base, startOn: "2026-12-09", endOn: "2026-12-09" };
    expect(checkItemOn(once, "2026-12-09")).toBe(true);
    expect(checkItemOn(once, "2026-12-08")).toBe(false);
    expect(checkItemOn(once, "2026-12-10")).toBe(false);
    expect(isEndedItem(once, "2026-12-10")).toBe(true);
    expect(isEndedItem(once, "2026-12-09")).toBe(false);
    expect(kindItems([once, base], "work", "2026-12-10").map((i) => i.id)).toEqual(["x"]);
    expect(kindItems([once, base], "work", "2026-12-09")).toHaveLength(2);
    expect(itemsForDay([once], "2026-12-09").map((i) => i.id)).toEqual(["x"]);
  });

  it("매주 화요일 · 기간 — 시작일부터 끝날까지", () => {
    const tue: CheckItem = { ...base, weekdays: [2], startOn: "2026-12-08", endOn: "2026-12-31" };
    expect(checkItemOn(tue, "2026-12-08")).toBe(true); // 화
    expect(checkItemOn(tue, "2026-12-09")).toBe(false); // 수
    expect(checkItemOn(tue, "2026-12-29")).toBe(true);
    expect(checkItemOn(tue, "2027-01-05")).toBe(false); // 끝날 뒤
    const later: CheckItem = { ...base, startOn: "2026-12-15" };
    expect(checkItemOn(later, "2026-12-14")).toBe(false); // 시작 전
    expect(checkItemOn(later, "2026-12-15")).toBe(true);
    expect(checkItemOn({ ...base, archivedOn: "2026-12-05" }, "2026-12-05")).toBe(false); // 뺀 날부터 없음
  });

  it("매월 — 그 달에 없는 날 · 말일(32)은 말일", () => {
    expect([lastDayOfMonth("2027-02-10"), lastDayOfMonth("2028-02-01"), lastDayOfMonth("2026-12-08"), lastDayOfMonth("2027-04-03")]).toEqual([28, 29, 31, 30]);
    const m: CheckItem = { ...base, monthDays: [10, 25, 32] };
    expect(checkItemOn(m, "2027-02-10")).toBe(true);
    expect(checkItemOn(m, "2027-02-28")).toBe(true); // 말일
    expect(checkItemOn(m, "2027-02-27")).toBe(false);
    const m31: CheckItem = { ...base, monthDays: [31] };
    expect(checkItemOn(m31, "2027-04-30")).toBe(true); // 31일 없는 달 = 말일
    expect(checkItemOn(m31, "2027-01-31")).toBe(true);
    expect(checkItemOn(m31, "2027-01-30")).toBe(false);
  });

  it("초안 · 검사 · 보낼 값 — 하루만 · 매월 · 기간 · 알림", () => {
    const today = "2026-12-08";
    const w = emptyCheckDraft("work");
    const once = { ...w, label: "보고서", schedule: "once" as const, onceDay: "2026-12-09" };
    expect(checkItemError(once, { today })).toBeNull();
    expect(checkItemError({ ...once, onceDay: "2026-12-07" }, { today })).toBe("날짜는 오늘부터 고를 수 있어요");
    expect(checkItemError({ ...once, onceDay: null }, { today })).toBe("날짜를 골라 주세요");
    expect(checkItemSchedulePayload(once)).toEqual({
      p_id: null,
      p_label: "보고서",
      p_target: null,
      p_unit: null,
      p_weekdays: null,
      p_kind: "work",
      p_schedule: true,
      p_start: "2026-12-09",
      p_end: "2026-12-09",
      p_month_days: null,
      p_week_goal: null,
      p_remind: null,
    });
    const month = { ...w, label: "정산", schedule: "month" as const, monthDays: [25, 10] };
    expect(checkItemError({ ...month, monthDays: [] }, { today })).toBe("날짜를 하나 이상 골라 주세요");
    expect(checkItemSchedulePayload(month)).toMatchObject({ p_weekdays: null, p_month_days: [10, 25], p_start: null, p_end: null });
    const tue = { ...w, label: "회의", weekdays: [2], start: null, end: "2026-12-31", remind: "09:00" };
    expect(checkItemError(tue, { today })).toBeNull();
    expect(checkItemSchedulePayload(tue)).toMatchObject({ p_weekdays: [2], p_end: "2026-12-31", p_remind: "09:00", p_week_goal: null });
    expect(checkItemError({ ...tue, end: "2026-12-07" }, { today })).toBe("끝날은 시작일보다 앞설 수 없어요");
    expect(checkItemError({ ...tue, start: "2026-12-20", end: "2026-12-15" }, { today })).toBe("끝날은 시작일보다 앞설 수 없어요");
    expect(checkItemError({ ...tue, start: "2026-12-01" }, { today })).toBe("시작일은 오늘부터 고를 수 있어요");
    expect(checkItemError({ ...tue, remind: "25:00" }, { today })).toBe("알림 시각을 다시 골라 주세요");
    expect(checkItemSchedulePayload({ ...w, label: "주3", schedule: "goal", goal: 3 })).toMatchObject({ p_week_goal: 3, p_weekdays: null });
    expect(needsScheduleServer(once)).toBe(true);
    expect(needsScheduleServer({ ...w, label: "옛", schedule: "days" })).toBe(false);
  });

  it("고치기 — 이미 시작한 체크의 시작일 · 하루만으로 바꾸기는 안 됨 · 끝날은 됨", () => {
    const today = "2026-12-08";
    const started: CheckItem = { ...base, weekdays: [2], startOn: "2026-12-01" };
    const d = draftFromItem(started);
    expect(d).toMatchObject({ schedule: "days", start: "2026-12-01", end: null });
    expect(checkItemError({ ...d, end: "2026-12-31" }, { today, prev: started })).toBeNull(); // 시작일 그대로 · 끝날만
    expect(checkItemError({ ...d, start: "2026-12-10" }, { today, prev: started })).toBe("이미 시작한 체크는 시작일을 바꿀 수 없어요 — 새로 만들어 주세요");
    expect(checkItemError({ ...d, schedule: "once", onceDay: "2026-12-09" }, { today, prev: started })).toBe(
      "이미 시작한 체크는 하루만으로 바꿀 수 없어요 — 새로 만들어 주세요",
    );
    const onceToday: CheckItem = { ...base, startOn: today, endOn: today, remindAt: "09:00" };
    const od = draftFromItem(onceToday);
    expect(od).toMatchObject({ schedule: "once", onceDay: today, start: null, end: null, remind: "09:00" });
    expect(checkItemError({ ...od, onceDay: "2026-12-09" }, { today, prev: onceToday })).toBeNull(); // 오늘 하루만 → 내일로 고치기
    const monthly: CheckItem = { ...base, monthDays: [32] };
    expect(draftFromItem(monthly)).toMatchObject({ schedule: "month", monthDays: [32] });
  });
});

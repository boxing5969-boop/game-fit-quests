import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { TEAM153_SCHEDULE } from "@/data/team153Content";
import { scheduleView, team153ErrorText } from "@/lib/team153";
import {
  MEET_LIMITS,
  MEET_TITLES,
  NUDGE_AFTER_TOLD_HOURS,
  NUDGE_GAP_HOURS,
  answerStale,
  canSayYes,
  demoSavedMeet,
  homeMeet,
  meetArgs,
  meetAuthor,
  meetBoard,
  meetDday,
  meetDraftOf,
  meetErrorText,
  meetMoved,
  meetPhase,
  meetReach,
  meetShareText,
  meetWhen,
  newMeetDraft,
  nextSaturdays,
  normalizeMeet,
  normalizeMeets,
  nudgeWhy,
  placeChips,
  sentText,
  splitMeets,
  team153DemoMeets,
  waitsMyAnswer,
  withMeets,
  withMyAnswer,
  sentOf,
  type MeetPerson,
  type MeetSent,
  type TeamMeet,
} from "@/lib/team153Meet";

const SQL = readFileSync("supabase/migrations/20261230163712_team153_meets.sql", "utf8");
const SERVICE = readFileSync("src/services/team153MeetService.ts", "utf8");

/** 2027-01-05(화) 낮 12시 한국 */
const NOW = new Date("2027-01-05T03:00:00Z");
const meet = (over: Record<string, unknown> = {}): TeamMeet =>
  normalizeMeet({
    id: "m1",
    title: "합동훈련",
    starts_at: "2027-01-09T05:00:00+00:00",
    ends_at: "2027-01-09T07:00:00+00:00",
    place: "선릉역점",
    status: "open",
    yes: 0,
    no: 0,
    going: [],
    author_name: "유코치",
    ...over,
  })!;
const person = (id: string, over: Partial<MeetPerson> = {}): MeetPerson => ({ id, name: id, branch: "153복싱짐 선릉역점", userId: id, push: false, ...over });

describe("모임 공지 — 서버 글과 같은 규칙", () => {
  it("글자 수 · 정원 · 다시 알리기 시간이 마이그레이션과 같다", () => {
    expect(SQL).toContain(`char_length(title) between 1 and ${MEET_LIMITS.title}`);
    expect(SQL).toContain(`char_length(place) between 1 and ${MEET_LIMITS.place}`);
    expect(SQL).toContain(`char_length(body) between 1 and ${MEET_LIMITS.body}`);
    expect(SQL).toContain(`char_length(note) between 1 and ${MEET_LIMITS.note}`);
    expect(SQL).toContain(`capacity between ${MEET_LIMITS.capMin} and ${MEET_LIMITS.capMax}`);
    expect(SQL).toContain(`_team153_clean(p_title, ${MEET_LIMITS.title})`);
    expect(SQL).toContain(`_team153_clean(p_place, ${MEET_LIMITS.place})`);
    expect(SQL).toContain(`_team153_lines(p_body, ${MEET_LIMITS.body})`);
    expect(SQL).toContain(`_team153_clean(p_note, ${MEET_LIMITS.note})`);
    expect(SQL).toContain(`interval '${NUDGE_GAP_HOURS} hours'`);
    expect(SQL).toContain(`interval '${NUDGE_AFTER_TOLD_HOURS} hour')`);
    for (const t of MEET_TITLES) expect(t.length).toBeLessThanOrEqual(MEET_LIMITS.title);
  });

  it("서버가 돌려주는 오류마다 회원 말이 있다", () => {
    const codes = [...new Set([...SQL.matchAll(/'error', '([A-Z_]+)'/g)].map((m) => m[1]))];
    expect(codes.length).toBeGreaterThan(12);
    const fallback = team153ErrorText("__none__");
    for (const c of codes) expect(meetErrorText(c), c).not.toBe(fallback);
  });

  it("화면이 부르는 함수는 로그인한 사람만 · 안쪽 함수와 표는 아무도 직접 못 쓴다", () => {
    const used = [...new Set([...SERVICE.matchAll(/"(team153_meet_[a-z]+)"/g)].map((m) => m[1]))].sort();
    expect(used).toEqual(["team153_meet_answer", "team153_meet_list", "team153_meet_nudge", "team153_meet_save", "team153_meet_set"]);
    for (const f of used) {
      expect(SQL).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon;`));
      expect(SQL).toMatch(new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to authenticated;`));
    }
    const inner = [...new Set([...SQL.matchAll(/create or replace function public\.(_[a-z0-9_]+)\(/g)].map((m) => m[1]))];
    expect(inner.length).toBe(5);
    for (const f of inner) expect(SQL).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon, authenticated;`));
    for (const t of ["team153_meets", "team153_meet_answers"]) {
      expect(SQL).toContain(`alter table public.${t} enable row level security;`);
      expect(SQL).toContain(`revoke all on public.${t} from anon, authenticated;`);
    }
  });

  it("알림 글과 화면 글이 같은 시각 말 (서버 _team153_when 시험과 같은 보기)", () => {
    const w = (startsAt: string, endsAt: string | null = null) => meetWhen({ startsAt, endsAt });
    expect(w("2027-01-09T14:00:00+09:00")).toBe("1월 9일(토) 오후 2시");
    expect(w("2027-01-09T14:30:00+09:00", "2027-01-09T16:00:00+09:00")).toBe("1월 9일(토) 오후 2시 30분~4시");
    expect(w("2027-01-10T11:00:00+09:00", "2027-01-10T13:05:00+09:00")).toBe("1월 10일(일) 오전 11시~오후 1시 5분");
    expect(w("2027-01-10T12:00:00+09:00", "2027-01-10T12:30:00+09:00")).toBe("1월 10일(일) 오후 12시~12시 30분");
    expect(w("2027-01-10T00:10:00+09:00")).toBe("1월 10일(일) 오전 12시 10분");
  });
});

describe("모임 읽기 · 지금 상태", () => {
  it("꺼짐 · 이름이나 시각이 없는 칸은 버린다", () => {
    expect(normalizeMeets(null).on).toBe(false);
    expect(normalizeMeets({ ok: false, error: "LOGIN" }).canSee).toBe(false);
    expect(normalizeMeet({ id: "x", title: "합동훈련", starts_at: "엉뚱" })).toBeNull();
    const d = normalizeMeets({ ok: true, on: true, can_see: true, can_answer: true, meets: [{ id: "a" }, { id: "b", title: "합동훈련", starts_at: "2027-01-09T05:00:00Z" }], people: null });
    expect(d.meets.map((m) => m.id)).toEqual(["b"]);
    expect(d.people).toEqual([]);
    expect(d.canWrite).toBe(false);
  });

  it("받는 중 → 자리 참 → 마감 → 취소 → 시작", () => {
    expect(meetPhase(meet(), NOW)).toBe("open");
    expect(meetPhase(meet({ capacity: 2, yes: 2 }), NOW)).toBe("full");
    expect(meetPhase(meet({ status: "closed" }), NOW)).toBe("closed");
    expect(meetPhase(meet({ status: "canceled" }), NOW)).toBe("canceled");
    expect(meetPhase(meet(), new Date("2027-01-09T05:00:00Z"))).toBe("past");
    expect(meetDday(meet(), NOW)).toBe("D-4");
    expect(meetDday(meet(), new Date("2027-01-08T16:00:00Z"))).toBe("오늘");
    expect(meetDday(meet(), new Date("2027-01-08T03:00:00Z"))).toBe("내일");
    expect(meetDday(meet(), new Date("2027-01-09T06:00:00Z"))).toBeNull();
  });

  it("자리가 차거나 마감돼도 이미 온다고 한 사람은 그대로 답할 수 있다", () => {
    const my = { a: "yes", n: null, at: "2027-01-04T00:00:00Z" };
    expect(canSayYes(meet({ capacity: 2, yes: 2 }), NOW)).toBe(false);
    expect(canSayYes(meet({ capacity: 2, yes: 2, my }), NOW)).toBe(true);
    expect(canSayYes(meet({ status: "closed", my }), NOW)).toBe(true);
    expect(canSayYes(meet({ status: "canceled", my }), NOW)).toBe(false);
  });

  it("내가 답할 차례 — 안 답했거나, 답한 뒤에 바뀌었거나", () => {
    const early = { a: "yes", at: "2027-01-04T00:00:00Z" };
    expect(waitsMyAnswer(meet(), true, NOW)).toBe(true);
    expect(waitsMyAnswer(meet(), false, NOW)).toBe(false);
    expect(waitsMyAnswer(meet({ mine: true }), true, NOW)).toBe(false);
    expect(waitsMyAnswer(meet({ my: early }), true, NOW)).toBe(false);
    expect(waitsMyAnswer(meet({ my: early, moved_at: "2027-01-04T01:00:00Z" }), true, NOW)).toBe(true);
    expect(waitsMyAnswer(meet({ my: early, moved_at: "2027-01-04T01:00:00Z", status: "closed" }), true, NOW)).toBe(true);
    expect(waitsMyAnswer(meet({ status: "closed" }), true, NOW)).toBe(false);
    expect(waitsMyAnswer(meet({ status: "canceled" }), true, NOW)).toBe(false);
    expect(answerStale(null, "2027-01-04T01:00:00Z")).toBe(false);
  });

  it("끝난 모임만 지난 모임 — 끝나는 시각이 없으면 시작 두 시간 뒤", () => {
    const a = meet({ id: "a" });
    const b = meet({ id: "b", starts_at: "2027-01-05T02:00:00Z", ends_at: null });
    const c = meet({ id: "c", starts_at: "2027-01-05T00:00:00Z", ends_at: null });
    const s = splitMeets([a, c, b], NOW);
    expect(s.upcoming.map((m) => m.id)).toEqual(["b", "a"]);
    expect(s.past.map((m) => m.id)).toEqual(["c"]);
  });
});

describe("홈 카드 · 일정", () => {
  const base = { on: true, canSee: true, canWrite: false, canAnswer: true, people: [] };
  it("답할 모임이 먼저 · 다음은 오늘 · 내일 가기로 한 모임", () => {
    const later = meet({ id: "later" });
    const soon = meet({ id: "soon", starts_at: "2027-01-06T05:00:00Z", ends_at: null, my: { a: "yes", at: "2027-01-04T00:00:00Z" } });
    expect(homeMeet({ ...base, meets: [soon, later] }, NOW)).toMatchObject({ id: "later", waits: true, sub: "1월 9일(토) 오후 2시~4시 · 선릉역점" });
    expect(homeMeet({ ...base, meets: [soon] }, NOW)).toEqual({ id: "soon", waits: false, title: "내일 합동훈련", sub: "오후 2시 · 선릉역점" });
    expect(homeMeet({ ...base, meets: [meet({ my: { a: "no", at: null } })] }, NOW)).toBeNull();
    expect(homeMeet(undefined, NOW)).toBeNull();
    expect(homeMeet({ ...base, canSee: false, meets: [later] }, NOW)).toBeNull();
  });

  it("일정에 날짜 순서로 섞고 취소한 모임은 뺀다 · 다음 칸 강조도 모임을 센다", () => {
    const rows = withMeets(TEAM153_SCHEDULE, [meet({ id: "x", status: "canceled" }), meet({ id: "ok" })]);
    expect(rows).toHaveLength(TEAM153_SCHEDULE.length + 1);
    const i = rows.findIndex((r) => r.meetId === "ok");
    expect(rows[i]).toMatchObject({ date: "2027-01-09", title: "합동훈련", note: "오후 2시~4시 · 선릉역점" });
    expect(rows[i - 1].date).toBe("2027-01-06");
    expect(rows[i + 1].date).toBe("2027-01-16");
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    expect(scheduleView(rows, new Date("2027-01-07T03:00:00Z")).find((r) => r.state === "next")?.meetId).toBe("ok");
    expect(withMeets(TEAM153_SCHEDULE, []).map((r) => r.date)).toEqual(TEAM153_SCHEDULE.map((r) => r.date));
  });
});

describe("코치님 — 답 현황 · 다시 알리기", () => {
  const people = [person("a", { push: true }), person("b"), person("c"), person("coach"), person("e", { userId: null })];
  const m = meet({
    author_id: "coach",
    moved_at: "2027-01-05T00:00:00Z",
    replies: [
      { user_id: "a", a: "yes", n: "10분 늦어요", at: "2027-01-05T01:00:00Z" },
      { user_id: "b", a: "yes", n: null, at: "2027-01-04T01:00:00Z" },
    ],
  });

  it("올린 코치님은 「아직」에 넣지 않고 · 바뀌기 전에 답한 사람도 다시 알린다", () => {
    const b = meetBoard(m, people);
    expect(b.yes.map((r) => [r.person.id, r.note, r.stale])).toEqual([
      ["a", "10분 늦어요", false],
      ["b", null, true],
    ]);
    expect(b.none.map((r) => r.person.id)).toEqual(["c", "e"]);
    // 앱에 이어진 c + 바뀌기 전에 답한 b
    expect(b.askable).toBe(2);
    expect(meetReach(people, "coach")).toEqual({ told: 3, push: 1, unlinked: 1 });
  });

  it("6시간에 한 번 · 올린 뒤 1시간 · 밤에는 쉰다", () => {
    expect(nudgeWhy(m, "none", NOW)).toBeNull();
    expect(nudgeWhy(meet({ told_at: "2027-01-05T02:30:00Z" }), "none", NOW)).toBe("방금 알렸어요 · 다음은 오후 12시 30분부터");
    expect(nudgeWhy(meet({ told_at: "2027-01-05T02:30:00Z" }), "yes", NOW)).toBeNull();
    expect(nudgeWhy(meet({ nudge_yes_at: "2027-01-05T02:00:00Z" }), "yes", NOW)).toBe("방금 알렸어요 · 다음은 오후 5시부터");
    expect(nudgeWhy(meet({ nudge_yes_at: "2027-01-05T10:00:00Z" }), "yes", new Date("2027-01-05T10:30:00Z"))).toBe("방금 알렸어요 · 다음은 아침 7시부터");
    expect(nudgeWhy(m, "none", new Date("2027-01-05T13:00:00Z"))).toContain("밤 10시부터");
    expect(nudgeWhy(m, "none", new Date("2027-01-05T21:59:00Z"))).toContain("밤 10시부터");
    expect(nudgeWhy(m, "none", new Date("2027-01-05T22:00:00Z"))).toBeNull();
  });

  it("알린 뒤 한 줄 · 붙여 넣는 글", () => {
    const sent = (over: Partial<MeetSent>) => sentText({ told: 0, push: 0, quiet: false, failed: false, ...over });
    expect(sent({ told: 11, push: 4 })).toBe("11명에게 알렸어요 · 휴대폰 알림을 켠 분 4명");
    expect(sent({ told: 11, quiet: true })).toContain("알림함");
    expect(sent({})).toContain("아직 없어요");
    // 서버가 알림을 넣지 못한 것을 「받을 분이 없어요」로 보여 주지 않는다
    expect(sent({ failed: true })).toContain("알림이 나가지 않았어요");
    expect(sentOf({ told: 0, failed: true }).failed).toBe(true);
    expect(meetShareText(meet({ body: "글러브 챙겨 오세요" }))).toBe(
      "[153 대표선수단] 모임 공지\n\n합동훈련\n1월 9일(토) 오후 2시~4시\n선릉역점\n\n글러브 챙겨 오세요\n\n마이복서153 앱에서 「갈게요」나 「못 가요」를 눌러 주세요\nhttps://myboxer153.com/team?meet=m1",
    );
    expect(meetAuthor(meet())).toBe("유코치 코치님");
    expect(meetAuthor(meet({ author_ceo: true }))).toBe("대표님");
  });
});

describe("코치님 — 올리기 칸", () => {
  const full = { ...newMeetDraft(), date: "2027-01-09", time: "14:00", place: " 선릉역점 " };
  it("덜 채운 것을 순서대로 알려 준다 — 시각은 저절로 채우지 않는다", () => {
    expect(newMeetDraft()).toMatchObject({ title: "합동훈련", date: "", time: "", place: "", minutes: null });
    expect(meetArgs({ ...full, title: " " }, NOW).why).toBe("모임 이름을 적어 주세요");
    expect(meetArgs({ ...full, date: "" }, NOW).why).toBe("날짜를 골라 주세요");
    expect(meetArgs({ ...full, time: "" }, NOW).why).toBe("시작 시각을 골라 주세요");
    expect(meetArgs({ ...full, place: "" }, NOW).why).toBe("장소를 골라 주세요");
    expect(meetArgs({ ...full, date: "2027-01-05", time: "11:00" }, NOW).why).toBe("이미 지난 시각이에요");
    expect(meetArgs({ ...full, capacity: "1" }, NOW).why).toContain("정원은 2명부터");
    expect(meetArgs({ ...full, capacity: "101" }, NOW).why).toContain("100명까지");
  });

  it("한국 시각을 서버 시각으로 · 고칠 때 되돌아오는 값이 같다", () => {
    const { args } = meetArgs({ ...full, minutes: 90, body: " 글러브 ", capacity: "12" }, NOW);
    expect(args).toEqual({ title: "합동훈련", starts: "2027-01-09T05:00:00.000Z", ends: "2027-01-09T06:30:00.000Z", place: "선릉역점", body: "글러브", capacity: 12 });
    const saved = demoSavedMeet(null, args!, NOW);
    expect(meetDraftOf(saved)).toEqual({ id: saved.id, title: "합동훈련", date: "2027-01-09", time: "14:00", minutes: 90, place: "선릉역점", body: "글러브", capacity: "12" });
    expect(meetArgs(meetDraftOf(saved), NOW).args).toEqual(args);
  });

  it("다시 알림은 날짜 · 시간 · 장소가 바뀔 때만", () => {
    const m = meet({ body: "처음" });
    const same = meetArgs(meetDraftOf(m), NOW).args!;
    expect(meetMoved(m, { ...same, body: "글만", title: "이름만", capacity: 5 })).toBe(false);
    expect(meetMoved(m, { ...same, place: "역삼점" })).toBe(true);
    expect(meetMoved(m, { ...same, ends: null })).toBe(true);
    expect(meetMoved(m, { ...same, starts: "2027-01-09T06:00:00.000Z" })).toBe(true);
    expect(demoSavedMeet(m, { ...same, place: "역삼점" }, NOW).movedAt).toBe(NOW.toISOString());
  });

  it("토요일 단추는 오늘부터 대회 전까지 · 장소 단추는 신청 회원이 많은 지점 순서", () => {
    expect(nextSaturdays("2027-01-23", NOW)).toEqual(["2027-01-09", "2027-01-16"]);
    expect(nextSaturdays(null, new Date("2027-01-09T00:00:00Z"))).toEqual(["2027-01-09", "2027-01-16", "2027-01-23"]);
    expect(nextSaturdays("2027-01-23", new Date("2027-01-23T00:00:00Z"))).toEqual([]);
    expect(placeChips([person("a", { branch: "153복싱짐 칠금점" }), person("b"), person("c"), person("d", { branch: null })])).toEqual(["선릉역점", "칠금점"]);
  });
});

describe("내 답을 화면에 바로", () => {
  const me = { userId: "me", name: "나", avatarUrl: null };
  it("갈게요 → 못 가요로 바꾸면 수와 이름이 같이 바뀐다", () => {
    const a = withMyAnswer(meet({ yes: 1, going: [{ user_id: "x", name: "이원투" }] }), "yes", null, me, NOW);
    expect([a.yes, a.no, a.going.map((g) => g.userId)]).toEqual([2, 0, ["x", "me"]]);
    const b = withMyAnswer(a, "no", "시험", me, NOW);
    expect([b.yes, b.no, b.going.map((g) => g.userId), b.my?.note]).toEqual([1, 1, ["x"], "시험"]);
    const c = withMyAnswer(a, "yes", "늦어요", me, NOW);
    expect([c.yes, c.going.length]).toEqual([2, 2]);
  });
});

describe("예시 자료", () => {
  it("회원 예시에는 코치님 칸이 없고 · 날짜는 늘 앞으로", () => {
    const rep = team153DemoMeets("rep", NOW);
    expect(rep.people).toEqual([]);
    expect(rep.meets.every((m) => m.replies.length === 0 && !m.canEdit)).toBe(true);
    expect(rep.meets.some((m) => waitsMyAnswer(m, true, NOW))).toBe(true);
    for (const m of rep.meets) expect(Date.parse(m.startsAt)).toBeGreaterThan(NOW.getTime());
    const staff = team153DemoMeets("staff", NOW);
    expect(staff.canWrite).toBe(true);
    for (const m of staff.meets) expect(meetBoard(m, staff.people).yes).toHaveLength(m.yes);
    expect(team153DemoMeets("fan", NOW).canSee).toBe(false);
  });
});

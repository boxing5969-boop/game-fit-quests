import { describe, expect, it } from "vitest";
import type { OsNotice } from "@/lib/osContent";
import { NOTICE_BOARD, noticeBoardItems } from "./noticeBoard";

const NOW = Date.parse("2026-12-08T12:00:00+09:00");
const n = (id: string, publish: string, extra: Partial<OsNotice> = {}): OsNotice => ({
  id,
  branch_id: null,
  title: `공지 ${id}`,
  body: "본문",
  pinned: false,
  publish_at: publish,
  end_at: null,
  updated_at: publish,
  scope: "branch",
  ...extra,
});

describe("홈 공지 광고판 — 띠에 띄울 공지 (2026-12-08 대표님 「카카오톡처럼 광고판」)", () => {
  it("고정 공지 먼저(새것부터) · 그다음 최근 공지(새것부터)", () => {
    const list = [
      n("old-pin", "2026-11-01T10:00:00+09:00", { pinned: true }),
      n("recent", "2026-12-05T10:00:00+09:00"),
      n("new-pin", "2026-12-07T23:42:00+09:00", { pinned: true, scope: "all" }),
      n("newer", "2026-12-06T10:00:00+09:00"),
    ];
    expect(noticeBoardItems(list, NOW).map((x) => x.id)).toEqual(["new-pin", "old-pin", "newer", "recent"]);
  });

  it("지금 게시 중인 것만 — 예약(아직) · 끝난 공지 · 제목 없는 공지는 빼고, 고정이 아니면 14일 안의 것만", () => {
    const list = [
      n("future", "2026-12-09T09:00:00+09:00"),
      n("ended", "2026-12-01T09:00:00+09:00", { end_at: "2026-12-08T00:00:00+09:00" }),
      n("ending-later", "2026-12-01T09:00:00+09:00", { end_at: "2026-12-11T23:00:00+09:00" }),
      n("too-old", "2026-11-20T09:00:00+09:00"),
      n("old-but-pinned", "2026-11-20T09:00:00+09:00", { pinned: true }),
      n("blank", "2026-12-07T09:00:00+09:00", { title: "  " }),
    ];
    expect(noticeBoardItems(list, NOW).map((x) => x.id)).toEqual(["old-but-pinned", "ending-later"]);
  });

  it(`${NOTICE_BOARD.max}개까지 · 빈 목록 · 없음은 빈 띠(그리지 않음)`, () => {
    const many = Array.from({ length: 8 }, (_, i) => n(`x${i}`, `2026-12-0${i + 1}T09:00:00+09:00`));
    expect(noticeBoardItems(many, NOW)).toHaveLength(NOTICE_BOARD.max);
    expect(noticeBoardItems([], NOW)).toEqual([]);
    expect(noticeBoardItems(undefined, NOW)).toEqual([]);
    expect(noticeBoardItems(null, NOW)).toEqual([]);
  });
});

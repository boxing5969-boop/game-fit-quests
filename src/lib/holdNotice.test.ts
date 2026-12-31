// 홀딩 승인 알림 — 서버가 넣는 글 · 링크와 화면이 읽는 주소가 어긋나지 않는지 (2026-12-31 · 문서 21)
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isSafeAppLink, normalizeNotification } from "@/lib/notifications";

const dir = join(process.cwd(), "supabase/migrations");
const file = readdirSync(dir).find((f) => f.endsWith("_hold_approved_notice.sql"))!;
const sql = readFileSync(join(dir, file), "utf8");
const page = readFileSync(join(process.cwd(), "src/pages/MembershipPage.tsx"), "utf8");
const LINK = "/membership?mine=1";
/** 주석을 뺀 _hold_approved_notify 안쪽 */
const notify = sql.split("create or replace function public._hold_approved_notify")[1].split("$function$;")[0].replace(/--.*$/gm, "");

describe("홀딩 승인 알림", () => {
  it("누르면 「내 신청 내역」이 열리는 주소 — 넣는 곳 · 아침에 다시 보내는 곳 · 화면이 같은 것을 쓴다", () => {
    expect(notify).toContain(`'${LINK}'`);
    expect(sql).toContain(`n.link = '${LINK}'`);
    expect(page).toContain('searchParams.get("mine") === "1"');
    expect(isSafeAppLink(LINK)).toBe(true);
    const n = normalizeNotification({ id: "a", title: "⏸ 1/3~1/9 홀딩이 승인됐어요", body: "7일 쉬고 만료일은 3월 8일(월)로 늘었어요", link: LINK, created_at: "2026-12-31T01:00:00Z" });
    expect(n?.link).toBe(LINK);
  });

  it("잠금 화면에 보이는 글이라 부상 · 출장 같은 까닭은 적지 않는다", () => {
    expect(notify).toContain("홀딩이 승인됐어요");
    expect(notify).not.toMatch(/부상|질병|출장|진단|서류|hold_kind|reason/);
  });

  it("알림이 안 돼도 승인은 되고, 안쪽 함수는 회원이 직접 부를 수 없다", () => {
    expect(notify).toContain("exception when others then");
    for (const f of ["_hold_approved_notify(uuid, date, date, integer, date, boolean)", "hold_notice_morning()"]) {
      expect(sql).toContain(`revoke all on function public.${f} from public, anon, authenticated;`);
    }
  });
});

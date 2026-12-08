// 데스크 「이 매출은 이 회원 것」 — 동명이인 매출 찍기 (2026-12-08 대표님 「그래 그렇게 하자」 → 「응」)
//
// 브로제이 매출에는 회원 식별자가 없어서 같은 지점 · 같은 이름으로만 찾는다. 성함이 같은 회원이 있으면
// 남의 결제가 섞일 수 있어 결제 확인서 발급을 막아 둔다(member-pay-cert 의 same_name).
// 이 함수는 그 줄을 한 번 가려 주는 통로다 — 153OS sales_entries.member_id 에 찍는다.
//
// 회원 상세 '수강' 탭(src/components/admin/MemberPassPanel.tsx)이 부른다:
//   { user_id, action: "list" }                      → 그 이름으로 걸린 매출 줄 + 가릴 거리(번호 끝4 · 등록일 · 결제일 출석)
//   { user_id, action: "claim", entry_id }           → 이 회원 것으로 찍기
//   { user_id, action: "claim", entry_id, clear:true } → 찍은 것 풀기
//
// · 부른 사람이 앱 super_admin 인지 먼저 본다(member-pass-history 와 같은 문) — admin · 지점장 · 코치 · 회원은 403.
// · 찍는 대상은 늘 '보고 있는 그 회원' 아니면 비우기 둘뿐이다. 본문으로 남의 회원 번호를 받지 않는다.
// · 같은 지점 · 같은 이름 검사는 153OS sales_entry_claim 이 다시 한다.
// verify_jwt = true.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tail4 = (s: string) => (s || "").replace(/\D/g, "").slice(-4);

type Cand = { member_id?: string; phone_tail?: string; joined_on?: string; came?: boolean };
type Row = {
  id?: string; day?: string; category?: string | null; product?: string | null;
  amount?: number; method?: string | null; member_id?: string | null; candidates?: Cand[];
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const OS_URL = Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co";
  const OS_KEY = Deno.env.get("OS_SERVICE_KEY") || "";
  if (!OS_KEY) return json({ error: "os_not_configured" }, 500);

  // 1) 전체관리자인지
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "not_authenticated" }, 401);
  const app = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
  const { data: who, error: whoErr } = await app.auth.getUser(token);
  if (whoErr || !who?.user) return json({ error: "not_authenticated" }, 401);
  const { data: roles, error: roleErr } = await app
    .from("user_roles").select("role").eq("user_id", who.user.id).eq("role", "super_admin").limit(1);
  if (roleErr) return json({ error: "role_check_failed" }, 500);
  if (!roles?.length) return json({ error: "forbidden" }, 403);

  const body: any = await req.json().catch(() => ({}));
  const userId = String(body?.user_id ?? "");
  const action = String(body?.action ?? "list");
  if (!UUID.test(userId)) return json({ error: "bad_user" }, 400);
  if (action !== "list" && action !== "claim") return json({ error: "bad_action" }, 400);

  // 2) 그 회원의 153OS 줄 (앱 계정이 이어져 있어야 찍을 수 있다)
  const os = createClient(OS_URL, OS_KEY, { auth: { persistSession: false } });
  const { data: me, error: meErr } = await os
    .from("members").select("id, branch_id, name, phone, created_at")
    .eq("ranking_app_user_id", userId).is("deleted_at", null).limit(1).maybeSingle();
  if (meErr) {
    console.error("member-sales-claim member", meErr.message);
    return json({ error: "os_query_failed" }, 502);
  }
  if (!me?.id || !me.branch_id) return json({ ok: false, why: "not_linked" });

  // 3) 찍기
  if (action === "claim") {
    const entryId = String(body?.entry_id ?? "");
    if (!UUID.test(entryId)) return json({ error: "bad_entry" }, 400);
    const target = body?.clear === true ? null : (me.id as string);
    const { data, error } = await os.rpc("sales_entry_claim", { p_entry_id: entryId, p_member_id: target });
    if (error) {
      console.error("member-sales-claim claim", error.message);
      return json({ error: "os_query_failed" }, 502);
    }
    return json(data ?? { ok: false, why: "찍지 못했어요." });
  }

  // 4) 목록 — 그 지점의 같은 이름 매출 전부 받아 이 회원 이름 줄만 고른다
  //    (sales_same_name_rows 는 줄에 이름을 안 내보낸다 — 후보에 내 회원 번호가 있으면 내 이름 줄이다)
  const { data: raw, error: listErr } = await os.rpc("sales_same_name_rows", {
    p_branch_id: me.branch_id, p_from: null, p_only_open: false,
  });
  if (listErr) {
    console.error("member-sales-claim list", listErr.message);
    return json({ error: "os_query_failed" }, 502);
  }
  const all: Row[] = Array.isArray((raw as any)?.rows) ? (raw as any).rows : [];
  const mine = all.filter((r) => (r.candidates ?? []).some((c) => c.member_id === me.id));

  const rows = mine.map((r) => {
    const cands = r.candidates ?? [];
    const myCand = cands.find((c) => c.member_id === me.id);
    const others = cands.filter((c) => c.member_id !== me.id);
    return {
      id: r.id,
      day: r.day,
      category: r.category ?? null,
      product: r.product ?? null,
      amount: Number(r.amount ?? 0),
      method: r.method ?? null,
      state: r.member_id == null ? "open" : r.member_id === me.id ? "mine" : "other",
      me_came: myCand?.came === true,
      // 다른 분 이름은 같아서 안 보낸다 — 번호 끝 4자리 · 등록일 · 그날 출석만
      others: others.map((c) => ({ phone_tail: c.phone_tail ?? "", joined_on: c.joined_on ?? null, came: c.came === true })),
    };
  });

  return json({
    ok: true,
    me: { name: me.name ?? "", phone_tail: tail4(String(me.phone ?? "")), joined_on: me.created_at ? String(me.created_at).slice(0, 10) : null },
    same_name: 1 + (rows[0]?.others?.length ?? 0),
    rows,
  });
});

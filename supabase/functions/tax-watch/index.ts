// 🧾 tax-watch — 세금 · 영수증 알림 (크론 전용 · 매일 10:07 KST · 2026-12-28 · 문서 docs/features/105-세금-영수증.md)
//   켠 지점(tax_branches)마다 153OS 매출(sales_entries · 최근 30일)에서 10만 원 이상 현금 매출 가운데 안 끊은 것과
//   세금 달력(일주일 전 · 하루 전)을 보고 대표님 · 회계매니저께 앱 알림을 보낸다. 같은 단계는 한 번만(tax_notice_log).
//   셈은 _shared/taxReceipts.ts. 인증 = x-auto-key(internal_sync_config.auto_sync_key). body {dry_run:true} 면 건수만 돌려준다.
//   로그 · 답에 회원 이름을 싣지 않는다.
import { createClient } from "npm:@supabase/supabase-js@2";
import { addDay, cashGroups, taxDues, watchMessages, type SaleMark, type TaxSaleRow, type TaxTodo } from "../_shared/taxReceipts.ts";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

interface BranchState {
  branch: string;
  since: string;
  marks: SaleMark[];
  done: string[];
  todos: TaxTodo[];
  sent: string[];
}

Deno.serve(async (req) => {
  const app = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg } = await app.from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
  if (!cfg?.value || req.headers.get("x-auto-key") !== cfg.value) return json({ error: "unauthorized" }, 401);
  const osKey = Deno.env.get("OS_SERVICE_KEY") || "";
  if (!osKey) return json({ error: "OS_SERVICE_KEY 미설정" }, 503);
  const os = createClient(Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co", osKey, { auth: { persistSession: false } });
  const dry = (await req.json().catch(() => ({})))?.dry_run === true;
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

  const { data: states, error } = await app.rpc("tax_watch_state");
  if (error) return json({ error: error.message }, 500);
  const out: unknown[] = [];
  for (const st of (states ?? []) as BranchState[]) {
    try {
      const { data: b, error: be } = await os.from("branches").select("id").eq("name", st.branch).maybeSingle();
      if (be || !b) throw new Error(be?.message ?? "153OS 지점 없음");
      const month = addDay(today, -30);
      const from = st.since > month ? st.since : month;
      const rows: TaxSaleRow[] = [];
      for (let a = 0; a < 20000; a += 1000) {
        const { data, error: se } = await os
          .from("sales_entries")
          .select("sale_date, member_name, product, payment_method, amount")
          .eq("branch_id", (b as { id: string }).id)
          .gte("sale_date", from)
          .lte("sale_date", today)
          .order("sale_date")
          .order("id")
          .range(a, a + 999);
        if (se) throw new Error(se.message);
        for (const r of data ?? [])
          rows.push({ day: r.sale_date, member: r.member_name ?? "", product: r.product ?? "", method: r.payment_method ?? "", amount: Number(r.amount) || 0 });
        if ((data ?? []).length < 1000) break;
      }
      const msgs = watchMessages({
        today,
        branchShort: st.branch.replace("153복싱짐 ", ""),
        groups: cashGroups(rows),
        marks: new Map(st.marks.map((m) => [m.key, m])),
        dues: taxDues(today, addDay(today, 8)),
        doneDues: new Set(st.done),
        todos: st.todos,
        sent: new Set(st.sent),
      });
      let sent = 0;
      if (!dry)
        for (const m of msgs) {
          const { data: n, error: ne } = await app.rpc("tax_watch_notify", { p_branch: st.branch, p_keys: m.keys, p_title: m.title, p_body: m.body });
          if (ne) throw new Error(ne.message);
          sent += Number(n) || 0;
        }
      out.push({ branch: st.branch, rows: rows.length, messages: msgs.length, sent });
    } catch (e) {
      console.error("tax-watch", st.branch, (e as Error).message);
      out.push({ branch: st.branch, error: true });
    }
  }
  return json({ ok: true, dry_run: dry, today, result: out });
});

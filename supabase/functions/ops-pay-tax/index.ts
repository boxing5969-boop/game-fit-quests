// 세무 담당자 급여 카톡 (2026-12-04)
// 크론(매일 09:27 KST · x-auto-key) → 지난달 급여 내역을 153OS 워커 /api/external/payroll-kakao 로 넘긴다.
//   - 「초안」: 그 달 첫 실행(1일)에 한 번 — 소득세는 예상치
//   - 「확정」: 근무자 전원 명세 확정(ops_pay_confirms)이 끝난 날 한 번
//   - 보낼 지점 = 153OS 쪽 PAYROLL_TAX_CONTACTS 에 세무 담당자가 있는 지점(지금 선릉역점). 받는 번호는 153OS 만 안다.
// 글은 앱 근무 탭과 같은 셈(_shared/opsPayTax.bundle.js = src/lib/opsPayTax.ts 묶음). PT 수당은 넣지 않는다.
// body { branch?, month?: 'YYYY-MM', dry?: true } — dry 면 보내지 않고 글자 수 · 사람 수만(이름 · 금액 없음).
// 로그에는 지점 · 결과 코드만.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildPayTaxText } from "../_shared/opsPayTax.bundle.js";

const TAX_BRANCHES = ["153복싱짐 선릉역점"];
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

const prevMonthKst = () => {
  const now = new Date(Date.now() + 9 * 3600_000);
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth(); // 0-based → 지난달
  const d = new Date(Date.UTC(m === 0 ? y - 1 : y, m === 0 ? 11 : m - 1, 1));
  return d.toISOString().slice(0, 10);
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "METHOD" }, 405);
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const app = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });

  const autoKey = req.headers.get("x-auto-key") || "";
  const { data: cfg } = await app.from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
  if (!autoKey || !cfg?.value || autoKey !== cfg.value) return json({ ok: false, code: "FORBIDDEN" }, 403);

  const OS_API_URL = (Deno.env.get("OS_API_URL") || "https://153-boxing-os-api.boxing5969.workers.dev").replace(/\/+$/, "");
  const OS_PARTNER_KEY = Deno.env.get("OS_PARTNER_KEY") || "";

  const body: any = await req.json().catch(() => ({}));
  const dry = body?.dry === true;
  const month = MONTH.test(String(body?.month ?? "")) ? `${body.month}-01` : prevMonthKst();
  const branches = body?.branch ? TAX_BRANCHES.filter((b) => b === body.branch) : TAX_BRANCHES;
  const out: any[] = [];

  for (const branch of branches) {
    const { data, error } = await app.rpc("_ops_pay_tax_data", { p_branch: branch, p_month: month });
    if (error || !data) {
      console.error("[ops-pay-tax] data", branch, error?.code);
      out.push({ branch, code: "DATA_FAILED" });
      continue;
    }
    const sent: string[] = data.sent ?? [];
    if (sent.includes("tax_final")) {
      out.push({ branch, code: "ALREADY_FINAL" });
      continue;
    }
    const kind: "draft" | "final" | null = data.left === 0 ? "final" : sent.includes("tax_draft") ? null : "draft";
    if (!kind) {
      out.push({ branch, code: "WAIT_CONFIRM", left: data.left });
      continue;
    }
    const r = buildPayTaxText(
      { branch, month: data.month, today: data.today, staff: data.staff, rules: data.rules, entries: data.entries, checkins: data.checkins, terms: data.terms, confirms: data.confirms },
      kind,
    );
    if (!r) {
      out.push({ branch, code: "NO_PAY" });
      continue;
    }
    if (dry) {
      out.push({ branch, code: "DRY", kind, chars: r.text.length, people: r.people, left: data.left });
      continue;
    }
    if (!OS_PARTNER_KEY) {
      out.push({ branch, code: "OS_NOT_CONFIGURED" });
      continue;
    }
    // 먼저 기록(두 번 보내지 않게) → 보내기 실패면 기록을 지워 다음 날 다시
    const logKind = `tax_${kind}`;
    const { error: insErr } = await app.from("ops_pay_remind_log").insert({ branch_name: branch, month: data.month, kind: logKind });
    if (insErr) {
      out.push({ branch, code: "ALREADY_SENT", kind });
      continue;
    }
    let ok = false;
    let status = 0;
    try {
      const res = await fetch(`${OS_API_URL}/api/external/payroll-kakao`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Partner-Key": OS_PARTNER_KEY },
        body: JSON.stringify({ branch_name: branch, text: r.text }),
      });
      status = res.status;
      const j: any = await res.json().catch(() => null);
      ok = res.ok && j?.success !== false;
    } catch (_e) {
      ok = false;
    }
    if (!ok) {
      await app.from("ops_pay_remind_log").delete().eq("branch_name", branch).eq("month", data.month).eq("kind", logKind);
      console.error("[ops-pay-tax] send failed", branch, kind, status);
      out.push({ branch, code: "SEND_FAILED", kind, status });
      continue;
    }
    console.log("[ops-pay-tax] sent", branch, kind, r.text.length);
    out.push({ branch, code: "SENT", kind, chars: r.text.length, people: r.people });
  }
  return json({ ok: true, month, results: out });
});

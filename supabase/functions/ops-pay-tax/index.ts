// 세무 담당자 급여 카톡 (2026-12-04)
// 크론(매일 09:27 KST · x-auto-key) → 지난달 급여 내역을 153OS 워커 /api/external/payroll-kakao 로 넘긴다.
//   - 매월 1일(그 달 첫 실행) 지난달 「급여 지급 내역」 한 번 — 대표님이 그 금액대로 입금하고 세무 담당자는 그대로 신고(2026-12-04 대표님)
//   - 보내기가 실패하면 기록을 지워 다음 날 크론이 다시 보낸다(달마다 한 번만)
//   - 보낼 지점 = 153OS 쪽 PAYROLL_TAX_CONTACTS 에 세무 담당자가 있는 지점(지금 선릉역점). 받는 번호는 153OS 만 안다.
// 글은 앱 근무 탭과 같은 셈(_shared/opsPayTax.bundle.js = src/lib/opsPayTax.ts 묶음). PT 수당은 넣지 않는다.
// 153OS 가 세무 담당자와 함께 대표님께도 같은 글을 한 통 보낸다(사본 · 2026-12-04).
// body { branch?, month?: 'YYYY-MM', dry?: true, owner_copy?: true, resend?: true } — owner_copy 면 이미 보낸 달도 대표님 사본만 다시(기록 안 남김). — dry 면 보내지 않고 글자 수 · 사람 수만(이름 · 금액 없음).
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
  const ownerCopy = body?.owner_copy === true;
  // resend — 근무 탭을 고친 뒤 그 달을 「수정본」으로 세무 담당자 + 대표님께 다시(2026-12-04)
  const resend = body?.resend === true;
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
    const { data: done } = await app.from("ops_pay_remind_log").select("kind").eq("branch_name", branch).eq("month", data.month).eq("kind", "tax_monthly").maybeSingle();
    if (done && !ownerCopy && !resend) {
      out.push({ branch, code: "ALREADY_SENT" });
      continue;
    }
    // PT 수당(차감 기록 기준) — 못 읽으면 PT 칸 없이 보내지 않고 멈춘다(세무 신고가 빠지지 않게)
    const { data: pt, error: ptErr } = await app.rpc("_ops_pay_tax_pt", { p_branch: branch, p_month: data.month });
    if (ptErr || !pt) {
      console.error("[ops-pay-tax] pt", branch, ptErr?.code);
      out.push({ branch, code: "PT_DATA_FAILED" });
      continue;
    }
    // 두루누리 체크(2026-12-04) — 표가 없으면(배포 전) 빈 목록으로 예전처럼
    const staffIds = (data.staff ?? []).map((x: any) => x.id);
    const { data: durunuri } = staffIds.length
      ? await app.from("ops_staff_durunuri").select("staff_id, from_month").in("staff_id", staffIds)
      : { data: [] };
    const r = buildPayTaxText(
      { branch, month: data.month, today: data.today, staff: data.staff, rules: data.rules, entries: data.entries, checkins: data.checkins, terms: data.terms, confirms: data.confirms, durunuri: durunuri ?? [], pt },
      { revised: resend && !!done },
    );
    if (!r) {
      out.push({ branch, code: "NO_PAY" });
      continue;
    }
    if (dry) {
      out.push({ branch, code: "DRY", chars: r.text.length, people: r.people, left: data.left });
      continue;
    }
    if (!OS_PARTNER_KEY) {
      out.push({ branch, code: "OS_NOT_CONFIGURED" });
      continue;
    }
    if (ownerCopy) {
      const res = await fetch(`${OS_API_URL}/api/external/payroll-kakao`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Partner-Key": OS_PARTNER_KEY },
        body: JSON.stringify({ branch_name: branch, text: r.text, to: "owner" }),
      }).catch(() => null);
      out.push({ branch, code: res?.ok ? "OWNER_COPY_SENT" : "OWNER_COPY_FAILED", status: res?.status ?? 0, chars: r.text.length });
      continue;
    }
    // 먼저 기록(두 번 보내지 않게) → 보내기 실패면 기록을 지워 다음 날 다시
    const logKind = "tax_monthly";
    const { error: insErr } = done ? { error: null } : await app.from("ops_pay_remind_log").insert({ branch_name: branch, month: data.month, kind: logKind });
    if (insErr) {
      out.push({ branch, code: "ALREADY_SENT" });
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
      if (!done) await app.from("ops_pay_remind_log").delete().eq("branch_name", branch).eq("month", data.month).eq("kind", logKind);
      console.error("[ops-pay-tax] send failed", branch, status);
      out.push({ branch, code: "SEND_FAILED", status });
      continue;
    }
    console.log("[ops-pay-tax] sent", branch, r.text.length);
    out.push({ branch, code: resend && done ? "RESENT" : "SENT", chars: r.text.length, people: r.people });
  }
  return json({ ok: true, month, results: out });
});

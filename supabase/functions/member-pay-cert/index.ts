// 회사 제출용 결제 확인서 — 회원이 내정보에서 자기 것만 받는다 (2026-12-08 대표님 「다음가자」)
//
// 흐름
//   1) 부른 사람의 토큰으로 앱 DB `my_payment_cert` 를 부른다 — 회원 토큰으로 부르니 auth.uid() 가 살아 있고,
//      그래서 **바디로 남의 user_id 를 받지 않는다**(구조적으로 자기 것만).
//   2) 거기서 받은 지점 · 이름 · 번호로 153OS `member_sales_history` 를 서버 키로 부른다.
//      브로제이 지점 = sales_entries(같은 지점 · 같은 이름 — 전화번호가 없다) · 칠금점 = 다짐(전화번호).
//   3) 기간 안으로 자르고 · 환불을 반영해 순액을 만들고 · 앱 결제 중복을 뺀다(logic.ts).
//   4) 동명이인이라 남의 결제가 섞일 수 있으면 **발급을 막는다**(브로제이 지점) — 공식 서류라서.
//   5) action:'issue' 면 문서번호를 받는다 — 합계는 **서버가 센 값**으로 기록한다(회원이 못 바꾸게).
//
// 관리자용 member-pass-history 는 건드리지 않았다. 읽기 전용(발급 기록만 남긴다) · verify_jwt = true.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { blockReason, buildRows, digits, srcOf } from "./logic.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 1100;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
  const OS_URL = Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co";
  const OS_KEY = Deno.env.get("OS_SERVICE_KEY") || "";

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ ok: false, why: "not_authenticated" }, 401);

  // 부른 사람 토큰으로 — auth.uid() 가 살아 있어야 본인 것만 나온다
  const me = createClient(SUPABASE_URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: who, error: whoErr } = await me.auth.getUser();
  if (whoErr || !who?.user) return json({ ok: false, why: "not_authenticated" }, 401);

  const body: any = await req.json().catch(() => ({}));
  const from = String(body?.from ?? "");
  const to = String(body?.to ?? "");
  const action = body?.action === "issue" ? "issue" : "preview";
  const showBirth = body?.show_birth !== false;
  if (!DAY.test(from) || !DAY.test(to) || to < from) return json({ ok: false, why: "range" });
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 > MAX_DAYS) {
    return json({ ok: false, why: "range" });
  }

  // 1) 앱 쪽 바탕 자료 (본인 · 발급기관 · 앱 결제)
  const { data: base, error: baseErr } = await me.rpc("my_payment_cert", { p_from: from, p_to: to });
  if (baseErr) {
    console.error("member-pay-cert my_payment_cert", baseErr.message);
    return json({ ok: false, why: "app_query_failed" }, 502);
  }
  if (!base?.on) return json({ ok: false, why: String(base?.why ?? "unavailable") });

  const profile = base.me ?? {};
  const branch = String(profile.branch ?? "");
  const name = String(profile.name ?? "");
  const phone = String(profile.phone ?? "");
  const phoneOk = digits(phone).length >= 10;

  // 2) 153OS 매출 — 금액의 정본
  let os: any = null;
  if (OS_KEY) {
    const osClient = createClient(OS_URL, OS_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await osClient.rpc("member_sales_history", {
      p_branch: branch,
      p_name: name,
      p_phone: phone,
      p_app_user_id: who.user.id,
    });
    if (error) {
      console.error("member-pay-cert os rpc", error.message);
      return json({ ok: false, why: "os_query_failed" }, 502);
    }
    os = data ?? null;
  }

  const matched = os?.matched ?? null;
  const hasApp = Array.isArray(base.app) && base.app.length > 0;

  // 3) 동명이인 — 브로제이 지점은 매출을 이름으로만 찾아 남의 결제가 섞일 수 있다
  if (OS_KEY) {
    const why = blockReason(matched, phoneOk);
    if (why === "same_name") {
      return json({
        ok: false,
        why: "same_name",
        same_name: Number(matched?.same_name ?? 0),
        branch,
      });
    }
    if (why === "no_match" && !hasApp) {
      return json({ ok: false, why: "no_match", branch });
    }
  }

  // 4) 기간 · 환불 · 앱 결제 중복
  const src = srcOf(matched, hasApp);
  const built = buildRows({ from, to, broj: os?.broj, dagym: os?.dagym, app: base.app, src });

  if (built.rows.length === 0) return json({ ok: false, why: "empty", branch, period: { from, to } });

  // 5) 발급 — 합계는 서버가 센 값으로 기록한다
  let doc: any = null;
  if (action === "issue") {
    const { data: issued, error: issueErr } = await me.rpc("my_payment_cert_issue", {
      p_from: from,
      p_to: to,
      p_total: Math.max(0, built.total),
      p_rows: built.rows.length,
      p_show_birth: showBirth,
      p_src: src,
    });
    if (issueErr) {
      console.error("member-pay-cert issue", issueErr.message);
      return json({ ok: false, why: "issue_failed" }, 502);
    }
    if (!issued?.ok) return json({ ok: false, why: "issue_blocked", message: String(issued?.why ?? "") });
    doc = issued;
  }

  return json({
    ok: true,
    me: {
      name,
      birth: showBirth ? (profile.birth ?? null) : null,
      phone: phone || null,
      branch,
      reg_on: profile.reg_on ?? null,
      membership_end: profile.membership_end ?? null,
    },
    employer: base.employer ?? null,
    period: { from, to },
    rows: built.rows,
    total: built.total,
    app_merged: built.appMerged,
    src,
    synced_at: matched?.synced_at ?? null,
    doc,
  });
});

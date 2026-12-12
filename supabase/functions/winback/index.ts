// 다시 시작 21일 건강습관 수강권 — 선물 문자 · 단계 알림 (2026-12-12 대표님 「앱에 붙여줘」 · 문서 88)
//
//   offer : { user_ids } — 데스크(대표님 · 관리자 · 그 지점 지점장)가 고른 대상에게 선물. 회원 토큰으로 winback_offer
//           (역할 · 대상 검사는 DB 가 한다) → 새로 만든 선물마다 153OS 예약 문자(마케팅 동의한 분만 · 08~21시).
//   tick  : x-auto-key 크론 — winback_auto_offer(자동 선물 스위치가 켜졌을 때만) → winback_tick(기한 지남 · 앱 알림 단계)
//           → winback_sms_due(단계 알림 스위치가 켜졌을 때만 · 다시 알림 · 끝 3일 전) 문자.
//   크론 등록은 대표님 확인 뒤(문서 88 「크론 켜기」).
// 같은 단계는 한 번만: 문자를 넣기 전에 winback_mark_sent(…'pending') 로 먼저 잡는다.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { WINBACK_STEP_LABEL, adSendAt, winbackSms, type WinbackStep } from "../_shared/winback21.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-auto-key",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

type Ctx = { app: any; os: any; now: Date; cfg: any };
type Due = { id: string; user_id: string; branch_name: string; name?: string | null; claim_until?: string | null; end_on?: string | null; visits?: number | null };

const NOTICE: Record<"remind" | "end3", (d: Due, c: any) => { title: string; body: string }> = {
  remind: (d) => ({ title: "🎁 21일 건강습관 수강권이 기다려요", body: `${(d.claim_until ?? "").slice(5).replace("-", "월 ")}일까지 수강권 탭에서 받을 수 있어요` }),
  end3: (d, c) => ({
    title: "21일 습관이 3일 남았어요",
    body: `지금까지 ${d.visits ?? 0}일 나오셨어요.${c.renew_benefit ? ` ${c.goal_visits}일을 채우시면 재등록 때 ${c.renew_benefit} 혜택을 드려요.` : " 이 습관, 이어서 가져가세요."}`,
  }),
};

/** 153OS 회원 · 마케팅 동의 */
async function osMember(os: any, uid: string): Promise<{ id: string; branch_id: string; consent: boolean } | null> {
  const { data: m } = await os.from("members").select("id, branch_id").eq("ranking_app_user_id", uid).is("deleted_at", null)
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (!m) return null;
  const { data: c } = await os.from("consent_records").select("agreed, revoked_at").eq("member_id", m.id).eq("consent_type", "marketing")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  return { id: String(m.id), branch_id: String(m.branch_id), consent: !!c?.agreed && !c?.revoked_at };
}

async function mark(app: any, id: string, step: string, how: string, msgId: string | null, note: string | null) {
  await app.rpc("winback_mark_sent", { p_id: id, p_step: step, p_how: how, p_msg_id: msgId, p_note: note });
}

/** 한 사람 한 단계 — 앱 알림(gift 는 DB 가 이미 남김) + 동의한 분께 문자 */
async function sendStep(ctx: Ctx, d: Due, step: WinbackStep): Promise<string> {
  const { app, os, cfg, now } = ctx;
  await mark(app, d.id, step, "pending", null, null);
  if (step !== "gift") {
    const n = NOTICE[step](d, cfg);
    await app.from("notifications").insert({ user_id: d.user_id, title: n.title, body: n.body, link: "/membership?gift=1" });
  }
  let name = d.name ?? "";
  if (!name) {
    const { data: p } = await app.from("profiles").select("name").eq("user_id", d.user_id).maybeSingle();
    name = p?.name ?? "";
  }
  const m = await osMember(os, d.user_id);
  if (!m) { await mark(app, d.id, step, "app", null, "no_os_member"); return "app"; }
  if (!m.consent) { await mark(app, d.id, step, "app", null, "no_consent"); return "app"; }
  const content = winbackSms(step, {
    name, branchName: d.branch_name, claimUntil: d.claim_until, endOn: d.end_on, visits: d.visits,
    passDays: cfg.pass_days, goalVisits: cfg.goal_visits, renewBenefit: cfg.renew_benefit, optoutLine: cfg.optout_line,
  });
  const { data: msg, error } = await os.from("scheduled_messages").insert({
    branch_id: m.branch_id,
    name: `21일 습관 ${WINBACK_STEP_LABEL[step]} · ${name || "회원"}`,
    content,
    channel: "sms",
    target_type: "member",
    target_member_id: m.id,
    scheduled_at: adSendAt(now).toISOString(),
    status: "pending",
  }).select("id").single();
  if (error || !msg) { await mark(app, d.id, step, "app", null, "sms_failed: " + String(error?.message ?? "").slice(0, 120)); return "failed"; }
  await mark(app, d.id, step, "sms", String(msg.id), null);
  return "sms";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
    const OS_URL = Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co";
    const OS_KEY = Deno.env.get("OS_SERVICE_KEY") || "";
    if (!OS_KEY) return json({ ok: false, code: "OS_NOT_CONFIGURED", message: "153OS 연결 키가 없어요" }, 500);
    const app = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
    const os = createClient(OS_URL, OS_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "");
    const { data: cfg } = await app.from("winback_settings").select("*").eq("id", 1).maybeSingle();
    if (!cfg) return json({ ok: false, code: "NO_SETTINGS" }, 500);
    const ctx: Ctx = { app, os, now: new Date(), cfg };

    // 크론
    const autoKey = req.headers.get("x-auto-key") || "";
    if (autoKey) {
      const { data: k } = await app.from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
      if (!k?.value || k.value !== autoKey) return json({ ok: false, code: "unauthorized" }, 401);
      if (action !== "tick") return json({ ok: false, code: "bad_action" }, 400);
      const out: Record<string, number> = {};
      const add = (k2: string) => { out[k2] = (out[k2] ?? 0) + 1; };
      const { data: auto } = await app.rpc("winback_auto_offer");
      for (const g of (auto ?? []) as Due[]) add("gift_" + await sendStep(ctx, g, "gift"));
      const { data: tick } = await app.rpc("winback_tick");
      const { data: due } = await app.rpc("winback_sms_due");
      for (const d of (due ?? []) as (Due & { step: "remind" | "end3" })[]) add(d.step + "_" + await sendStep(ctx, d, d.step));
      return json({ ok: true, tick, sent: out });
    }

    // 데스크 — 회원 토큰으로 DB 함수를 불러 역할 · 대상 검사를 DB 에 맡긴다
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth) return json({ ok: false, code: "not_authenticated" }, 401);
    const asUser = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    if (action === "offer") {
      const ids = (Array.isArray(body?.user_ids) ? body.user_ids : []).map(String).slice(0, 200);
      if (ids.length === 0) return json({ ok: false, code: "NO_ONE", message: "고른 회원이 없어요" });
      const { data: made, error } = await asUser.rpc("winback_offer", { p_user_ids: ids });
      if (error) {
        const code = /FORBIDDEN/.test(error.message) ? "FORBIDDEN" : "FAILED";
        return json({ ok: false, code, message: code === "FORBIDDEN" ? "대표님 · 관리자 · 그 지점 지점장만 보낼 수 있어요" : "선물을 만들지 못했어요" }, code === "FORBIDDEN" ? 403 : 500);
      }
      const res = { sms: 0, app: 0, failed: 0 };
      for (const g of (made ?? []) as Due[]) {
        const r = await sendStep(ctx, g, "gift");
        res[r as keyof typeof res] += 1;
      }
      return json({ ok: true, made: (made ?? []).length, ...res, send_at: adSendAt(ctx.now).toISOString() });
    }
    return json({ ok: false, code: "bad_action" }, 400);
  } catch (e) {
    return json({ ok: false, code: "error", message: String((e as Error)?.message ?? e).slice(0, 200) }, 500);
  }
});

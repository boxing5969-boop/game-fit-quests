import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// 회원 본인 아이디(이메일)·비밀번호 변경 — 최초 로그인 후 자율 변경(권장).
// 가입 이메일이 가짜({아이디}@153rankup.app)라 self updateUser 이메일 변경은 확인메일에 막힘 →
// 서비스롤 admin.updateUserById 로 즉시 변경(email_confirm) 후 must_change_credentials 해제.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user }, error: uErr } = await caller.auth.getUser();
    if (uErr || !user) return json({ error: "로그인이 필요합니다." }, 401);

    const body = await req.json();
    const newUsername = String(body?.newUsername ?? "").toLowerCase().trim();
    const newPassword = String(body?.newPassword ?? "");
    if (!/^[a-z0-9_]{4,20}$/.test(newUsername)) {
      return json({ error: "아이디는 영문·숫자·밑줄(_) 4~20자만 가능합니다." }, 400);
    }
    // 전화번호 모양 아이디는 그 번호 주인의 자동 계정과 겹친다 — 가입 · 넘겨받기와 같은 규칙 (2026-12-28)
    if (/^0\d{9,10}$/.test(newUsername)) {
      return json({ error: "전화번호는 아이디로 쓸 수 없어요. 다른 아이디를 정해 주세요." }, 400);
    }
    if (newPassword.length < 6) {
      return json({ error: "비밀번호는 6자 이상이어야 합니다." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    // 처음 받은 계정이 아니면 — 아이디 계정만 · 방금(5분 안) 비밀번호로 다시 로그인한 때만
    const { data: prof, error: pErr } = await admin
      .from("profiles").select("must_change_credentials").eq("user_id", user.id).maybeSingle();
    if (pErr) return json({ error: "처리 중 오류가 발생했습니다. 다시 시도해주세요." }, 500);
    if (prof?.must_change_credentials !== true) {
      if (!(user.email || "").endsWith("@153rankup.app")) {
        return json({ error: "카카오나 구글로 로그인하는 계정이라 바꿀 아이디가 없어요." }, 400);
      }
      const last = Date.parse(user.last_sign_in_at || "");
      if (!Number.isFinite(last) || Date.now() - last > 5 * 60_000) {
        return json({ error: "지금 비밀번호를 다시 확인해 주세요." }, 400);
      }
    }
    const newEmail = `${newUsername}@153rankup.app`;

    const { error: upErr } = await admin.auth.admin.updateUserById(user.id, {
      email: newEmail,
      password: newPassword,
      email_confirm: true,
    });
    if (upErr) {
      const dup = /already|registered|exists|duplicate/i.test(upErr.message || "");
      return json({ error: dup ? "이미 사용 중인 아이디입니다." : ("변경 실패: " + (upErr.message || "")) }, 400);
    }

    const { error: saveErr } = await admin
      .from("profiles")
      .update({ must_change_credentials: false, email: newEmail })
      .eq("user_id", user.id);
    if (saveErr) console.error("change-credentials profiles:", saveErr.message); // 로그인 정보는 이미 바뀌었다 — 실패로 답하면 옛 아이디로 헷갈린다

    return json({ ok: true });
  } catch (e) {
    console.error("change-credentials error:", e);
    return json({ error: "처리 중 오류가 발생했습니다. 다시 시도해주세요." }, 500);
  }
});

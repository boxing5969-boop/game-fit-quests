// 얼굴 출석 키오스크 키 — 전체관리자(대표님 계정)만 보기 · 발급
//   (2026-11-30 대표님 「이키도 마이복서153에서 관리자인 나만 발급할수있도록 설정해줘 간편하게 확인할수있게」)
//
// 전체관리자 대시보드 「키오스크 키」 칸(src/components/admin/FaceKioskKeysPanel.tsx)이 부른다.
//   1) 부른 사람이 앱의 super_admin 인지 확인한다 — admin · 지점장 · 코치 · 회원은 403.
//   2) 키는 153OS internal_config `face_kiosk_key:<153OS 지점 id>`(16진수 48자 · 지점마다 하나).
//      153OS 서버 키(OS_SERVICE_KEY — 서버에만 있다)로만 읽고 쓴다. 153OS 키오스크 확인은 요청마다 이 표를 읽어서
//      새로 발급하면 옛 키는 바로 안 된다(앱 face-kiosk 는 맞은 키를 10분까지 기억하지만 153OS 가 먼저 막는다).
//   action list   — 지점 · 키 있음 · 바꾼 시각 · 키오스크 주소 코드(키 값은 안 보낸다)
//          reveal — 한 지점 키 값(누를 때만)
//          issue  — 새 키 만들기(confirm: true 필요) — 그 지점 패드에 새 키를 다시 넣어야 한다
//   키 값은 로그에 남기지 않는다(누가 · 무엇을 · 어느 지점만) · 응답은 저장 금지(no-store).
// verify_jwt = true (로그인한 앱 사용자만 — 그다음 super_admin 확인).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), {
    status: s,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const KEY_PREFIX = "face_kiosk_key:"; // 153OS workers/api/src/routes/faceAccess.ts · kioskSettings.ts 와 같은 이름
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 새 키 — 24바이트 무작위 → 16진수 48자(지금 키들과 같은 모양) */
function newKioskKey(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

type OsBranch = { id: string; name: string };
type AppBranch = { name: string | null; code: string | null };
type KeyRow = { key: string; updated_at: string | null };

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
    .from("user_roles")
    .select("role")
    .eq("user_id", who.user.id)
    .eq("role", "super_admin")
    .limit(1);
  if (roleErr) return json({ error: "role_check_failed" }, 500);
  if (!roles?.length) return json({ error: "forbidden" }, 403);

  const body = (await req.json().catch(() => ({}))) as { action?: unknown; branch_id?: unknown; confirm?: unknown };
  const action = String(body?.action ?? "");
  const os = createClient(OS_URL, OS_KEY, { auth: { persistSession: false } });

  try {
    // ── 지점 목록 · 키 있음(값은 안 보냄) ──
    if (action === "list") {
      const [osB, keys, appB] = await Promise.all([
        os.from("branches").select("id, name"),
        os.from("internal_config").select("key, updated_at").like("key", `${KEY_PREFIX}%`).not("value", "is", null).neq("value", ""),
        app.from("branches").select("name, code"),
      ]);
      if (osB.error || keys.error || appB.error) {
        console.error("face-kiosk-admin list", osB.error?.code ?? "-", keys.error?.code ?? "-", appB.error?.code ?? "-");
        return json({ error: "os_query_failed" }, 502);
      }
      // 153OS 지점 이름 = 앱 지점 이름(2026-11-25 확인) → 앱 지점 코드가 키오스크 주소(/face-kiosk/<코드>)
      const codeByName = new Map(
        ((appB.data ?? []) as AppBranch[])
          .filter((b) => b.name && b.code)
          .map((b) => [String(b.name).trim(), String(b.code)] as const),
      );
      const keyAt = new Map(((keys.data ?? []) as KeyRow[]).map((k) => [k.key.slice(KEY_PREFIX.length), k.updated_at] as const));
      const branches = ((osB.data ?? []) as OsBranch[])
        .map((b) => ({
          branch_id: b.id,
          name: b.name,
          code: codeByName.get(String(b.name).trim()) ?? null,
          has_key: keyAt.has(b.id),
          key_updated_at: keyAt.get(b.id) ?? null,
        }))
        .filter((r) => r.code || r.has_key) // 아직 안 연 지점(앱 코드 · 키 둘 다 없음)은 빼기
        .sort((a, b) => a.name.localeCompare(b.name, "ko"));
      return json({ ok: true, branches });
    }

    if (action === "reveal" || action === "issue") {
      const branchId = String(body?.branch_id ?? "");
      if (!UUID_RE.test(branchId)) return json({ error: "bad_branch" }, 400);
      const { data: b, error: bErr } = await os.from("branches").select("id, name").eq("id", branchId).maybeSingle();
      if (bErr) return json({ error: "os_query_failed" }, 502);
      if (!b) return json({ error: "no_branch" }, 404);
      const branch = b as OsBranch;

      // ── 키 보기 ──
      if (action === "reveal") {
        const { data: row, error } = await os
          .from("internal_config")
          .select("value, updated_at")
          .eq("key", `${KEY_PREFIX}${branchId}`)
          .maybeSingle();
        if (error) return json({ error: "os_query_failed" }, 502);
        const key = typeof row?.value === "string" ? row.value : "";
        console.log(JSON.stringify({ ev: "face_kiosk_key", action, branch_id: branchId, by: who.user.id, found: !!key }));
        if (!key) return json({ ok: false, code: "NO_KEY" });
        return json({ ok: true, branch_name: branch.name, key, key_updated_at: row?.updated_at ?? null });
      }

      // ── 새로 발급 ──
      if (body?.confirm !== true) return json({ error: "confirm_required" }, 400);
      const key = newKioskKey();
      const now = new Date().toISOString();
      const { error } = await os
        .from("internal_config")
        .upsert({ key: `${KEY_PREFIX}${branchId}`, value: key, updated_at: now }, { onConflict: "key" });
      console.log(JSON.stringify({ ev: "face_kiosk_key", action, branch_id: branchId, by: who.user.id, ok: !error }));
      if (error) return json({ error: "os_write_failed" }, 502);
      return json({ ok: true, branch_name: branch.name, key, key_updated_at: now });
    }

    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    console.error("face-kiosk-admin", e instanceof Error ? e.message : "error");
    return json({ error: "server_error" }, 500);
  }
});

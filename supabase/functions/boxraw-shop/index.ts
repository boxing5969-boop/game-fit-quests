// 153 × 복스로우(BOXRAW) 코치 제품 지원 — 복스로우 한국 사이트(kr.boxraw.com) 상품 · 재고 (2026-12-16 · 작업판 myboxer:boxraw · 문서 92)
//   GET  ?a=stock&code=1ea59v86e  그 상품(색상)의 사이즈별 재고 — 코치 주문 페이지(public/boxraw)가 상품을 열 때 부른다.
//                                 3분 안에 본 상품은 DB 값 그대로 · 사이트를 1분에 120번 넘게 부르면 잠깐 DB 값으로.
//                                 로그인 없음 · 품절 · 얼마 안 남음(2개 이하) · 남은 수량(살 수 있는 사이즈 · 12/16 23:31부터).
//   POST {"a":"sync"}             사이트맵 상품을 6시간 넘게 안 본 것부터 30개씩 새로 받기 · 남으면 스스로 이어 부름(최대 20번 · 받은 쪽은 바로 202).
//                                 x-auto-key = internal_sync_config.auto_sync_key — 크론 boxraw-shop-sync(매일 05:43 KST) · 클로드가 SQL 로 부름.
//   verify_jwt = false. DB 쓰기는 이 함수의 service role 만(boxraw_products · boxraw_meta).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { baseOf, CODE_RE, firstCodeByBase, parseProductPage, type ProductRow, publicSizes, SITE, sitemapCodes } from "./logic.ts";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-auto-key",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", ...CORS } });

const UA = "Mozilla/5.0 (compatible; 153boxing-coach-order/1.0; +https://myboxer153.com/boxraw)";
const STOCK_FRESH_MS = 3 * 60 * 1000;
const SYNC_STALE_MS = 6 * 60 * 60 * 1000;
const SYNC_BATCH = 30;
const SYNC_MAX_DEPTH = 20;

async function fetchText(url: string, ms = 10000): Promise<{ status: number; text: string }> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xml;q=0.9,*/*;q=0.8" }, signal: ac.signal });
    return { status: r.status, text: await r.text() };
  } finally {
    clearTimeout(t);
  }
}

const pub = (row: any) =>
  row ? { c: row.code, p: row.price, bp: row.base_price, s: publicSizes(row.sizes, row.price, row.base_price), t: row.checked_at, active: row.active !== false } : null;

async function upsertRows(app: any, rows: ProductRow[], nowIso: string) {
  if (!rows.length) return;
  const { error } = await app
    .from("boxraw_products")
    .upsert(rows.map((r) => ({ ...r, active: true, checked_at: nowIso })), { onConflict: "code" });
  if (error) throw new Error("upsert: " + error.message);
}

async function stock(app: any, code: string) {
  if (!CODE_RE.test(code)) return json({ ok: false, code: "BAD_CODE" }, 400);
  const { data: row } = await app
    .from("boxraw_products")
    .select("code, price, base_price, sizes, checked_at, active")
    .eq("code", code)
    .maybeSingle();
  if (row && Date.now() - Date.parse(row.checked_at) < STOCK_FRESH_MS) return json({ ok: true, cached: true, item: pub(row) });

  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await app.from("boxraw_products").select("code", { count: "exact", head: true }).gte("checked_at", since);
  if ((count ?? 0) > 120 && row) return json({ ok: true, cached: true, busy: true, item: pub(row) });

  try {
    const r = await fetchText(`${SITE}/product/${code}`, 8000);
    const rows = r.status === 200 ? parseProductPage(r.text) : null;
    const nowIso = new Date().toISOString();
    if (!rows || !rows.length) {
      if (r.status === 404 && row) {
        await app.from("boxraw_products").update({ active: false, checked_at: nowIso }).eq("base", baseOf(code));
        return json({ ok: true, gone: true, item: pub({ ...row, active: false }) });
      }
      return json({ ok: true, cached: true, stale: true, item: pub(row) });
    }
    await upsertRows(app, rows, nowIso);
    const mine = rows.find((x) => x.code === code);
    if (!mine) {
      // 그 색상만 없어짐
      await app.from("boxraw_products").update({ active: false, checked_at: nowIso }).eq("code", code);
      return json({ ok: true, gone: true, item: pub(row ? { ...row, active: false } : null) });
    }
    return json({ ok: true, item: pub({ ...mine, active: true, checked_at: nowIso }) });
  } catch (e) {
    return json({ ok: true, cached: true, stale: true, item: pub(row), err: String((e as Error)?.message ?? e).slice(0, 120) });
  }
}

async function syncBatch(app: any) {
  const sm = await fetchText(`${SITE}/sitemap.xml`, 15000);
  if (sm.status !== 200) throw new Error("sitemap " + sm.status);
  const first = firstCodeByBase(sitemapCodes(sm.text));
  if (first.size === 0) throw new Error("sitemap empty");

  const { data: rows, error } = await app.from("boxraw_products").select("base, checked_at, active").limit(5000);
  if (error) throw new Error(error.message);
  const last = new Map<string, number>();
  for (const r of rows ?? []) {
    const t = Date.parse(r.checked_at);
    const prev = last.get(r.base);
    if (prev === undefined || t < prev) last.set(r.base, t);
  }
  const now = Date.now();
  const todo = [...first.entries()]
    .map(([b, c]) => ({ b, c, t: last.get(b) ?? 0 }))
    .filter((x) => now - x.t > SYNC_STALE_MS)
    .sort((a, b) => a.t - b.t);
  const batch = todo.slice(0, SYNC_BATCH);
  const nowIso = new Date().toISOString();
  let ok = 0;
  let fail = 0;
  for (let i = 0; i < batch.length; i += 4) {
    await Promise.all(batch.slice(i, i + 4).map(async (x) => {
      try {
        const r = await fetchText(`${SITE}/product/${x.c}`, 10000);
        const parsed = r.status === 200 ? parseProductPage(r.text) : null;
        if (parsed && parsed.length) {
          await upsertRows(app, parsed, nowIso);
          ok += 1;
        } else {
          fail += 1;
          // 이미 있던 상품이 안 읽히면 시각만 찍어 다음 차례로 (같은 상품에서 맴돌지 않게)
          if (last.has(x.b)) await app.from("boxraw_products").update({ checked_at: nowIso }).eq("base", x.b);
        }
      } catch {
        fail += 1;
      }
    }));
  }
  // 사이트맵에서 사라진 상품 → 숨김
  const gone = [...last.keys()].filter((b) => !first.has(b));
  if (gone.length) await app.from("boxraw_products").update({ active: false }).in("base", gone).eq("active", true);
  return { processed: batch.length, ok, fail, remaining: todo.length - batch.length, total: first.size, gone: gone.length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const app = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
  const url = new URL(req.url);

  if (req.method === "GET") {
    const a = url.searchParams.get("a");
    if (a === "stock") return await stock(app, (url.searchParams.get("code") || "").trim());
    if (a === "ping") return json({ ok: true });
    return json({ ok: false, code: "BAD_ACTION" }, 400);
  }
  if (req.method !== "POST") return json({ ok: false, code: "BAD_METHOD" }, 405);

  const key = req.headers.get("x-auto-key") || "";
  const { data: cfg } = await app.from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
  if (!key || !cfg?.value || key !== cfg.value) return json({ error: "forbidden" }, 403);
  const body = await req.json().catch(() => ({}));
  if (body?.a !== "sync") return json({ ok: false, code: "BAD_ACTION" }, 400);
  const depth = Math.max(0, Math.min(SYNC_MAX_DEPTH, Number(body?.depth ?? 0) || 0));

  const run = async () => {
    const res = await syncBatch(app);
    const at = new Date().toISOString();
    await app.from("boxraw_meta").upsert({ key: "sync", value: { ...res, depth, at, source: body?.source ?? null }, updated_at: at });
    if (res.remaining > 0 && res.ok > 0 && depth < SYNC_MAX_DEPTH) {
      // 다음 30개 — 받은 쪽이 바로 202 를 돌려주니 오래 기다리지 않는다
      await fetch(`${SUPABASE_URL}/functions/v1/boxraw-shop`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-auto-key": key },
        body: JSON.stringify({ a: "sync", depth: depth + 1, bg: true, source: body?.source ?? null }),
      }).catch(() => null);
    }
    return res;
  };

  const er = (globalThis as any).EdgeRuntime;
  if (body?.bg && er?.waitUntil) {
    er.waitUntil(run().catch(async (e: unknown) => {
      const at = new Date().toISOString();
      await app.from("boxraw_meta").upsert({ key: "sync_error", value: { msg: String((e as Error)?.message ?? e).slice(0, 200), depth, at }, updated_at: at });
    }));
    return json({ ok: true, started: true, depth }, 202);
  }
  try {
    const res = await run();
    return json({ ok: true, depth, ...res });
  } catch (e) {
    return json({ ok: false, code: "SYNC_FAILED", msg: String((e as Error)?.message ?? e).slice(0, 200) }, 502);
  }
});

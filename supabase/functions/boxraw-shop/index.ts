// 153 × 복스로우(BOXRAW) 코치 제품 지원 — 복스로우 한국 사이트(kr.boxraw.com) 상품 · 재고 (2026-12-16 · 작업판 myboxer:boxraw · 문서 92)
//   GET  ?a=stock&code=1ea59v86e  그 상품(색상)의 사이즈별 재고 — 코치 주문 페이지(public/boxraw)가 상품을 열 때 부른다.
//                                 3분 안에 본 상품은 DB 값 그대로 · 사이트를 1분에 120번 넘게 부르면 잠깐 DB 값으로.
//                                 로그인 없음 · 품절 · 얼마 안 남음(2개 이하) · 남은 수량(살 수 있는 사이즈 · 12/16 23:31부터).
//   POST {"a":"sync"}             사이트맵 상품을 6시간 넘게 안 본 것부터 30개씩 새로 받기 · 남으면 스스로 이어 부름(최대 20번 · 받은 쪽은 바로 202).
//                                 x-auto-key = internal_sync_config.auto_sync_key — 크론 boxraw-shop-sync(매일 05:43 KST) · 클로드가 SQL 로 부름.
//   POST {"a":"paypic", round, key, name, pin, image}  코치(관장님) 차액 이체 사진 — 이름 · 번호를 boxraw_mine 으로 확인한 뒤
//                                 비공개 저장소 boxraw-pay 에 올리고 boxraw_pay_proof_put(기록 · 대표님 알림). 사진은 data:image/(jpeg|png|webp) · 4MB 까지.
//   POST {"a":"paypic_url", id}   현황판 「사진 보기」 — 사용자 토큰(Authorization)으로 boxraw_pay_proof_path(대표님 · 관리자만) → 10분 서명 주소.
//   POST {"a":"watch"}            품절 감시(12/17 대표님 「동의한사람은 니가 추천한대로 자동으로 바꾸고 만약 동의를 안한코치는 후보를 보내
//                                 코치가 눌러 확정하게하자」) — x-auto-key · 크론 boxraw-shop-watch(매시 21 · 51분 · bg 로 바로 202).
//                                 ① 열린 회차 목록의 옷(boxraw_watch_codes) 재고를 사이트에서 새로(10분 안에 본 건 그대로)
//                                 ② boxraw_watch_run(false) — 후보 코드 · 인기순이 묵은 섹션 → 섹션 인기순(/catalog/<섹션> 한 쪽 24개 · 6쪽까지)
//                                    → boxraw_pop_set → 미리 보기 한 번 더 → 후보 재고도 새로
//                                 ③ boxraw_watch_run(true) — 동의 = 1순위 후보로 바꿈 · 미동의 = 품절 + 후보 3개 · 다시 들어오면 원래대로
//                                 ④ boxraw_notices_claim(08~21시만) — 앱 알림은 DB 가 바로(번호가 같은 계정) · 문자는 여기서 153OS
//                                    예약 문자 '번호 줄'(12/17 · target_kind partner — 회원 기록이 없어도 그 번호로 · 보내는 지점은
//                                    번호 문자를 켠 지점(지금 선릉역점) · 열쇠 boxraw:<알림 id> 로 한 번만) → boxraw_notice_done
//                                 결과는 boxraw_meta 'watch' · 실패는 'watch_error'.
//   verify_jwt = false. DB 쓰기는 이 함수의 service role 만(boxraw_products · boxraw_meta · 이체 사진 · 알림 결과).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  baseOf, catalogCodes, CODE_RE, firstCodeByBase, imageBytes, parseProductPage, phoneForms, type ProductRow, publicSizes, SECTION_RE, SITE,
  sitemapCodes,
} from "./logic.ts";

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

const PAY_BUCKET = "boxraw-pay";

async function payPic(app: any, body: any) {
  const img = imageBytes(String(body?.image ?? ""));
  if (!img) return json({ ok: false, code: "BAD_IMAGE" }, 400);
  const { data: mine, error } = await app.rpc("boxraw_mine", {
    p_round: String(body?.round ?? ""),
    p_key: String(body?.key ?? ""),
    p_name: String(body?.name ?? ""),
    p_pin: String(body?.pin ?? ""),
  });
  if (error) return json({ ok: false, code: "CHECK_FAILED" }, 500);
  if (!mine?.ok || !mine?.request?.id) return json({ ok: false, code: mine?.code ?? "NOT_FOUND" });
  const id = String(mine.request.id);
  const round = String(body?.round ?? "");
  const path = `${round}/${id}/${Date.now()}.${img.ext}`;
  const up = await app.storage.from(PAY_BUCKET).upload(path, img.bytes, { contentType: img.type, upsert: false });
  if (up.error) return json({ ok: false, code: "UPLOAD_FAILED", msg: String(up.error.message ?? "").slice(0, 120) }, 500);
  const { data: put, error: perr } = await app.rpc("boxraw_pay_proof_put", { p_id: id, p_path: path });
  if (perr || !put?.ok) {
    await app.storage.from(PAY_BUCKET).remove([path]).catch(() => null);
    return json({ ok: false, code: put?.code ?? "SAVE_FAILED" }, 500);
  }
  if (put.old_path) await app.storage.from(PAY_BUCKET).remove([String(put.old_path)]).catch(() => null);
  return json({ ok: true, request: put.request });
}

async function payPicUrl(req: Request, app: any, body: any, supabaseUrl: string) {
  const auth = req.headers.get("authorization") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!/^Bearer\s+\S+/.test(auth) || !anon) return json({ ok: false, code: "LOGIN" }, 401);
  const user = createClient(supabaseUrl, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await user.rpc("boxraw_pay_proof_path", { p_id: String(body?.id ?? "") });
  if (error || !data?.ok || !data?.path) return json({ ok: false, code: data?.code ?? "FORBIDDEN" }, 403);
  const s = await app.storage.from(PAY_BUCKET).createSignedUrl(String(data.path), 600);
  if (s.error || !s.data?.signedUrl) return json({ ok: false, code: "SIGN_FAILED" }, 500);
  return json({ ok: true, url: s.data.signedUrl });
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

// ── 품절 감시 (12/17) ──
const WATCH_FRESH_MS = 10 * 60 * 1000;
const POP_MAX_PAGES = 6;
const POP_PAGE = 24;

/** 코드들의 재고를 사이트에서 새로 — 상품(base)마다 한 번 · 10분 안에 본 건 그대로 · 404 면 그 상품 숨김 · 색상만 없어지면 그 색상 숨김 */
async function refreshCodes(app: any, codes: string[]) {
  const want = [...new Set((codes ?? []).map(String).filter((c) => CODE_RE.test(c)))];
  if (!want.length) return { asked: 0, fetched: 0, fail: 0, gone: 0 };
  const { data: rows } = await app.from("boxraw_products").select("code, base, checked_at").in("code", want);
  const known = new Map<string, any>((rows ?? []).map((r: any) => [String(r.code), r]));
  const now = Date.now();
  const byBase = new Map<string, string[]>();
  for (const c of want) {
    const r = known.get(c);
    if (r && now - Date.parse(r.checked_at) < WATCH_FRESH_MS) continue;
    const b = baseOf(c);
    byBase.set(b, [...(byBase.get(b) ?? []), c]);
  }
  const jobs = [...byBase.entries()];
  let fetched = 0, fail = 0, gone = 0;
  for (let i = 0; i < jobs.length; i += 4) {
    await Promise.all(jobs.slice(i, i + 4).map(async ([b, cs]) => {
      try {
        const r = await fetchText(`${SITE}/product/${cs[0]}`, 10000);
        const nowIso = new Date().toISOString();
        if (r.status === 404) {
          await app.from("boxraw_products").update({ active: false, checked_at: nowIso }).eq("base", b);
          gone += 1;
          return;
        }
        const parsed = r.status === 200 ? parseProductPage(r.text) : null;
        if (!parsed || !parsed.length) {
          fail += 1;
          return;
        }
        await upsertRows(app, parsed, nowIso);
        fetched += 1;
        const have = new Set(parsed.map((x) => x.code));
        const lost = cs.filter((c) => !have.has(c));
        if (lost.length) {
          await app.from("boxraw_products").update({ active: false, checked_at: nowIso }).in("code", lost);
          gone += lost.length;
        }
      } catch {
        fail += 1;
      }
    }));
  }
  return { asked: want.length, fetched, fail, gone };
}

/** 섹션 인기순 — 카탈로그 첫 화면(기본 정렬 = 인기순)을 쪽마다 받아 순서대로 */
async function refreshPop(app: any, section: string) {
  if (!SECTION_RE.test(section)) return 0;
  const all: string[] = [];
  let pages = 1;
  for (let page = 1; page <= Math.min(pages, POP_MAX_PAGES); page += 1) {
    const r = await fetchText(`${SITE}/catalog/${section}${page > 1 ? `?page=${page}` : ""}`, 15000);
    if (r.status !== 200) break;
    const got = catalogCodes(r.text);
    if (!got || !got.codes.length) break;
    for (const c of got.codes) if (!all.includes(c)) all.push(c);
    if (page === 1 && got.total) pages = Math.ceil(got.total / POP_PAGE);
  }
  if (!all.length) return 0;
  const { data, error } = await app.rpc("boxraw_pop_set", { p_section: section, p_codes: all });
  if (error) throw new Error("pop_set: " + error.message);
  return Number(data) || 0;
}

/** 알림 보내기 — 앱 알림은 claim 이 이미 넣었다 · 문자는 153OS 번호 줄로 코치님 번호에(회원 기록 없어도) */
async function sendNotices(app: any) {
  const { data: claim, error } = await app.rpc("boxraw_notices_claim", { p_limit: 30 });
  if (error) throw new Error("claim: " + error.message);
  const items: any[] = Array.isArray(claim?.items) ? claim.items : [];
  if (!items.length) return { quiet: !!claim?.quiet, sent: 0, sms: 0, app: 0, no_os: 0 };
  const OS_URL = Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co";
  const OS_KEY = Deno.env.get("OS_SERVICE_KEY") || "";
  const os = OS_KEY ? createClient(OS_URL, OS_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  // 153OS 번호 문자(2026-12-17 · 예약 문자 '번호 줄' partner) — 회원 기록이 없어도 코치님 번호로 간다.
  //   보내는 지점 = 그 코치님 지점이 번호 문자를 켰으면 그 지점, 아니면 켜 둔 지점(지금은 선릉역점 한 곳 · 역삼은 문자 설정 없음).
  //   같은 알림은 열쇠(boxraw:<알림 id>)가 같아 두 번 넣지 못한다 — 다시 잡혀도 문자는 한 번.
  const branchId = new Map<string, string>();
  const enabled: string[] = [];
  if (os) {
    const { data: brs } = await os.from("branches").select("id, name, sms_phone_targets").is("deleted_at", null).order("name");
    for (const b of brs ?? []) {
      branchId.set(String(b.name), String(b.id));
      if (b.sms_phone_targets === true) enabled.push(String(b.id));
    }
  }
  let sms = 0, appN = 0, noOs = 0;
  for (const it of items) {
    const parts: string[] = [];
    if (Number(it.app) > 0) { parts.push("app"); appN += 1; }
    let msgId: string | null = null;
    const forms = phoneForms(String(it.phone ?? ""));
    const own = branchId.get(String(it.branch ?? ""));
    const bid = own && enabled.includes(own) ? own : enabled[0];
    if (it.sms && forms.length) {
      if (!os || !bid) {
        parts.push("no_os");
        noOs += 1;
      } else {
        const ref = `boxraw:${it.id}`;
        const { data: msg, error: merr } = await os.from("scheduled_messages").insert({
          branch_id: bid,
          name: "복스로우 코치 지원 · 품절 안내",
          content: String(it.sms),
          channel: "sms",
          target_type: "phone",
          target_kind: "partner",
          target_ref: ref,
          target_phone: forms[0],
          scheduled_at: new Date().toISOString(),
          status: "pending",
        }).select("id").single();
        if (!merr && msg?.id) {
          msgId = String(msg.id);
          parts.push("sms");
          sms += 1;
        } else if (merr?.code === "23505") {
          // 이미 넣은 알림(앞 실행이 넣고 끝을 못 적음) — 넣은 줄을 이어 적는다
          const { data: had } = await os.from("scheduled_messages").select("id").eq("target_kind", "partner").eq("target_ref", ref).maybeSingle();
          msgId = had?.id ? String(had.id) : null;
          parts.push("sms");
          sms += 1;
        } else {
          parts.push("sms_failed");
        }
      }
    }
    await app.rpc("boxraw_notice_done", { p_id: it.id, p_sms_msg_id: msgId, p_result: parts.join("+") || "none" });
  }
  return { quiet: false, sent: items.length, sms, app: appN, no_os: noOs };
}

async function watchRun(app: any) {
  const t0 = Date.now();
  const { data: codes, error: cerr } = await app.rpc("boxraw_watch_codes");
  if (cerr) throw new Error("codes: " + cerr.message);
  const listed = await refreshCodes(app, Array.isArray(codes) ? codes : []);
  let dry = await app.rpc("boxraw_watch_run", { p_apply: false });
  if (dry.error) throw new Error("dry: " + dry.error.message);
  const secs: string[] = Array.isArray(dry.data?.sections) ? dry.data.sections.map(String) : [];
  const pop: Record<string, number> = {};
  for (const sec of secs.slice(0, 4)) {
    try {
      pop[sec] = await refreshPop(app, sec);
    } catch {
      pop[sec] = -1;
    }
  }
  if (secs.length) {
    dry = await app.rpc("boxraw_watch_run", { p_apply: false });
    if (dry.error) throw new Error("dry2: " + dry.error.message);
  }
  const cands = await refreshCodes(app, Array.isArray(dry.data?.check) ? dry.data.check : []);
  const { data: applied, error: aerr } = await app.rpc("boxraw_watch_run", { p_apply: true });
  if (aerr) throw new Error("apply: " + aerr.message);
  const notices = await sendNotices(app);
  return { listed, pop, cands, applied, notices, ms: Date.now() - t0 };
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

  const body = await req.json().catch(() => ({}));
  // 코치 이체 사진 · 현황판 사진 보기 — 동기화 열쇠 없이(각자 이름 · 번호 / 로그인으로 확인)
  if (body?.a === "paypic") return await payPic(app, body);
  if (body?.a === "paypic_url") return await payPicUrl(req, app, body, SUPABASE_URL);

  const key = req.headers.get("x-auto-key") || "";
  const { data: cfg } = await app.from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
  if (!key || !cfg?.value || key !== cfg.value) return json({ error: "forbidden" }, 403);
  const er0 = (globalThis as any).EdgeRuntime;
  if (body?.a === "watch") {
    const save = async (k: string, v: unknown) => {
      const at = new Date().toISOString();
      await app.from("boxraw_meta").upsert({ key: k, value: { ...(v as any), at, source: body?.source ?? null }, updated_at: at });
    };
    const go = () => watchRun(app).then(async (res) => { await save("watch", res); return res; });
    if (body?.bg && er0?.waitUntil) {
      er0.waitUntil(go().catch((e: unknown) => save("watch_error", { msg: String((e as Error)?.message ?? e).slice(0, 200) })));
      return json({ ok: true, started: true }, 202);
    }
    try {
      return json({ ok: true, ...(await go()) });
    } catch (e) {
      await save("watch_error", { msg: String((e as Error)?.message ?? e).slice(0, 200) }).catch(() => null);
      return json({ ok: false, code: "WATCH_FAILED", msg: String((e as Error)?.message ?? e).slice(0, 200) }, 502);
    }
  }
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

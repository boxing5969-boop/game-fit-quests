// 마이복서153 DB 살아 있나 (2026-12-04 대표님 「만들자」 — 12/03 23:24 로그인 장애 후속)
// 운영 DB 에 아주 가벼운 질문(db_health_ping)과 로그인 서버 상태를 묻는다.
// 두 번(1분 간격) 다 실패하면 종료 코드 1 → GitHub 가 대표님 메일로 빨간불을 보낸다.
// 비밀값 없음: 운영 사이트에 공개된 앱 키만 쓴다(check-db-drift.mjs 와 같은 방식).
const SITE = "https://myboxer153.com";
const PROJECT_REF = "whnczhxyjmyywhlfbgsd";
const URL_ = `https://${PROJECT_REF}.supabase.co`;

async function findAnonKey(limit = 60) {
  const html = await (await fetch(SITE + "/")).text();
  const queue = [...new Set(html.match(/\/assets\/[A-Za-z0-9_.-]+\.js/g) ?? [])];
  const seen = new Set(queue);
  let pub = null;
  for (let i = 0; i < queue.length && i < limit; i++) {
    const res = await fetch(SITE + queue[i]).catch(() => null);
    if (!res?.ok || !/javascript/i.test(res.headers.get("content-type") ?? "")) continue;
    const code = await res.text();
    for (const tok of code.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g) ?? []) {
      try {
        const p = JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString("utf8"));
        if (p.ref === PROJECT_REF && p.role === "anon") return tok;
      } catch { /* 다음 후보 */ }
    }
    if (!pub && code.includes(PROJECT_REF)) pub = /sb_publishable_[A-Za-z0-9_-]+/.exec(code)?.[0] ?? null;
    for (const m of code.matchAll(/(?:\.\/|\/?assets\/)([A-Za-z0-9_.-]+\.js)/g)) {
      const next = "/assets/" + m[1];
      if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  if (pub) return pub;
  throw new Error("운영 사이트에서 공개 앱 키를 못 찾음");
}

async function probe(key) {
  const h = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const t0 = Date.now();
  const db = await fetch(`${URL_}/rest/v1/rpc/db_health_ping`, {
    method: "POST", headers: h, body: "{}", signal: AbortSignal.timeout(20000),
  }).then(async (r) => ({ ok: r.ok && (await r.text()).trim() === "true", status: r.status }))
    .catch((e) => ({ ok: false, status: String(e?.name ?? e) }));
  const dbMs = Date.now() - t0;
  const auth = await fetch(`${URL_}/auth/v1/health`, { headers: { apikey: key }, signal: AbortSignal.timeout(20000) })
    .then((r) => ({ ok: r.ok, status: r.status }))
    .catch((e) => ({ ok: false, status: String(e?.name ?? e) }));
  return { db, dbMs, auth, ok: db.ok && auth.ok };
}

const key = process.env.SUPABASE_ANON_KEY || (await findAnonKey());
let r = await probe(key);
console.log("1차", JSON.stringify(r));
if (!r.ok) {
  await new Promise((res) => setTimeout(res, 60000));
  r = await probe(key);
  console.log("2차", JSON.stringify(r));
}
if (!r.ok) {
  console.error("✖ 마이복서153 DB 또는 로그인 서버가 응답하지 않아요 — 클로드에게 「DB 점검」이라고 말해 주세요");
  process.exit(1);
}
console.log(`✔ 정상 (DB 응답 ${r.dbMs}ms)`);

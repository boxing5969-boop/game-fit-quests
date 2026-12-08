// 생활건강체육진흥회 신청자 관리 (2026-12-08 대표님 「운영리포트에 생활체육진흥회사람들 신청했을때 링크 보내는 메뉴 만들어서
// 관리하자 앞으로 추가 신청자들이 계속있을것같아 총 20명 까지」 → 계획 「이대로 진행」 · 볼 수 있는 사람: 대표님 · 관리자 · 선릉 지점장).
//
// 회원관리 「진흥회」 창(src/components/admin/KwsaRoster*.tsx)과 30분 크론(kwsa-roster-auto)이 부른다. POST { action, … }
//   list   : 명단 + 사람마다 진행(브로제이 · 링크 문자 · 앱 가입 · 얼굴 출석 · 출입문 사진 · MOU 용품) + 정원
//   add    : { name, phone, gender(남성 · 여성), birth_date?, start_date, note?, auto_send? } → promo_roster. 정원(20)은 DB 트리거가 막는다(ROSTER_FULL).
//            브로제이 3개월 등록은 「브로제이 자동 입력」 로봇이 kwsa_broj_pending 으로 받아 넣는다(대표님 12/08 10:45 「붙히자」 · 신규 등록에 성별 필수).
//            자동 보내기가 켜져 있고 이미 앱 계정까지 있으면 바로 보낸다.
//   auto_send : { phone, on } — 자동 보내기 켜기 · 끄기
//   remove : { phone } — 가입 전 · 용품 결제 전만. 예약된 문자(153OS pending)는 취소
//   send   : { phone } — 153OS scheduled_messages(회원 1명 · 문자 · 글은 _shared/kwsaLink.ts). 밤 9시 ~ 아침 8시는 아침 8시 예약
//   broj_resolve : { phone, order_id } — MOU 용품 결제를 데스크가 브로제이에 직접 넣었을 때(데스크 확인 · 실패 → 입력 끝).
//   reg_resolve  : { phone } — 진흥회 3개월 등록을 데스크가 브로제이에 직접 넣었을 때(로봇 데스크 확인 · 실패 → 넣음).
//            MOU 용품 결제는 앱 결제라 「브로제이 자동 입력」 로봇(문서 82 · 07~23시 매시간 12분)이 넣는다 — 이 창은 그 결과를 보여 준다.
//   auto   : (크론 · x-auto-key) 자동 보내기가 켜진 사람 중 브로제이 → 153OS → 앱 계정이 연결된 사람에게 보냄 · 낮(8~21시)만
// 문자 결과(보냄 · 실패)는 list · auto 때 153OS 에서 읽어 명단 칸에 맞춘다.
// 문자 · 결제 없는 가입은 둘 다 브로제이 회원 기록(→ 153OS → 앱 빈 계정)으로 움직인다 → 앱 계정까지 생긴 사람에게만 보낸다.
// verify_jwt = false (크론이 키로 부른다) — 사람 요청은 여기서 토큰과 역할을 확인한다.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  KWSA_BRANCH, KWSA_CAMPAIGN, buildLinkSms, canRemove, cleanName, coversProgram, fmtPhone, isDaytime, isGender, isIsoDay,
  isMobile, kstDay, linkFromOs, linkSmsTitle, nextSendAt, normPhone,
  type DoorStep, type KwsaBrojEntry, type KwsaList, type KwsaMou, type KwsaReg, type KwsaRow, type LinkStatus,
} from "../_shared/kwsaLink.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-auto-key",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (code: string, message: string) => json({ ok: false, code, message });

/** 153OS 선릉점(branches.id) — 진흥회 행사 지점 */
const OS_BRANCH_ID = "5a4e9165-38b6-4e4e-8e6d-62d5cf1ce850";

type Ctx = { app: any; os: any; now: Date };
type Loaded = KwsaRow & { uid: string | null; osMemberId: string | null; link_msg_id: string | null; link_sending_at: string | null };

async function canManage(app: any, token: string): Promise<string | null> {
  if (!token) return null;
  const { data: who } = await app.auth.getUser(token);
  const uid = who?.user?.id as string | undefined;
  if (!uid) return null;
  const { data: roles } = await app.from("user_roles").select("role").eq("user_id", uid);
  const set = new Set((roles ?? []).map((r: any) => String(r.role)));
  if (set.has("super_admin") || set.has("admin")) return uid;
  if (!set.has("branch_manager")) return null;
  const { data: p } = await app.from("profiles").select("branch_name").eq("user_id", uid).limit(1).maybeSingle();
  return p?.branch_name === KWSA_BRANCH ? uid : null;
}

async function loadCampaign(app: any) {
  const { data } = await app.from("promo_campaigns")
    .select("key, branch_name, is_active, starts_at, ends_at, max_roster").eq("key", KWSA_CAMPAIGN).maybeSingle();
  return data;
}

/** 명단 + 진행 상태. 예약 중인 문자는 153OS 결과로 맞춘다. */
async function loadRows({ app, os }: Ctx): Promise<Loaded[]> {
  const { data: roster, error } = await app.from("promo_roster").select("*")
    .eq("campaign_key", KWSA_CAMPAIGN).order("created_at", { ascending: true });
  if (error) throw new Error("명단을 못 읽었어요: " + error.message);
  const list = (roster ?? []) as any[];
  const phones = list.map((r) => String(r.phone));
  if (!phones.length) return [];

  // 앱 계정(번호) — 합친 계정이면 살아 있는 쪽
  const { data: profs } = await app.from("profiles")
    .select("user_id, phone_number, must_change_credentials, membership_end, merged_into").in("phone_number", phones);
  const prof = new Map<string, any>();
  for (const p of profs ?? []) {
    const cur = prof.get(p.phone_number);
    if (!cur || (cur.merged_into && !p.merged_into)) prof.set(p.phone_number, p);
  }
  const uids = [...prof.values()].map((p) => String(p.user_id));

  // 153OS 선릉 회원 — 앱 계정 연결로 먼저, 없으면 번호(숫자 · 하이픈 두 모양)로
  const osByUid = new Map<string, string>();
  if (uids.length) {
    const { data } = await os.from("members").select("id, ranking_app_user_id")
      .eq("branch_id", OS_BRANCH_ID).is("deleted_at", null).in("ranking_app_user_id", uids);
    for (const m of data ?? []) osByUid.set(String(m.ranking_app_user_id), String(m.id));
  }
  const osByPhone = new Map<string, string>();
  const left = phones.filter((ph) => !(prof.get(ph) && osByUid.has(String(prof.get(ph).user_id))));
  if (left.length) {
    const { data } = await os.from("members").select("id, phone")
      .eq("branch_id", OS_BRANCH_ID).is("deleted_at", null).in("phone", left.flatMap((ph) => [ph, fmtPhone(ph)]));
    for (const m of data ?? []) osByPhone.set(normPhone(m.phone), String(m.id));
  }

  // 얼굴 출석(153OS) · 출입문 사진 · MOU 용품
  const osIds = [...new Set([...osByUid.values(), ...osByPhone.values()])];
  const faced = new Set<string>();
  if (osIds.length) {
    const { data } = await os.from("face_profiles").select("member_id").eq("active", true).in("member_id", osIds);
    for (const f of data ?? []) faced.add(String(f.member_id));
  }
  const door = new Map<string, DoorStep>();
  const mou = new Map<string, KwsaMou[]>();
  if (uids.length) {
    const { data: photos } = await app.from("broj_face_photos")
      .select("user_id, sent_at, uploaded_at, withdraw_requested_at").in("user_id", uids);
    for (const b of photos ?? []) {
      door.set(String(b.user_id), b.withdraw_requested_at ? "withdraw" : b.uploaded_at ? "done" : b.sent_at ? "received" : "none");
    }
    // MOU 용품 결제 + 브로제이 자동 입력 결과(문서 82 · 매시간 12분 로봇이 넣는다)
    const { data: prods } = await app.from("membership_products").select("id").eq("promo", KWSA_CAMPAIGN);
    const ids = (prods ?? []).map((p: any) => p.id);
    if (ids.length) {
      const { data: orders } = await app.from("payment_orders").select("id, user_id, product_name, amount, paid_at, status")
        .in("user_id", uids).in("status", ["paid", "canceled"]).not("paid_at", "is", null).in("product_id", ids)
        .order("paid_at", { ascending: true });
      const oids = (orders ?? []).map((o: any) => o.id);
      const ent = new Map<string, KwsaBrojEntry>();
      if (oids.length) {
        const { data: es } = await app.from("broj_entries")
          .select("order_id, status, note, entered_at, attempts, cancel_noticed_at").in("order_id", oids);
        for (const e of es ?? []) {
          ent.set(String(e.order_id), { status: e.status, note: e.note ?? null, entered_at: e.entered_at ?? null, attempts: Number(e.attempts ?? 0), cancel_noticed_at: e.cancel_noticed_at ?? null });
        }
      }
      for (const o of orders ?? []) {
        const k = String(o.user_id);
        mou.set(k, [...(mou.get(k) ?? []), {
          order_id: String(o.id), name: String(o.product_name ?? "MOU 용품"), amount: Number(o.amount ?? 0),
          paid_at: String(o.paid_at), status: String(o.status), broj: ent.get(String(o.id)) ?? null,
        }]);
      }
    }
  }

  // 예약 중인 문자 → 153OS 결과
  const queued = list.filter((r) => r.link_status === "queued" && r.link_msg_id);
  if (queued.length) {
    const { data: msgs } = await os.from("scheduled_messages")
      .select("id, status, sent_at, error_message").in("id", queued.map((r) => r.link_msg_id));
    for (const m of msgs ?? []) {
      const st = linkFromOs(m.status);
      if (!st || st === "queued") continue;
      const r = queued.find((q) => q.link_msg_id === m.id);
      if (!r) continue;
      const patch = { link_status: st, link_sent_at: st === "sent" ? (m.sent_at ?? new Date().toISOString()) : r.link_sent_at, link_error: st === "failed" ? String(m.error_message ?? "문자 실패").slice(0, 300) : null, updated_at: new Date().toISOString() };
      await app.from("promo_roster").update(patch).eq("campaign_key", KWSA_CAMPAIGN).eq("phone", r.phone).eq("link_msg_id", m.id);
      Object.assign(r, patch);
    }
  }

  return list.map((r) => {
    const p = prof.get(r.phone);
    const uid = p ? String(p.user_id) : null;
    const osMemberId = (uid && osByUid.get(uid)) || osByPhone.get(r.phone) || null;
    const start = String(r.start_date);
    const msEnd = p?.membership_end ? String(p.membership_end).slice(0, 10) : null;
    return {
      phone: r.phone, name: r.name, start_date: start, note: r.note ?? null, created_at: r.created_at,
      auto_send: r.auto_send !== false,
      link_status: (r.link_status ?? null) as LinkStatus | null,
      link_sched_at: r.link_sched_at ?? null, link_sent_at: r.link_sent_at ?? null, link_error: r.link_error ?? null,
      link_send_count: Number(r.link_send_count ?? 0),
      gender: isGender(r.gender) ? r.gender : null,
      birth_date: r.birth_date ?? null,
      reg: r.broj_status
        ? ({ status: r.broj_status, note: r.broj_note ?? null, attempts: Number(r.broj_attempts ?? 0), at: r.broj_entered_at ?? null, customer: r.broj_customer ?? null } as KwsaReg)
        : null,
      broj: uid && osByUid.has(uid) ? "ok" : osMemberId ? "os" : "none",
      membership_end: msEnd,
      covered: coversProgram(msEnd, start),
      joined: p?.must_change_credentials === false,
      face: !!osMemberId && faced.has(osMemberId),
      door: uid ? (door.get(uid) ?? "none") : "none",
      mou: uid ? (mou.get(uid) ?? []) : [],
      uid, osMemberId, link_msg_id: r.link_msg_id ?? null, link_sending_at: r.link_sending_at ?? null,
    } as Loaded;
  });
}

const pub = (r: Loaded): KwsaRow => {
  const { uid: _u, osMemberId: _o, link_msg_id: _m, link_sending_at: _s, ...rest } = r;
  return rest;
};

async function buildList(ctx: Ctx, rows?: Loaded[]): Promise<KwsaList> {
  const camp = await loadCampaign(ctx.app);
  const all = rows ?? (await loadRows(ctx));
  return {
    ok: true,
    campaign: {
      active: camp?.is_active === true && (!camp?.ends_at || new Date(camp.ends_at) > ctx.now),
      max: Number(camp?.max_roster ?? 20),
      count: all.length,
      branch: String(camp?.branch_name ?? KWSA_BRANCH),
      starts: camp?.starts_at ? kstDay(new Date(camp.starts_at)) : kstDay(ctx.now),
      ends: camp?.ends_at ? kstDay(new Date(camp.ends_at)) : kstDay(ctx.now),
      today: kstDay(ctx.now),
    },
    rows: all.map(pub),
  };
}

/** 가입 링크 문자 한 통 — 같은 사람에게 두 번 나가지 않게 먼저 잡는다(단추 · 크론 동시) */
async function sendLink({ app, os, now }: Ctx, r: Loaded): Promise<{ ok: boolean; code?: string; message?: string; at?: string }> {
  if (r.broj !== "ok" || !r.osMemberId) return { ok: false, code: "NOT_READY", message: "브로제이 등록이 앱에 연결된 뒤에 보낼 수 있어요" };
  if (r.link_status === "queued") return { ok: false, code: "QUEUED", message: "이미 보내는 중이에요" };
  const cut = new Date(now.getTime() - 2 * 60_000).toISOString();
  const { data: got } = await app.from("promo_roster").update({ link_sending_at: now.toISOString() })
    .eq("campaign_key", KWSA_CAMPAIGN).eq("phone", r.phone)
    .or(`link_sending_at.is.null,link_sending_at.lt.${cut}`).select("phone").maybeSingle();
  if (!got) return { ok: false, code: "BUSY", message: "방금 보냈어요. 2분 뒤에 다시 눌러 주세요" };

  const at = nextSendAt(now);
  const { data: msg, error } = await os.from("scheduled_messages").insert({
    branch_id: OS_BRANCH_ID,
    name: linkSmsTitle(r.name),
    content: buildLinkSms(r.name, r.start_date),
    channel: "sms",
    target_type: "member",
    target_member_id: r.osMemberId,
    scheduled_at: at.toISOString(),
    status: "pending",
  }).select("id").single();
  if (error || !msg) {
    await app.from("promo_roster").update({ link_sending_at: null }).eq("campaign_key", KWSA_CAMPAIGN).eq("phone", r.phone);
    return { ok: false, code: "OS_FAILED", message: "문자 예약을 못 했어요: " + (error?.message ?? "알 수 없음") };
  }
  await app.from("promo_roster").update({
    link_status: "queued", link_msg_id: msg.id, link_sched_at: at.toISOString(), link_sent_at: null, link_error: null,
    link_send_count: r.link_send_count + 1, updated_at: now.toISOString(),
  }).eq("campaign_key", KWSA_CAMPAIGN).eq("phone", r.phone);
  return { ok: true, at: at.toISOString() };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const OS_URL = Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co";
    const OS_KEY = Deno.env.get("OS_SERVICE_KEY") || "";
    if (!OS_KEY) return json({ ok: false, code: "OS_NOT_CONFIGURED", message: "153OS 연결 키가 없어요" }, 500);
    const app = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
    const os = createClient(OS_URL, OS_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const ctx: Ctx = { app, os, now: new Date() };
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action ?? "list");

    // 크론 — 자동 보내기 · 문자 결과 맞추기
    const autoKey = req.headers.get("x-auto-key") || "";
    if (autoKey) {
      const { data: cfg } = await app.from("internal_sync_config").select("value").eq("key", "auto_sync_key").maybeSingle();
      if (!cfg?.value || cfg.value !== autoKey) return json({ ok: false, code: "unauthorized" }, 401);
      if (action !== "auto") return json({ ok: false, code: "bad_action" }, 400);
      const camp = await loadCampaign(app);
      const rows = await loadRows(ctx);
      const sent: string[] = [];
      if (camp?.is_active && isDaytime(ctx.now)) {
        for (const r of rows) {
          if (!r.auto_send || r.link_status || r.broj !== "ok") continue;
          const res = await sendLink(ctx, r);
          if (res.ok) sent.push(r.phone.slice(-4));
        }
      }
      return json({ ok: true, rows: rows.length, sent });
    }

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const uid = await canManage(app, token);
    if (!uid) return json({ ok: false, code: "forbidden", message: "대표님 · 관리자 · 선릉 지점장만 볼 수 있어요" }, 403);

    if (action === "list") return json(await buildList(ctx));

    const phone = normPhone(body?.phone);
    if (action === "add") {
      const name = cleanName(body?.name);
      if (!name) return fail("BAD_NAME", "이름을 확인해 주세요");
      if (!isMobile(phone)) return fail("BAD_PHONE", "휴대폰 번호를 확인해 주세요");
      if (!isGender(body?.gender)) return fail("BAD_GENDER", "성별을 골라 주세요(브로제이 등록에 필요해요)");
      const birth = body?.birth_date ? String(body.birth_date) : null;
      if (birth && (!isIsoDay(birth) || birth < "1920-01-01" || birth > kstDay(ctx.now))) return fail("BAD_BIRTH", "생년월일을 확인해 주세요");
      const camp = await loadCampaign(app);
      if (!camp?.is_active) return fail("CLOSED", "진흥회 행사가 꺼져 있어요");
      const start = String(body?.start_date ?? "");
      const from = kstDay(new Date(camp.starts_at)), until = kstDay(new Date(camp.ends_at));
      if (!isIsoDay(start) || start < from || start > until) return fail("BAD_START", `시작일은 ${from} ~ ${until} 사이로 넣어 주세요`);
      const note = String(body?.note ?? "").trim().slice(0, 200) || null;
      const { error } = await app.from("promo_roster").insert({
        campaign_key: KWSA_CAMPAIGN, phone, name, start_date: start, note, added_by: uid, auto_send: body?.auto_send !== false,
        gender: body.gender, birth_date: birth,
      });
      if (error) {
        if (error.code === "23505") return fail("DUP", "이미 명단에 있는 번호예요");
        if (String(error.message).includes("ROSTER_FULL")) return fail("FULL", `${camp.max_roster ?? 20}명이 다 찼어요`);
        return fail("ADD_FAILED", "명단에 넣지 못했어요: " + error.message);
      }
      // 이미 앱 계정까지 있는 사람(예전 회원 등)이면 자동 보내기가 바로 보낸다
      let rows = await loadRows(ctx);
      const me = rows.find((r) => r.phone === phone);
      let message = `${name}님을 명단에 넣었어요`;
      if (me && me.auto_send && me.broj === "ok") {
        const res = await sendLink(ctx, me);
        if (res.ok) {
          message += isDaytime(ctx.now) ? " · 가입 링크 문자를 보냈어요" : " · 가입 링크 문자는 아침 8시에 가요";
          rows = await loadRows(ctx);
        }
      }
      return json({ ok: true, message, list: await buildList(ctx, rows) });
    }

    const rows = await loadRows(ctx);
    const r = rows.find((x) => x.phone === phone);
    if (!r) return fail("NOT_FOUND", "명단에 없는 번호예요");

    if (action === "send") {
      const res = await sendLink(ctx, r);
      if (!res.ok) return json({ ...res, list: await buildList(ctx, rows) });
      const message = isDaytime(ctx.now) ? "가입 링크 문자를 보냈어요(1분 안에 가요)" : "가입 링크 문자는 아침 8시에 가요";
      return json({ ok: true, message, list: await buildList(ctx) });
    }
    if (action === "auto_send") {
      const on = body?.on === true;
      await app.from("promo_roster").update({ auto_send: on, updated_at: ctx.now.toISOString() })
        .eq("campaign_key", KWSA_CAMPAIGN).eq("phone", phone);
      return json({ ok: true, message: on ? "자동 보내기를 켰어요" : "자동 보내기를 껐어요", list: await buildList(ctx) });
    }
    if (action === "reg_resolve") {
      // 진흥회 3개월 등록을 데스크가 브로제이에 직접 넣었을 때 — 로봇이 데스크 확인 · 실패로 넘긴 줄만
      if (!r.reg || (r.reg.status !== "desk" && r.reg.status !== "failed")) return fail("NOT_DESK", "데스크 확인이 필요한 등록이 아니에요");
      const { data: me } = await app.from("profiles").select("name, nickname").eq("user_id", uid).limit(1).maybeSingle();
      const who = String(me?.name || me?.nickname || "관리자").trim();
      const { error } = await app.from("promo_roster").update({
        broj_status: "done", broj_note: [r.reg.note, `데스크가 넣음(${who})`].filter(Boolean).join(" · ").slice(0, 1000),
        broj_entered_by: `데스크:${who}`.slice(0, 60), broj_entered_at: ctx.now.toISOString(), updated_at: ctx.now.toISOString(),
      }).eq("campaign_key", KWSA_CAMPAIGN).eq("phone", phone).in("broj_status", ["desk", "failed"]);
      if (error) return fail("RESOLVE_FAILED", "저장하지 못했어요: " + error.message);
      return json({ ok: true, message: "브로제이 등록 끝으로 바꿨어요", list: await buildList(ctx) });
    }
    if (action === "broj_resolve") {
      // MOU 용품 결제를 데스크가 브로제이에 직접 넣었을 때(데스크 확인 · 실패) — 관리자 「앱 결제」 칸 단추와 같은 일
      const oid = String(body?.order_id ?? "");
      const m = r.mou.find((x) => x.order_id === oid);
      if (!m || !m.broj || (m.broj.status !== "desk" && m.broj.status !== "failed")) return fail("NOT_DESK", "데스크 확인이 필요한 결제가 아니에요");
      const { data: me } = await app.from("profiles").select("name, nickname").eq("user_id", uid).limit(1).maybeSingle();
      const who = String(me?.name || me?.nickname || "관리자").trim();
      const { error } = await app.from("broj_entries").update({
        status: "done", note: [m.broj.note, `데스크가 넣음(${who})`].filter(Boolean).join(" · ").slice(0, 1000),
        entered_by: `데스크:${who}`.slice(0, 60), entered_at: ctx.now.toISOString(), updated_at: ctx.now.toISOString(),
      }).eq("order_id", oid).in("status", ["desk", "failed"]);
      if (error) return fail("RESOLVE_FAILED", "저장하지 못했어요: " + error.message);
      return json({ ok: true, message: "브로제이 입력 끝으로 바꿨어요", list: await buildList(ctx) });
    }
    if (action === "remove") {
      if (!canRemove(r)) return fail("JOINED", "이미 가입했거나 용품을 결제한 분은 뺄 수 없어요");
      if (r.link_status === "queued" && r.link_msg_id) {
        await os.from("scheduled_messages").update({ status: "cancelled" }).eq("id", r.link_msg_id).eq("status", "pending");
      }
      const { error } = await app.from("promo_roster").delete().eq("campaign_key", KWSA_CAMPAIGN).eq("phone", phone);
      if (error) return fail("REMOVE_FAILED", "빼지 못했어요: " + error.message);
      return json({ ok: true, message: `${r.name}님을 명단에서 뺐어요`, list: await buildList(ctx) });
    }
    return json({ ok: false, code: "bad_action" }, 400);
  } catch (e) {
    console.error("kwsa-roster", e);
    return json({ ok: false, code: "ERROR", message: e instanceof Error ? e.message : String(e) }, 500);
  }
});

// 생활건강체육진흥회 신청자 관리 (2026-12-08 대표님 「운영리포트에 생활체육진흥회사람들 신청했을때 링크 보내는 메뉴 만들어서
// 관리하자 앞으로 추가 신청자들이 계속있을것같아 총 20명 까지」 → 계획 「이대로 진행」 · 볼 수 있는 사람: 대표님 · 관리자 · 선릉 지점장).
//
// 회원관리 「진흥회」 창(src/components/admin/KwsaRoster*.tsx)과 30분 크론(kwsa-roster-auto)이 부른다. POST { action, … }
//   list   : 명단 + 사람마다 진행(브로제이 · 링크 문자 · 앱 가입 · 얼굴 출석 · 출입문 사진 · MOU 용품 · 코치 확인 사진) + 정원
//   photo_ask : { phone } — 「사진 부탁」 앱 알림(코치 확인 사진 · 누르면 수강권 화면 /membership?photo=1) · 가입한 분 · 사진 없을 때 · 20시간에 한 번
//            (2026-12-10 대표님 「진행회 회원 목록에 업로드한 사진도 확인할수있게」 — 사진은 화면이 서명 주소로 본다: 저장소 규칙 can_access_coach_photo)
//   add    : { name, phone, gender(남성 · 여성), birth_date?, start_date, note?, auto_send? } → promo_roster. 정원(20)은 DB 트리거가 막는다(ROSTER_FULL).
//            브로제이 3개월 등록은 「브로제이 자동 입력」 로봇이 kwsa_broj_pending 으로 받아 넣는다(대표님 12/08 10:45 「붙히자」 · 신규 등록에 성별 필수).
//            자동 보내기가 켜져 있고 이미 앱 계정까지 있으면 바로 보낸다.
//   check  : { phones[] } — 넣기 전 확인: 이미 명단 · 기존 회원(153OS 아무 지점 · 상태) · 앱 계정 (진흥회 부탁 「기존 회원 여부 확인」)
//   add_many : { items[{ name, phone, gender, birth_date?, note? }], start_date, auto_send? } — 카톡 명단 한 번에 넣기(20명까지 · 사람마다 결과)
//            (2026-12-09 대표님 「이렇게 한번에 넣을수있는 기능 만들어줘 하나씩 하니까 시간도 오래 걸리고 불편해」)
//   auto_send : { phone, on } — 자동 보내기 켜기 · 끄기
//   remove : { phone } — 가입 전 · 용품 결제 전만. 예약된 문자(153OS pending)는 취소
//   send   : { phone } — 153OS scheduled_messages(회원 1명 · 문자 · 글은 _shared/kwsaLink.ts). 밤 9시 ~ 아침 8시는 아침 8시 예약.
//            153OS 디스패처가 12/9 13:09부터 매분 보낸다(그 전엔 매시 정각) — 안내 글은 「1분 안에 가요」 · 밤이면 「내일 오전 8시에 가요」(sendWhenKo).
//   broj_resolve : { phone, order_id } — MOU 용품 결제를 데스크가 브로제이에 직접 넣었을 때(데스크 확인 · 실패 → 입력 끝).
//   reg_resolve  : { phone } — 진흥회 3개월 등록을 데스크가 브로제이에 직접 넣었을 때(로봇 데스크 확인 · 실패 → 넣음).
//            MOU 용품 결제는 앱 결제라 「브로제이 자동 입력」 로봇(문서 82 · 하루 두 번 07:12 · 23:12)이 넣는다 — 이 창은 그 결과를 보여 준다.
//   auto   : (크론 · x-auto-key) 자동 보내기가 켜진 사람 중 브로제이 → 153OS → 앱 계정이 연결된 사람에게 보냄 · 낮(8~21시)만
// 문자 결과(보냄 · 실패)는 list · auto 때 153OS 에서 읽어 명단 칸에 맞춘다.
// 문자 · 결제 없는 가입은 둘 다 브로제이 회원 기록(→ 153OS → 앱 빈 계정)으로 움직인다 → 앱 계정까지 생긴 사람에게만 보낸다.
// verify_jwt = false (크론이 키로 부른다) — 사람 요청은 여기서 토큰과 역할을 확인한다.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  KWSA_BRANCH, KWSA_CAMPAIGN, PHOTO_ASK_BODY, PHOTO_ASK_LINK, PHOTO_ASK_TITLE, buildLinkSms, canAskPhoto, canRemove, cleanName,
  coversProgram, fmtPhone, isDaytime, isGender, isIsoDay, isMobile, kstDay, linkFromOs, linkSmsTitle, nextSendAt, normPhone, sendWhenKo,
  type DoorStep, type KwsaAddResult, type KwsaBrojEntry, type KwsaCheck, type KwsaList, type KwsaMou, type KwsaReg, type KwsaRow,
  type LinkStatus,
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
  // 코치 확인 사진(member_coach_photos · 12/10) + 마지막 「사진 부탁」 알림
  const photo = new Map<string, { path: string; by: string | null; at: string | null }>();
  const asked = new Map<string, string>();
  if (uids.length) {
    const { data: cps } = await app.from("member_coach_photos")
      .select("user_id, path, taken_by, updated_at").in("user_id", uids).is("removed_at", null);
    for (const c of cps ?? []) {
      if (c.path) photo.set(String(c.user_id), { path: String(c.path), by: c.taken_by ? String(c.taken_by) : null, at: c.updated_at ?? null });
    }
    const { data: asks } = await app.from("notifications")
      .select("user_id, created_at").in("user_id", uids).eq("link", PHOTO_ASK_LINK)
      .order("created_at", { ascending: false }).limit(200);
    for (const a of asks ?? []) if (!asked.has(String(a.user_id))) asked.set(String(a.user_id), String(a.created_at));
  }
  if (uids.length) {
    const { data: photos } = await app.from("broj_face_photos")
      .select("user_id, sent_at, uploaded_at, withdraw_requested_at").in("user_id", uids);
    for (const b of photos ?? []) {
      door.set(String(b.user_id), b.withdraw_requested_at ? "withdraw" : b.uploaded_at ? "done" : b.sent_at ? "received" : "none");
    }
    // MOU 용품 결제 + 브로제이 자동 입력 결과(문서 82 · 하루 두 번 로봇이 넣는다)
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
      photo: {
        member: uid,
        path: uid ? (photo.get(uid)?.path ?? null) : null,
        by: uid && photo.has(uid) ? (photo.get(uid)!.by === uid ? "self" : "staff") : null,
        at: uid ? (photo.get(uid)?.at ?? null) : null,
        asked_at: uid ? (asked.get(uid) ?? null) : null,
      },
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

/** 행사 · 시작일 확인 — 문제면 실패 응답, 괜찮으면 null */
function badCampStart(camp: any, startRaw: unknown): Response | null {
  if (!camp?.is_active) return fail("CLOSED", "진흥회 행사가 꺼져 있어요");
  const start = String(startRaw ?? "");
  const from = kstDay(new Date(camp.starts_at)), until = kstDay(new Date(camp.ends_at));
  if (!isIsoDay(start) || start < from || start > until) return fail("BAD_START", `시작일은 ${from} ~ ${until} 사이로 넣어 주세요`);
  return null;
}

/** 명단에 한 사람 넣기 — 넣기 · 한 번에 넣기가 같이 쓴다. 정원(20)은 DB 트리거가 막는다(ROSTER_FULL). */
async function insertOne({ app, now }: Ctx, uid: string, camp: any, it: any, start: string, auto: boolean): Promise<KwsaAddResult> {
  const phone = normPhone(it?.phone);
  const name = cleanName(it?.name);
  const base = { phone, name: name ?? String(it?.name ?? "").slice(0, 20) };
  if (!name) return { ...base, ok: false, code: "BAD_NAME", message: "이름을 확인해 주세요" };
  if (!isMobile(phone)) return { ...base, ok: false, code: "BAD_PHONE", message: "휴대폰 번호를 확인해 주세요" };
  if (!isGender(it?.gender)) return { ...base, ok: false, code: "BAD_GENDER", message: "성별을 골라 주세요(브로제이 등록에 필요해요)" };
  const birth = it?.birth_date ? String(it.birth_date) : null;
  if (birth && (!isIsoDay(birth) || birth < "1920-01-01" || birth > kstDay(now))) return { ...base, ok: false, code: "BAD_BIRTH", message: "생년월일을 확인해 주세요" };
  const note = String(it?.note ?? "").trim().slice(0, 200) || null;
  const { error } = await app.from("promo_roster").insert({
    campaign_key: KWSA_CAMPAIGN, phone, name, start_date: start, note, added_by: uid, auto_send: auto, gender: it.gender, birth_date: birth,
  });
  if (error) {
    if (error.code === "23505") return { ...base, ok: false, code: "DUP", message: "이미 명단에 있는 번호예요" };
    if (String(error.message).includes("ROSTER_FULL")) return { ...base, ok: false, code: "FULL", message: `${camp?.max_roster ?? 20}명이 다 찼어요` };
    return { ...base, ok: false, code: "ADD_FAILED", message: "명단에 넣지 못했어요: " + error.message };
  }
  return { ...base, ok: true, message: `${name}님을 넣었어요` };
}

/** 넣기 전 확인 — 이미 명단 · 기존 회원(153OS 아무 지점, 선릉 · 유효 먼저) · 앱 계정 */
async function checkPhones({ app, os }: Ctx, phones: string[]): Promise<KwsaCheck[]> {
  if (!phones.length) return [];
  const { data: inRoster } = await app.from("promo_roster").select("phone").eq("campaign_key", KWSA_CAMPAIGN).in("phone", phones);
  const roster = new Set((inRoster ?? []).map((r: any) => String(r.phone)));
  const { data: profs } = await app.from("profiles").select("phone_number").in("phone_number", phones);
  const apps = new Set((profs ?? []).map((p: any) => String(p.phone_number)));
  const { data: mems, error } = await os.from("members").select("phone, status, branch_id")
    .is("deleted_at", null).in("phone", phones.flatMap((ph) => [ph, fmtPhone(ph)]));
  if (error) throw new Error("기존 회원을 확인하지 못했어요: " + error.message);
  const { data: brs } = await os.from("branches").select("id, name");
  const bname = new Map<string, string>((brs ?? []).map((b: any) => [String(b.id), String(b.name)] as [string, string]));
  const best = new Map<string, { branch: string; status: string; rank: number }>();
  for (const m of mems ?? []) {
    const ph = normPhone(m.phone);
    const rank = (m.branch_id === OS_BRANCH_ID ? 0 : 2) + (m.status === "active" ? 0 : 1);
    const cur = best.get(ph);
    if (!cur || rank < cur.rank) best.set(ph, { branch: bname.get(String(m.branch_id)) ?? "다른 지점", status: String(m.status ?? ""), rank });
  }
  return phones.map((phone) => {
    const b = best.get(phone);
    return { phone, in_roster: roster.has(phone), member: b ? { branch: b.branch, status: b.status } : null, app: apps.has(phone) };
  });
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

    if (action === "check") {
      const phones = [...new Set((Array.isArray(body?.phones) ? body.phones : []).map(normPhone).filter(isMobile))].slice(0, 40) as string[];
      return json({ ok: true, checks: await checkPhones(ctx, phones) });
    }

    if (action === "add_many") {
      const camp = await loadCampaign(app);
      const bad = badCampStart(camp, body?.start_date);
      if (bad) return bad;
      const start = String(body.start_date);
      const items = (Array.isArray(body?.items) ? body.items : []).slice(0, 20);
      if (!items.length) return fail("EMPTY", "넣을 사람이 없어요");
      const auto = body?.auto_send !== false;
      const results: KwsaAddResult[] = [];
      for (const it of items) results.push(await insertOne(ctx, uid, camp, it, start, auto));
      // 이미 앱 계정까지 있는 사람(예전 회원 등)이면 자동 보내기가 바로 보낸다
      let rows = await loadRows(ctx);
      let sentNow = 0;
      for (const res of results) {
        const me = res.ok ? rows.find((r) => r.phone === res.phone) : undefined;
        if (me && me.auto_send && me.broj === "ok" && !me.link_status && (await sendLink(ctx, me)).ok) sentNow++;
      }
      if (sentNow) rows = await loadRows(ctx);
      const added = results.filter((r) => r.ok).length;
      const dup = results.filter((r) => r.code === "DUP").length;
      const other = results.length - added - dup;
      const parts = [added ? `${added}명을 명단에 넣었어요` : "넣은 사람이 없어요"];
      if (dup) parts.push(`이미 명단 ${dup}명`);
      if (other) parts.push(`못 넣음 ${other}명`);
      if (sentNow) parts.push(`가입 링크 문자 ${sentNow}명은 ${sendWhenKo(nextSendAt(ctx.now), ctx.now)} 가요`);
      return json({ ok: added > 0, message: parts.join(" · "), results, list: await buildList(ctx, rows) });
    }

    const phone = normPhone(body?.phone);
    if (action === "add") {
      const camp = await loadCampaign(app);
      const bad = badCampStart(camp, body?.start_date);
      if (bad) return bad;
      const res = await insertOne(ctx, uid, camp, body, String(body.start_date), body?.auto_send !== false);
      if (!res.ok) return fail(res.code ?? "ADD_FAILED", res.message);
      const name = res.name;
      // 이미 앱 계정까지 있는 사람(예전 회원 등)이면 자동 보내기가 바로 보낸다
      let rows = await loadRows(ctx);
      const me = rows.find((r) => r.phone === phone);
      let message = `${name}님을 명단에 넣었어요`;
      if (me && me.auto_send && me.broj === "ok") {
        const sent = await sendLink(ctx, me);
        if (sent.ok) {
          message += ` · 가입 링크 문자는 ${sendWhenKo(sent.at ? new Date(sent.at) : ctx.now, ctx.now)} 가요`;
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
      const message = `가입 링크 문자를 예약했어요 · ${sendWhenKo(res.at ? new Date(res.at) : ctx.now, ctx.now)} 가요`;
      return json({ ok: true, message, list: await buildList(ctx) });
    }
    if (action === "photo_ask") {
      // 코치 확인 사진 부탁 — 앱 알림(+ 휴대폰 알림) 한 통 · 같은 분께 20시간에 한 번 (12/10)
      if (!r.uid || !r.joined) return fail("NOT_JOINED", "앱에 가입한 분께만 보낼 수 있어요");
      if (r.photo.path) return fail("HAS_PHOTO", "이미 코치 확인 사진이 있어요");
      if (!canAskPhoto(r, ctx.now)) return fail("TOO_SOON", "오늘 이미 부탁을 보냈어요 · 내일 다시 보낼 수 있어요");
      const { error } = await app.from("notifications").insert({ user_id: r.uid, title: PHOTO_ASK_TITLE, body: PHOTO_ASK_BODY, link: PHOTO_ASK_LINK });
      if (error) return fail("ASK_FAILED", "알림을 보내지 못했어요: " + error.message);
      return json({ ok: true, message: `${r.name}님께 사진 부탁 알림을 보냈어요`, list: await buildList(ctx) });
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

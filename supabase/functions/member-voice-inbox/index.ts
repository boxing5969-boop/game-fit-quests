// 받은 설문·고객의 소리 — 본사 전용 읽기 (2026-10-18 대표님: "설문조사랑 앱 오류 신고 … 회원님들이 보낸 것 자세히 볼 수 있게").
//
// 만족도 조사 응답과 고객의 소리는 일일경영리포트(153OS) DB 에 저장된다 (앱 설문 화면도 QR 과 같은 공개 경로로 보낸다).
// 앱 화면(설문·소리함 → 받은 응답)이 이 함수를 부르면:
//   1) 부른 사람이 앱의 본사(super_admin · admin)인지 확인하고
//   2) 153OS 를 서버 키(OS_SERVICE_KEY — 서버에만 있다)로 읽어 최근 6개월 것만 돌려준다.
// 읽기 전용이다. 처리 상태 바꾸기는 경영리포트에서 한다(만족도 조사 답변은 앱 survey_replies). 연락처는 가운데를 가려서 보낸다.
// 운동 후 설문(153OS 64단계 · 입장 90분 뒤 문자 링크 · 이름 없이 받는 설문)은 `workouts` 로 따로 보낸다
//   (2026-12-22 대표님 「마이복서153 설문에도 연결해줘 거기서 확인할게」) — 하루 수십 건이 될 수 있어 만족도 조사 목록(LIMIT)을 밀어내지 않게.
//   설문 번호는 153OS survey_qr_codes.qr_type = 'after_workout' 에서 찾는다. 0~10 추천 점수(보기 글 없는 점수 문항)는 '1 / 10' 글로.
// verify_jwt = true (로그인한 앱 사용자만).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const DAY = 86400000;
const LOOKBACK_DAYS = 180;
const LIMIT = 80;
/** 운동 후 설문 — 최근 것부터 이만큼 */
const WORKOUT_LIMIT = 300;
const SURVEY_SELECT =
  "id, submitted_at, is_anonymous, respondent_name, branches(name), survey_templates(title), members(name), survey_answers(answer_text, answer_score, survey_questions(question_text, question_type, order_index, options, metric_key))";

const maskPhone = (p: unknown): string | null => {
  const d = String(p ?? "").replace(/\D/g, "");
  if (d.length < 8) return null;
  return `${d.slice(0, 3)}-****-${d.slice(-4)}`;
};
const one = (v: any) => (Array.isArray(v) ? v[0] ?? null : v ?? null);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const OS_URL = Deno.env.get("OS_SUPABASE_URL") || "https://tbxdrfowanyksgdicryl.supabase.co";
  const OS_KEY = Deno.env.get("OS_SERVICE_KEY") || "";
  if (!OS_KEY) return json({ error: "os_not_configured" }, 500);

  // 1) 본사인지 확인
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "not_authenticated" }, 401);
  const app = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
  const { data: who, error: whoErr } = await app.auth.getUser(token);
  if (whoErr || !who?.user) return json({ error: "not_authenticated" }, 401);
  const { data: roles, error: roleErr } = await app
    .from("user_roles")
    .select("role")
    .eq("user_id", who.user.id)
    .in("role", ["super_admin", "admin"])
    .limit(1);
  if (roleErr) return json({ error: "role_check_failed" }, 500);
  if (!roles?.length) return json({ error: "forbidden" }, 403);

  // 2) 153OS 읽기
  const os = createClient(OS_URL, OS_KEY, { auth: { persistSession: false } });
  const since = new Date(Date.now() - LOOKBACK_DAYS * DAY).toISOString();
  // 운동 후 설문 번호 — 따로 모은다
  const aw = await os.from("survey_qr_codes").select("survey_template_id").eq("qr_type", "after_workout");
  if (aw.error) {
    console.error("member-voice-inbox os after_workout", aw.error.message);
    return json({ error: "os_query_failed" }, 502);
  }
  const awIds = [...new Set((aw.data ?? []).map((q: any) => String(q.survey_template_id)).filter(Boolean))];
  let sq = os.from("survey_responses").select(SURVEY_SELECT).gte("submitted_at", since);
  if (awIds.length) sq = sq.not("survey_template_id", "in", `(${awIds.join(",")})`);
  const [s, v, w] = await Promise.all([
    sq.order("submitted_at", { ascending: false }).limit(LIMIT),
    os
      .from("member_feedback")
      .select("id, created_at, category, rating, content, coach_name, draw_opt_in, contact_name, contact_phone, status, branches(name)")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    awIds.length
      ? os
          .from("survey_responses")
          .select(SURVEY_SELECT)
          .in("survey_template_id", awIds)
          .gte("submitted_at", since)
          .order("submitted_at", { ascending: false })
          .limit(WORKOUT_LIMIT)
      : Promise.resolve({ data: [] as any[], error: null }),
  ]);
  if (s.error || v.error || w.error) {
    console.error("member-voice-inbox os query", s.error?.message ?? v.error?.message ?? w.error?.message);
    return json({ error: "os_query_failed" }, 502);
  }

  const toSurvey = (r: any) => {
    let nps: number | null = null;
    const answers = (r.survey_answers ?? [])
      .map((a: any) => {
        const q = one(a.survey_questions);
        const max = Number(q?.options?.max);
        // 보기 답은 QR · 예전 응답에 글 없이 번호(answer_score)만 남아 있다 — 보기 글로 채운다 (2026-10-30, 받은 설문함에 '답 없음'으로 보이던 것)
        const choices = Array.isArray(q?.options?.choices) ? q.options.choices : null;
        const sc = typeof a.answer_score === "number" ? a.answer_score : null;
        const picked = q?.question_type === "multiple_choice" && choices && sc != null && sc >= 1 && sc <= choices.length ? String(choices[sc - 1]) : null;
        // 보기 글 없는 점수 문항(운동 후 설문 0~10 추천 점수) — '1 / 10' 글로 (2026-12-22, '답 없음'으로 보이던 것)
        const scale = q?.question_type === "multiple_choice" && !choices && sc != null && Number.isFinite(max) && max > 0 ? `${sc} / ${max}` : null;
        if (q?.metric_key === "session_nps" && sc != null) nps = sc;
        return {
          q: String(q?.question_text ?? ""),
          type: String(q?.question_type ?? "text"),
          order: Number(q?.order_index ?? 0),
          text: a.answer_text || picked || scale || null,
          score: a.answer_score ?? null,
          max: Number.isFinite(max) && max > 0 ? max : null,
        };
      })
      .sort((a: any, b: any) => a.order - b.order);
    const rated = answers.filter((a: any) => a.type === "rating" && typeof a.score === "number");
    const avg = rated.length ? Math.round((rated.reduce((n: number, a: any) => n + a.score, 0) / rated.length) * 10) / 10 : null;
    const name = r.is_anonymous ? null : r.respondent_name || one(r.members)?.name || null;
    return {
      id: r.id,
      at: r.submitted_at,
      branch: one(r.branches)?.name ?? null,
      title: one(r.survey_templates)?.title ?? "설문",
      anonymous: !!r.is_anonymous,
      who: name,
      avg,
      nps,
      answers: answers.map(({ order: _o, ...rest }: any) => rest),
    };
  };
  const surveys = (s.data ?? []).map(toSurvey);
  const workouts = (w.data ?? []).map(toSurvey);

  const voices = (v.data ?? []).map((f: any) => ({
    id: f.id,
    at: f.created_at,
    branch: one(f.branches)?.name ?? null,
    category: f.category ?? "free",
    rating: typeof f.rating === "number" ? f.rating : null,
    content: f.content ?? "",
    coach: f.coach_name || null,
    draw: !!f.draw_opt_in,
    who: f.contact_name || null,
    phone: maskPhone(f.contact_phone),
    status: f.status ?? "new",
  }));

  return json({ surveys, voices, workouts, since });
});

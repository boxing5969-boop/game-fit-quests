-- 🧭 성향 검사 판 2 — 64문항 · 64유형 · 7칸 (2026-12-08 대표님 「Mbti 최근나온 64가지 문항 최대한 정확하게 나올수있도록 업그레이드하자」
--    → 「64문항 → 64유형」 · 「회원 + 코치님 카드」 · 「7칸」 · 문항 · 채점 = supabase/functions/_shared/type64.ts)
--
-- 1) 회원: member_style_save — 값 1~7(판 1 은 1~5 그대로 들어온다) · 답 수 30~100(판 1 = 36 · 판 2 = 84 + 답 믿음 글자 zq · zs)
--    함수 모양은 그대로(create or replace) — 몸통은 DB 지금 정의(2026-12-09 읽음) 위에 두 줄만 바꿈.
-- 2) 코치님: coach_mind_profiles.mbti_ext — 64문항 검사로 정한 뒤 두 글자(A/T · C/S, 예: 'AC')
--    · coach_mind_set_ext(p_ext) 새 함수(카드를 먼저 저장한 뒤 화면이 부른다 · MBTI 가 검사 결과일 때만)
--    · _coach_mind_view 에 mbti_ext · coach_mind_save 는 MBTI 가 바뀌거나 검사 결과가 아니면 mbti_ext 를 비움 · coach_mind_clear 도 비움
--    · 오삼코치 지시문에는 넣지 않는다(코치 맞춤 글은 그대로 · 화면에만 보인다).

create or replace function public.member_style_save(p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  k text; v jsonb; n int := 0;
  v_rewarded timestamptz;
begin
  if v_uid is null then raise exception '로그인이 필요해요' using errcode = '42501'; end if;
  if not public._is_active_member(v_uid) then raise exception '승인된 회원만 검사할 수 있어요' using errcode = '42501'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then raise exception '답 모양이 틀렸어요' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p_answers) loop
    n := n + 1;
    if k !~ '^[a-z][a-z0-9_]{0,15}$' then raise exception '답 모양이 틀렸어요' using errcode = '22023'; end if;
    if jsonb_typeof(v) = 'number' then
      if (v::text)::numeric not in (1, 2, 3, 4, 5, 6, 7) then raise exception '답 모양이 틀렸어요' using errcode = '22023'; end if;
    elsif jsonb_typeof(v) = 'string' then
      if char_length(v #>> '{}') > 20 then raise exception '답 모양이 틀렸어요' using errcode = '22023'; end if;
    else
      raise exception '답 모양이 틀렸어요' using errcode = '22023';
    end if;
  end loop;
  if n < 30 or n > 100 then raise exception '모든 문항에 답해 주세요' using errcode = '22023'; end if;

  insert into public.member_style_profiles as m (user_id, answers, consent_at, scores, card, card_at, card_model, removed_at, updated_at)
  values (v_uid, p_answers, now(), null, null, null, null, null, now())
  on conflict (user_id) do update
    set answers = excluded.answers, consent_at = now(), scores = null, card = null, card_at = null,
        card_model = null, removed_at = null, updated_at = now()
  returning m.rewarded_at into v_rewarded;

  if v_rewarded is null then
    perform public.grant_gems(v_uid, 3000, '성향 검사 완료 보상');
    update public.member_style_profiles set rewarded_at = now() where user_id = v_uid;
    return jsonb_build_object('ok', true, 'reward', 3000);
  end if;
  return jsonb_build_object('ok', true, 'reward', 0);
end;
$function$;

alter table public.coach_mind_profiles add column if not exists mbti_ext text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coach_mind_profiles_mbti_ext_chk') then
    alter table public.coach_mind_profiles
      add constraint coach_mind_profiles_mbti_ext_chk check (mbti_ext is null or mbti_ext ~ '^[AT][CS]$');
  end if;
end $$;

create or replace function public._coach_mind_view(r public.coach_mind_profiles)
returns jsonb
language sql
stable
set search_path to 'public'
as $function$
  select jsonb_build_object('mbti', r.mbti, 'mbti_source', r.mbti_source, 'mbti_ext', r.mbti_ext, 'answers', r.answers,
                            'note_power', r.note_power, 'note_know', r.note_know,
                            'summary', r.summary, 'summary_at', r.summary_at,
                            'consent_at', r.consent_at, 'updated_at', r.updated_at);
$function$;

create or replace function public.coach_mind_save(p_answers jsonb, p_mbti text default null::text, p_mbti_source text default null::text,
                                                  p_note_power text default null::text, p_note_know text default null::text,
                                                  p_consent boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_ans jsonb := public._coach_mind_clean(p_answers);
  v_mbti text := upper(nullif(btrim(coalesce(p_mbti, '')), ''));
  v_src text := nullif(btrim(coalesce(p_mbti_source, '')), '');
  v_branch text;
  r public.coach_mind_profiles%rowtype;
begin
  if not public._strategy_staff(v_uid) then raise exception '코치진만 쓸 수 있어요'; end if;
  if not coalesce(p_consent, false) then raise exception '안내를 읽고 동의해 주세요'; end if;
  if not (v_ans ? 'order') or not (v_ans ? 'tone') then raise exception '「피드백은 이렇게」의 순서와 말투는 꼭 골라 주세요'; end if;
  if v_mbti is not null and v_mbti !~ '^[EI][SN][TF][JP]$' then raise exception 'MBTI 값이 잘못됐어요'; end if;
  if v_mbti is null then
    v_src := null;
  elsif v_src is null or v_src not in ('test', 'guess') then
    v_src := 'guess';
  end if;
  select branch_name into v_branch from public.profiles where user_id = v_uid;

  insert into public.coach_mind_profiles as m (coach_id, branch_name, answers, mbti, mbti_source, note_power, note_know,
                                               summary, summary_at, consent_at, created_at, updated_at, cleared_at, cleared_by)
  values (v_uid, v_branch, v_ans, v_mbti, v_src,
          nullif(left(btrim(coalesce(p_note_power, '')), 120), ''),
          nullif(left(btrim(coalesce(p_note_know, '')), 200), ''),
          null, null, now(), now(), now(), null, null)
  on conflict (coach_id) do update
     set branch_name = excluded.branch_name, answers = excluded.answers, mbti = excluded.mbti, mbti_source = excluded.mbti_source,
         -- 64유형 뒤 두 글자는 같은 검사 결과 MBTI 일 때만 남긴다(바뀌면 화면이 coach_mind_set_ext 로 다시 넣는다)
         mbti_ext = case when excluded.mbti is distinct from m.mbti or excluded.mbti_source is distinct from 'test' then null else m.mbti_ext end,
         note_power = excluded.note_power, note_know = excluded.note_know, summary = null, summary_at = null,
         consent_at = coalesce(m.consent_at, now()), updated_at = now(), cleared_at = null, cleared_by = null
  returning * into r;
  return public._coach_mind_view(r);
end $function$;

create or replace function public.coach_mind_clear(p_coach uuid default null::uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_target uuid := coalesce(p_coach, v_uid);
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  if v_target <> v_uid and not public._strategy_hq(v_uid) then raise exception '다른 분의 카드는 대표님만 지울 수 있어요'; end if;
  update public.coach_mind_profiles
     set answers = '{}'::jsonb, mbti = null, mbti_source = null, mbti_ext = null, note_power = null, note_know = null,
         summary = null, summary_at = null, consent_at = null, cleared_at = now(), cleared_by = v_uid, updated_at = now()
   where coach_id = v_target;
end $function$;

-- 64문항 검사 결과의 뒤 두 글자 — 내 카드에만 · MBTI 가 검사 결과로 저장돼 있을 때만
create or replace function public.coach_mind_set_ext(p_ext text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_ext text := upper(btrim(coalesce(p_ext, '')));
  r public.coach_mind_profiles%rowtype;
begin
  if not public._strategy_staff(v_uid) then raise exception '코치진만 쓸 수 있어요'; end if;
  if v_ext !~ '^[AT][CS]$' then raise exception '64유형 글자가 잘못됐어요'; end if;
  update public.coach_mind_profiles
     set mbti_ext = v_ext, updated_at = now()
   where coach_id = v_uid and mbti is not null and mbti_source = 'test'
  returning * into r;
  if not found then raise exception '먼저 MBTI 를 검사 결과로 저장해 주세요'; end if;
  return public._coach_mind_view(r);
end $function$;

revoke all on function public._coach_mind_view(public.coach_mind_profiles) from public, anon, authenticated;
revoke all on function public.coach_mind_set_ext(text) from public, anon;
grant execute on function public.coach_mind_set_ext(text) to authenticated;

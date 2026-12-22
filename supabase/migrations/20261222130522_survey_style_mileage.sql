-- 만족도 조사 · 성향 검사 보상 3,000 → 성인은 153 마일리지 (2026-12-22 대표님 「3000마일리지」 · docs/features/95)
--   만 5~13세(_is_kids_member)는 캐릭터에 쓰는 챔피언 머니 그대로 · 고객의 소리(5,000)도 그대로.
--   마일리지는 grant_mileage(kind adjust · idem_key 로 한 번만). 이미 챔피언 머니로 받은 회원은 다시 주지 않는다.
create or replace function public.claim_survey_reward(p_kind text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  _uid uuid := auth.uid();
  _month date := date_trunc('month', (now() at time zone 'Asia/Seoul'))::date;
  _amount integer;
  _mileage boolean;
begin
  if _uid is null then raise exception 'Not authorized'; end if;
  if p_kind not in ('satisfaction', 'feedback') then
    return jsonb_build_object('granted', false, 'reason', 'bad_kind');
  end if;
  if exists (select 1 from profiles where user_id = _uid and is_staff is true)
     or exists (select 1 from user_roles where user_id = _uid
                  and role in ('super_admin', 'admin', 'branch_manager', 'coach')) then
    return jsonb_build_object('granted', false, 'reason', 'staff');
  end if;
  _amount := case p_kind when 'satisfaction' then 3000 else 5000 end;
  _mileage := p_kind = 'satisfaction' and not public._is_kids_member(_uid);
  insert into survey_rewards (user_id, kind, month, amount)
  values (_uid, p_kind, _month, _amount)
  on conflict do nothing;
  if not found then
    return jsonb_build_object('granted', false, 'reason', 'already', 'amount', _amount);
  end if;
  if _mileage then
    perform public.grant_mileage(_uid, 'adjust', _amount, '만족도 조사 참여',
      'survey:satisfaction:' || _uid || ':' || to_char(_month, 'YYYY-MM'));
  else
    perform public.grant_gems(_uid, _amount,
      case p_kind when 'satisfaction' then '만족도 조사 참여 보상' else '고객의 소리 참여 보상' end);
  end if;
  return jsonb_build_object('granted', true, 'amount', _amount,
    'currency', case when _mileage then 'mileage' else 'gems' end);
end;
$function$;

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
  v_mileage boolean;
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
    -- 성인 회원 = 마일리지 · 만 5~13세와 지도진 = 챔피언 머니
    v_mileage := not public._is_kids_member(v_uid)
      and not exists (select 1 from public.profiles where user_id = v_uid and is_staff is true)
      and not exists (select 1 from public.user_roles where user_id = v_uid
                        and role in ('super_admin', 'admin', 'branch_manager', 'coach'));
    if v_mileage then
      perform public.grant_mileage(v_uid, 'adjust', 3000, '성향 검사 완료', 'member-style:' || v_uid);
    else
      perform public.grant_gems(v_uid, 3000, '성향 검사 완료 보상');
    end if;
    update public.member_style_profiles set rewarded_at = now() where user_id = v_uid;
    return jsonb_build_object('ok', true, 'reward', 3000, 'currency', case when v_mileage then 'mileage' else 'gems' end);
  end if;
  return jsonb_build_object('ok', true, 'reward', 0);
end;
$function$;

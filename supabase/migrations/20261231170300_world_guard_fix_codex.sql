-- Applied via Supabase MCP on 2027-01-01 KST; filename uses the server-assigned UTC migration version.
-- Original reviewed patch: 153-world/db/20261231102256_world_guard_fix.sql
-- 153 웰니스 월드 보안 고침 (2026-12-31 대표님 「최고성능 검수하자」)
--   H1 건강 줄 지킴이가 줄 보안보다 먼저 돌아, 남의 번호로 저장을 해 보면 오류 글로 그 사람의 나이대와 동의 여부를 알 수 있던 것
--   L6 「모두 지우기」 뒤에도 지난 「갈 시간」 약속이 남던 것(world_plan(-1))
--   L10 메일 거르개를 화면 · 접속 서버와 같게(Postgres 의 \w 는 한글도 잡는다)
--   운영 정의 위에서 고친 전문이다. create or replace 라 권한과 트리거는 그대로 남는다.

create or replace function world.health_guard()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  -- 이 트리거는 줄 보안(RLS)보다 먼저 돈다. 남의 번호면 나이와 동의를 보기 전에 돌려보낸다(까닭 말로 남의 나이대와 동의 여부가 새지 않게)
  if auth.uid() is not null and new.user_id is distinct from auth.uid() then
    raise exception '내 기록만 저장할 수 있어요' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.body is null or new.body is not distinct from old.body) and (new.mind is null or new.mind is not distinct from old.mind) then
    new.updated_at := now();
    return new;
  end if;
  -- 나이를 모르면(생년월일이 비었거나 못 읽음) 저장하지 않는다
  if (new.body is not null or new.mind is not null)
     and coalesce((select world.age_of(p.birth_date) from public.profiles p where p.user_id = new.user_id), 0) < 14 then
    raise exception '건강 정보는 만 14세부터 저장할 수 있어요' using errcode = '42501';
  end if;
  if new.body is not null and not world.agreed(new.user_id, 'health') then
    raise exception '몸 정보 저장에 동의해야 저장할 수 있어요' using errcode = '42501';
  end if;
  if new.mind is not null and not world.agreed(new.user_id, 'mind') then
    raise exception '마음 기록 저장에 동의해야 저장할 수 있어요' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $function$;

create or replace function public.world_plan(p_hour int default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_h int := extract(hour from now() at time zone 'Asia/Seoul')::int;
begin
  -- 「모두 지우고 처음부터」: 지난 약속까지 모두. 문이 닫혀 있거나 수강권이 끝나도 내 것은 지울 수 있다
  if p_hour = -1 then
    delete from public.world_plans where user_id = v_me;
    return null;
  end if;
  if not world.can_enter() then raise exception '회원님만 할 수 있어요' using errcode = '42501'; end if;
  delete from public.world_plans where day < v_today - 90;
  if p_hour is null then
    delete from public.world_plans where user_id = v_me and day = v_today;
  else
    if p_hour < greatest(6, v_h) or p_hour > 23 then raise exception '지금보다 뒤 시간을 골라 주세요' using errcode = '22023'; end if;
    insert into public.world_plans (user_id, day, hour, branch_name) values (v_me, v_today, p_hour, world.gym_of(v_me))
    on conflict (user_id, day) do update set hour = excluded.hour, branch_name = excluded.branch_name, at = now();
  end if;
  return public.world_gym();
end $$;

create or replace function world.bad_link(t text)
 returns boolean language sql immutable set search_path to ''
as $function$
  select coalesce(
      t ~ '(^|[^\d가-힣a-zA-Z]|[가-힣]\s|번호|전화|연락처|폰)((?:\+|00)?82[\s\-./·_,()ㅡ—–~에]*0?|[0oO공영ㅇ⓪][\s\-./·_,()ㅡ—–~에]*)[1일①][\s\-./·_,()ㅡ—–~에]*[016789공영ㅇoO육륙칠팔구⓪①⑥⑦⑧⑨](?:[\s\-./·_,()ㅡ—–~에]*[\doO공영ㅇ일이삼사오육륙칠팔구⓪①②③④⑤⑥⑦⑧⑨]){7,8}(?!\d)'
      or t ~ '(^|[^\d])0\d{1,2}[\s\-.)ㅡ—–]+\d{3,4}[\s\-.ㅡ—–]+\d{4}(?!\d)'
      or t ~ '(^|[^\d])0\s*1\s*[016789]\s*에\s*\d{3,4}\s*에\s*\d{4}(?!\d)'
      or t ~* '[a-zA-Z0-9_.+-]+\s*@\s*[a-zA-Z0-9_-]+\s*\.\s*[a-zA-Z0-9_.]+|[a-zA-Z0-9_.+-]+\s*(?:@|골뱅이)\s*(?:naver|gmail|daum|hanmail|kakao|nate|icloud|outlook|네이버|지메일|다음|한메일)[a-zA-Z0-9_.]*'
      or t ~* '[a-zA-Z0-9_.+-]+\s*[([]\s*at\s*[)\]]\s*[a-zA-Z0-9_-]+(?:\s*[([]?\s*(?:dot|점)\s*[)\]]?\s*[a-zA-Z0-9_-]+)*'
      or t ~ '\d{1,4}\s*동\s*\d{2,4}\s*호(?!\s*(?:실|선|점))'
      or t ~* '(?:https?://|www\.)\S+|(?!v?\d+\.)[a-z0-9][a-z0-9-]*\s*(?:\.|점\s*)(?:com|net|org|kr|me|ly|gg|io|co|page|link|site|xyz|app|dev|shop|tv)(?![a-z0-9])(?:/\S*)?'
      or t ~* '((?:^|[^가-힣])아\s*이\s*디)(\s*(?:은|는|이|:)?\s*)@?[a-z0-9][a-z0-9._-]{3,}'
      or t ~* '((?:^|[^a-z])id)(\s*(?:은|는|이|:)\s*)@?[a-z0-9][a-z0-9._-]{3,}'
      or t ~* '(카카오톡|카\s*톡|ㅋㅌ|카카오|kakao(?:talk)?(?![a-z])|인스타그램|인스타|insta(?:gram)?(?![a-z])|텔레그램|텔레|디스코드|디엠|(?:^|[^a-z])dm(?![a-z]))(\s*(?:친추|추가|아\s*이?\s*디)?\s*(?:은|는|이|:)?\s*)@?(?=[a-z0-9._-]*[a-z])[a-z0-9][a-z0-9._-]{3,}'
      or t ~* '(^|[^가-힣])(라인\s*(?:친추|추가|아\s*이?\s*디)?\s*(?:은|는|이|:)?\s*)@?(?=[a-z0-9._-]*[a-z])[a-z0-9][a-z0-9._-]{3,}'
      or t ~* '(^|\s)@[a-z0-9][a-z0-9._-]{2,}'
      or t ~ '오픈\s*채팅(?:방)?', false)
$function$;


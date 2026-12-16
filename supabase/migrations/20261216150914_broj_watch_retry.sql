-- 브로제이 문지기 — 실패한 건 다시 깨우기 (2026-12-17 대표님 「진행하자 · 실패가 지속되지 않게」)
-- 전: 문지기(broj_watch_due)는 새 건이 들어올 때만 로봇을 깨워서, 실패한 건(attempts < 3)은 새 건이 올 때까지 다시 돌지 않았다
--     (12/16 22:30 이○○ 님 홀딩 1번 실패 → 그대로 남음).
-- 후: 새 건이 없어도, 지금 할 일 목록에 있는 실패 건 가운데 마지막 실패에서 20분 지난 것이 있으면 깨운다.
--     회차 사이 20분 · 하루 6회차까지 · 브로제이 로그인 풀림으로 멈춘 회차가 3시간 안에 있으면 쉰다(사람이 로그인할 때까지 알림 되풀이 막기).
--     3번 실패하면 할 일 목록(broj_entry_pending 등)에서 빠져 데스크 몫이 된다 — 그 규칙은 그대로.
create or replace function public.broj_watch_due(p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_hash text;
  s public.broj_entry_settings%rowtype;
  v_key text;
  q jsonb;
  w jsonb;
  n jsonb;
  v_ids text[];
  v_new text[];
  v_retry text[];
  v_hour int;
begin
  select value into v_hash from public.internal_sync_config where key = 'broj_watch_token';
  if v_hash is null or p_token is null or length(p_token) < 32
     or encode(extensions.digest(p_token, 'sha256'), 'hex') <> v_hash then
    raise exception 'FORBIDDEN';
  end if;

  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.instant_enabled then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;
  if not (s.enabled or s.refund_mode <> 'off' or s.hold_enabled) then
    return jsonb_build_object('due', false, 'why', 'off');
  end if;

  v_hour := extract(hour from (now() at time zone 'Asia/Seoul'))::int;
  if v_hour < 7 or v_hour >= 23 then
    return jsonb_build_object('due', false, 'why', 'night');
  end if;

  if exists (select 1 from public.broj_runs r where r.finished_at is null and r.started_at > now() - interval '25 minutes') then
    return jsonb_build_object('due', false, 'why', 'running');
  end if;

  select key into v_key from public.broj_photo_export_key where id = 1;
  q := public.broj_entry_pending(v_key);
  w := public.kwsa_broj_pending(v_key);
  n := public.naver_broj_pending(v_key);

  select coalesce(array_agg(distinct x order by x), '{}') into v_ids from (
    select 'o:' || (o->>'order_id') x
      from jsonb_array_elements(coalesce(q->'orders', '[]')) o
     where coalesce(jsonb_array_length(o->'desk'), 0) = 0
    union all
    select 'c:' || (c->>'order_id') from jsonb_array_elements(coalesce(q->'cancels', '[]')) c
    union all
    select 'r:' || (r->>'order_id') from jsonb_array_elements(coalesce(q->'refunds', '[]')) r
    union all
    select 'h:' || (h->>'request_id') from jsonb_array_elements(coalesce(q->'holds', '[]')) h
     where coalesce(jsonb_array_length(h->'desk'), 0) = 0
    union all
    select 'k:' || (k->>'phone') from jsonb_array_elements(coalesce(w->'rows', '[]')) k
     where coalesce(k->>'gender', '') <> ''
    union all
    select 'n:' || (r->>'id') from jsonb_array_elements(coalesce(n->'rows', '[]')) r
     where coalesce(jsonb_array_length(r->'desk'), 0) = 0
  ) t where x is not null;

  select coalesce(array_agg(x), '{}') into v_new from unnest(v_ids) x where not (x = any (s.watch_seen));

  if cardinality(v_new) = 0 then
    -- 12/17: 실패한 건 다시(위 설명)
    select coalesce(array_agg(x), '{}') into v_retry from (
      select 'o:' || e.order_id::text x from public.broj_entries e
       where e.status = 'failed' and e.attempts < 3 and e.updated_at < now() - interval '20 minutes'
      union all
      select 'h:' || h.request_id::text from public.broj_hold_entries h
       where h.status = 'failed' and h.attempts < 3 and h.updated_at < now() - interval '20 minutes'
      union all
      select 'k:' || r.phone from public.promo_roster r
       where r.broj_status = 'failed' and r.broj_attempts < 3 and r.updated_at < now() - interval '20 minutes'
      union all
      select 'n:' || c.id::text from public.naver_pay_claims c
       where c.broj_status = 'failed' and c.broj_attempts < 3 and c.updated_at < now() - interval '20 minutes'
    ) t where x = any (v_ids);

    if cardinality(v_retry) > 0
       and not exists (select 1 from public.broj_runs r where r.started_at > now() - interval '20 minutes')
       and not exists (select 1 from public.broj_runs r
                        where r.started_at > now() - interval '3 hours' and r.note ~ '로그인.{0,6}풀')
       and (select count(*) from public.broj_runs r
             where r.requested_by = '문지기(실패 다시)'
               and r.started_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')) < 6 then
      update public.broj_entry_settings
         set watch_seen = v_ids, watch_at = now(),
             run_requested_at = now(), run_requested_by = '문지기(실패 다시)'
       where id = 1;
      return jsonb_build_object('due', true, 'new', 0, 'retry', cardinality(v_retry), 'pending', cardinality(v_ids));
    end if;

    if not (s.watch_seen <@ v_ids) then
      update public.broj_entry_settings
         set watch_seen = array(select x from unnest(s.watch_seen) x where x = any (v_ids))
       where id = 1;
    end if;
    return jsonb_build_object('due', false, 'why', 'nothing_new', 'pending', cardinality(v_ids));
  end if;

  update public.broj_entry_settings
     set watch_seen = v_ids, watch_at = now(),
         run_requested_at = now(), run_requested_by = '문지기(결제 직후)'
   where id = 1;
  return jsonb_build_object('due', true, 'new', cardinality(v_new), 'pending', cardinality(v_ids));
end;
$function$;

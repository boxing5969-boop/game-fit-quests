-- 브로제이 자동 입력 — 결제 직후 바로 (PC 문지기)
-- 2026-12-11 대표님 「앱에서 결제가되면 api를 만들어서 로봇에게 신호를 주고 로봇이 그때 등록할수있게」 → 「진행」
--
-- 대표님 PC 의 작은 스크립트(문지기, Windows 작업 스케줄러 1분)가 broj_watch_due(토큰)을 부른다.
-- 새로 생긴 할 일(앱 결제 · 앱 결제 취소 · 환불 기록 · 진흥회 3개월)이 있으면 회차를 요청해 두고
-- (run_requested_at — broj_run_begin 이 manual 로 바로 go) due=true 를 돌려준다 → 문지기가 PC 에서 Claude 를 실행.
-- 같은 할 일로는 한 번만 깨운다(watch_seen) — 실패한 주문 때문에 1분마다 다시 깨우지 않게. 새 할 일이 생길 때만.
-- 07~22시(한국)만 · 끄면(instant_enabled false) 하루 두 번(07:12 · 23:12) 그대로.
-- 할 일이 없으면 DB 에 아무것도 쓰지 않는다(1분마다 쓰기 없음 — 20261211020319 와 같은 결).
-- 토큰은 PC 에만 · DB 에는 sha256 (internal_sync_config 'broj_watch_token').

alter table public.broj_entry_settings
  add column if not exists instant_enabled boolean not null default false,
  add column if not exists watch_seen text[] not null default '{}',
  add column if not exists watch_at timestamptz;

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
  v_ids text[];
  v_new text[];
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
  if not (s.enabled or s.refund_mode <> 'off') then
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

  select coalesce(array_agg(distinct x order by x), '{}') into v_ids from (
    select 'o:' || (o->>'order_id') x
      from jsonb_array_elements(coalesce(q->'orders', '[]')) o
     where coalesce(jsonb_array_length(o->'desk'), 0) = 0
    union all
    select 'c:' || (c->>'order_id') from jsonb_array_elements(coalesce(q->'cancels', '[]')) c
    union all
    select 'r:' || (r->>'order_id') from jsonb_array_elements(coalesce(q->'refunds', '[]')) r
    union all
    select 'k:' || (k->>'phone') from jsonb_array_elements(coalesce(w->'rows', '[]')) k
     where coalesce(k->>'gender', '') <> ''
  ) t where x is not null;

  select coalesce(array_agg(x), '{}') into v_new from unnest(v_ids) x where not (x = any (s.watch_seen));

  if cardinality(v_new) = 0 then
    -- 끝난 할 일은 기억에서 뺀다(바뀔 때만 쓴다)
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

revoke all on function public.broj_watch_due(text) from public;
grant execute on function public.broj_watch_due(text) to anon, authenticated, service_role;

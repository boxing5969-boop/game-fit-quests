-- 네이버 예약 결제 손님 → 브로제이 로봇 (2026-12-12 14:25 KST · 대표님 「로봇에 붙여」 · 문서 87 · 82)
-- 1) naver_broj_pending: 로봇이 앱 결제와 같은 모양으로 받게 바꾼다(member · lines · pay · memo · desk · checks).
--    결제수단은 브로제이 「네이버페이」(2025 선릉 데스크가 쓰던 결제수단 · 153OS sales_entries 확인).
--    1일권 · 짝 없는 상품 · 번호 이상 · 기간 · 금액 없음은 desk 로 — 로봇은 넣지 않고 naver_broj_mark 'desk'.
-- 2) broj_watch_due: PC 문지기가 데스크가 「맞아요」를 누른 네이버 결제도 새 할 일로 본다('n:' + id).
--    DB 지금 정의(12-11 broj_watch) 위에 naver 한 줄만 더했다.

create or replace function public.naver_broj_pending(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  s public.broj_entry_settings%rowtype;
  c record;
  v_rows jsonb := '[]'::jsonb;
  v_desk text[];
  v_checks text[];
  v_map jsonb;
  ml jsonb;
  v_price bigint;
  v_disc bigint;
  v_lines jsonb;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  select * into s from public.broj_entry_settings where id = 1;
  if not found or not s.enabled then
    return jsonb_build_object('enabled', false, 'rows', '[]'::jsonb);
  end if;

  for c in
    select nc.*, p.name as m_name,
           regexp_replace(coalesce(p.phone_number, ''), '[^0-9]', '', 'g') as m_phone,
           public._broj_birth(p.birth_date) as m_birth,
           case p.gender when '남' then '남성' when '여' then '여성' end as m_gender,
           mp.category as prod_category
      from public.naver_pay_claims nc
      left join lateral (
        select pp.name, pp.phone_number, pp.birth_date, pp.gender
          from public.profiles pp where pp.user_id = nc.user_id order by (pp.merged_into is null) desc limit 1
      ) p on true
      left join public.membership_products mp on mp.id = nc.product_id
     where nc.status = 'matched'
       and nc.branch_name = s.branch_name
       and (nc.broj_status is null or (nc.broj_status = 'failed' and nc.broj_attempts < 3))
     order by nc.resolved_at
  loop
    v_desk := '{}';
    v_checks := '{}';
    v_lines := '[]'::jsonb;
    if coalesce(c.m_phone, '') !~ '^01\d{8,9}$' then
      v_desk := array_append(v_desk, '회원 전화번호가 없거나 이상함');
    end if;
    if c.amount is null or c.amount <= 0 then
      v_desk := array_append(v_desk, '결제 금액이 없음');
    end if;
    if c.membership_start is null or c.membership_end is null then
      v_desk := array_append(v_desk, '수강권 기간이 없음');
    end if;
    select m.lines into v_map from public.broj_product_map m where m.app_key = 'membership:' || c.product_name;
    if coalesce(c.prod_category, 'membership') = 'daypass' then
      v_desk := array_append(v_desk, '1일권 — 데스크가 넣어 주세요');
    elsif v_map is null or jsonb_array_length(v_map) <> 1 then
      v_desk := array_append(v_desk, '짝 없는 상품: ' || c.product_name);
    else
      ml := v_map -> 0;
      v_price := coalesce((ml ->> 'price')::bigint, 0);
      v_disc := v_price - coalesce(c.amount, 0);
      if v_disc < 0 then
        v_checks := array_append(v_checks, '앱 금액이 브로제이 정가보다 큼: ' || c.product_name);
        v_price := coalesce(c.amount, 0);
        v_disc := 0;
      end if;
      if ml ? 'check' then
        v_checks := array_append(v_checks, ml ->> 'check');
      end if;
      v_lines := jsonb_build_array(jsonb_build_object(
        'app', c.product_name, 'app_kind', 'membership', 'app_months', null,
        'product', ml ->> 'product', 'type', ml ->> 'type',
        'start', c.membership_start, 'end', c.membership_end,
        'price', v_price, 'discount', v_disc, 'amount', coalesce(c.amount, 0),
        'discount_note', case when v_disc > 0 then '앱 할인가' end,
        'custom', false, 'locker_number', null));
    end if;
    if regexp_replace(c.booker_phone, '\D', '', 'g') <> coalesce(c.m_phone, '') then
      v_checks := array_append(v_checks, '네이버 예약자(' || c.booker_name || ') 번호가 회원 번호와 다름 — 브로제이엔 회원 번호로');
    end if;

    v_rows := v_rows || jsonb_build_object(
      'id', c.id,
      'paid_day', c.paid_on,
      'matched_at', to_char(c.resolved_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
      'member', jsonb_build_object('user_id', c.user_id, 'name', c.m_name, 'phone', c.m_phone,
                                   'birth', c.m_birth, 'gender', c.m_gender),
      'booker', jsonb_build_object('name', c.booker_name, 'phone', c.booker_phone, 'booking_no', c.booking_no),
      'pay', jsonb_build_object('total', coalesce(c.amount, 0), 'method', '네이버페이'),
      'memo', '네이버 예약 결제 ' || to_char(c.paid_on, 'MM/DD')
              || ' · 마이복서153 데스크 확인 ' || to_char(c.resolved_at at time zone 'Asia/Seoul', 'MM/DD')
              || coalesce(' · 예약번호 ' || c.booking_no, ''),
      'lines', v_lines,
      'desk', to_jsonb(v_desk),
      'checks', to_jsonb(v_checks),
      'attempts', c.broj_attempts,
      'last_note', c.broj_note);
  end loop;

  return jsonb_build_object('enabled', true, 'branch', s.branch_name, 'rows', v_rows);
end;
$fn$;
revoke all on function public.naver_broj_pending(text) from public, anon, authenticated;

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
    select 'k:' || (k->>'phone') from jsonb_array_elements(coalesce(w->'rows', '[]')) k
     where coalesce(k->>'gender', '') <> ''
    union all
    select 'n:' || (r->>'id') from jsonb_array_elements(coalesce(n->'rows', '[]')) r
     where coalesce(jsonb_array_length(r->'desk'), 0) = 0
  ) t where x is not null;

  select coalesce(array_agg(x), '{}') into v_new from unnest(v_ids) x where not (x = any (s.watch_seen));

  if cardinality(v_new) = 0 then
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

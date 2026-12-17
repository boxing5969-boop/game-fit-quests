-- 코치 경험치 맞추기 — 12/1~16 실제 숫자로 다시 맞춤 (2026-12-17 · 20261217101835_coach_xp.sql 바로 뒤 · 문서 94)
--
-- 처음 값으로 12/1~16 을 채워 보니(선릉역점 코치님 7명)
--   · 「8일 넘게 쉬다 옴」이 16일에 71번 — 1~2주마다 오는 회원이 많아 거의 매번 걸렸다 → 14일 넘게(41번)
--   · 「1년 계속 다님」 400 이 7번(첫 결제 2025-11-24 ~ 12-03 에 몰림 — 지점 첫 달 회원들) → 계속 다님 50 · 100 · 150
--   · 저녁 큰 시간 코치님은 결과 경험치(재등록 · 정착 · 계속 다님)가 출석의 4배 → 대표님 말씀 「그날 그날 출석률이 가장 중요해」에 맞게
--     출석을 50 → 100(최대 300)으로 올리고, 레벨 칸을 100 × n → 200 × n 으로(레벨 L 까지 100 × L × (L − 1) · 5 = 2,000 · 10 = 9,000 · 20 = 38,000)
-- 바꾸는 것: app_settings 'coach_xp' 값 · _coach_xp_level(칸 크기 인자) · _coach_xp_card(레벨 칸 = level_step). 계산 함수 coach_xp_build 는 그대로(값은 설정에서 읽는다).
-- 다시 채우기(적용 뒤 한 번): delete from coach_xp_events where day >= '2026-12-01'; 그다음 12/1 부터 차례로 coach_xp_build.

update public.app_settings
   set value = value
            || jsonb_build_object('comeback_gap', 14, 'level_step', 200)
            || jsonb_build_object('xp', coalesce(value -> 'xp', '{}'::jsonb)
                                         || jsonb_build_object('attend', 100, 'attend_max', 300, 'stay3', 50, 'stay6', 100, 'stay12', 150))
 where key = 'coach_xp';

drop function if exists public._coach_xp_level(bigint);

-- 레벨 = 쌓인 경험치로(레벨 n → n+1 에 _step × n · 레벨 L 까지 _step / 2 × L × (L − 1)) · 1부터
create or replace function public._coach_xp_level(_total bigint, _step integer)
returns integer
language plpgsql
immutable
as $$
declare
  t bigint := greatest(0, coalesce(_total, 0));
  s integer := greatest(10, coalesce(_step, 200));
  l integer := greatest(1, floor((1 + sqrt(1 + 8 * t::numeric / s)) / 2)::integer);
begin
  while (s::bigint * (l + 1) * l) / 2 <= t loop
    l := l + 1;
  end loop;
  while l > 1 and (s::bigint * l * (l - 1)) / 2 > t loop
    l := l - 1;
  end loop;
  return l;
end
$$;

create or replace function public._coach_xp_card(_branch text, _coach uuid, _today date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_step integer := greatest(10, coalesce((public._coach_xp_conf() ->> 'level_step')::integer, 200));
  v_total bigint;
  v_level integer;
  v_m0 date := date_trunc('month', _today)::date;
  v_out jsonb;
begin
  select coalesce(sum(e.xp), 0) into v_total from public.coach_xp_events e where e.coach_user_id = _coach;
  v_level := public._coach_xp_level(v_total, v_step);

  select jsonb_build_object(
    'coach', _coach,
    'name', coalesce(
      (select nullif(trim(s.name), '') from public.ops_staff s
        where s.user_id = _coach and s.branch_name = _branch order by s.active desc limit 1),
      (select nullif(trim(p.name), '') from public.profiles p where p.user_id = _coach),
      '코치'),
    'total', v_total,
    'level', v_level,
    'level_from', (v_step::bigint * v_level * (v_level - 1)) / 2,
    'level_to', (v_step::bigint * (v_level + 1) * v_level) / 2,
    'month_xp', (select coalesce(sum(e.xp), 0) from public.coach_xp_events e where e.coach_user_id = _coach and e.day >= v_m0),
    'week_xp', (select coalesce(sum(e.xp), 0) from public.coach_xp_events e
                 where e.coach_user_id = _coach and e.day between _today - 7 and _today - 1),
    'yesterday', jsonb_build_object(
      'day', _today - 1,
      'xp', (select coalesce(sum(e.xp), 0) from public.coach_xp_events e where e.coach_user_id = _coach and e.day = _today - 1),
      'worked', exists (select 1 from public.coach_xp_days d where d.coach_user_id = _coach and d.day = _today - 1),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'kind', e.kind, 'xp', e.xp, 'info', e.info, 'member', e.member_user_id,
                 'name', case when e.member_user_id is not null
                              then coalesce(nullif(trim(mp.nickname), ''), nullif(trim(mp.name), ''), '회원') end)
                 order by e.xp desc, e.kind, e.id)
          from public.coach_xp_events e
          left join public.profiles mp on mp.user_id = e.member_user_id
         where e.coach_user_id = _coach and e.day = _today - 1), '[]'::jsonb)),
    'days', (select jsonb_agg(jsonb_build_object('day', _today - 14 + i, 'xp',
                     (select coalesce(sum(e.xp), 0) from public.coach_xp_events e
                       where e.coach_user_id = _coach and e.day = _today - 14 + i)) order by i)
               from generate_series(0, 13) i),
    'kinds', coalesce((
      select jsonb_agg(jsonb_build_object('kind', z.kind, 'xp', z.xp, 'n', z.n) order by z.xp desc, z.kind)
        from (select e.kind, sum(e.xp)::integer as xp, count(*)::integer as n
                from public.coach_xp_events e
               where e.coach_user_id = _coach and e.day >= v_m0
               group by e.kind) z), '[]'::jsonb),
    'grade', jsonb_build_object('key', 'jab', 'name', '잽', 'mult', 1.0)
  ) into v_out;
  return v_out;
end
$$;

revoke all on function public._coach_xp_level(bigint, integer) from public, anon, authenticated;
revoke all on function public._coach_xp_card(text, uuid, date) from public, anon, authenticated;

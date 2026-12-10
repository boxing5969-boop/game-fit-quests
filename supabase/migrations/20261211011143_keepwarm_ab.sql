-- DB 5단계 ⑤ (2026-12-11 01:09 대표님 「그래 그렇게하자」 · 문서 85) — 앱 서버 연결 살려 두기 하루 시험
--
-- 왜: 홈 함수는 이미 쓰던 연결에선 0.4~8ms 인데 새로 열린 연결의 첫 호출은 18~82ms 가 더 든다
--   (12/11 실측). 앱 서버(PostgREST) 연결은 30초 놀면 닫히고(기본값 · 우리가 못 바꿈) 다음 몰림에 다시 열린다.
-- 무엇: 25초마다 아주 가벼운 요청(keepwarm_ping · 0.05초) 10개를 함께 보내 연결 묶음 10개가 놀지 않게 한다.
--   보내는 쪽은 DB 예약 작업(pg_cron 25초) → pg_net → 우리 앱 서버 주소(공개 키 · 일반 회원 요청과 같은 길).
-- 시험: app_settings.keepwarm — mode ab = 한국 시간 짝수 시만 켜고 홀수 시는 꺼서 같은 날 비교.
--   from 12/11 10:00 ~ until 12/12 10:00 · 07~24시만. 끝나면 저절로 멈춘다(예약 작업은 남아 0 을 돌려준다).
-- 끄기: update public.app_settings set value = value || '{"mode":"off"}' where key = 'keepwarm';
-- 다 끝내기: select cron.unschedule('keepwarm-25s');  (함수 두 개는 남아도 무해)
-- 25초 간격은 분 단위 묶음(cron_tick_bundle)에 넣을 수 없어 따로 둔다. 로그 분석 때는 /rest/v1/rpc/keepwarm_ping 을 뺀다.

create or replace function public.keepwarm_ping()
returns integer
language plpgsql
volatile
security invoker
set search_path to 'public', 'pg_temp'
as $function$
begin
  -- 연결 10개가 서로 겹치게 잠깐 붙잡는다 — 너무 빨리 끝나면 같은 연결 하나만 돌려 쓴다
  perform pg_sleep(0.05);
  return 1;
end;
$function$;

revoke all on function public.keepwarm_ping() from public;
grant execute on function public.keepwarm_ping() to anon, authenticated, service_role;

create or replace function public.keepwarm_fire()
returns integer
language plpgsql
volatile
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  s jsonb := (select a.value from public.app_settings a where a.key = 'keepwarm');
  v_mode text := coalesce(s->>'mode', 'off');
  v_now timestamptz := now();
  v_h int := extract(hour from (v_now at time zone 'Asia/Seoul'))::int;
  v_n int := least(greatest(coalesce((s->>'n')::int, 10), 1), 12);
  v_from_h int := coalesce((s->'hours'->>0)::int, 7);
  v_to_h int := coalesce((s->'hours'->>1)::int, 24);
  i int;
begin
  if s is null or v_mode not in ('on', 'ab') then return 0; end if;
  if s ? 'from' and v_now < (s->>'from')::timestamptz then return 0; end if;
  if s ? 'until' and v_now >= (s->>'until')::timestamptz then return 0; end if;
  if v_h < v_from_h or v_h >= v_to_h then return 0; end if;
  if v_mode = 'ab' and v_h % 2 = 1 then return 0; end if;
  if coalesce(s->>'url', '') = '' or coalesce(s->>'key', '') = '' then return 0; end if;
  for i in 1..v_n loop
    perform net.http_post(
      url := (s->>'url') || '/rest/v1/rpc/keepwarm_ping',
      body := '{}'::jsonb,
      headers := jsonb_build_object('apikey', s->>'key', 'Content-Type', 'application/json'),
      timeout_milliseconds := 5000);
  end loop;
  return v_n;
end;
$function$;

revoke all on function public.keepwarm_fire() from public, anon, authenticated;
grant execute on function public.keepwarm_fire() to service_role;

-- 공개(publishable) 키 — 앱 화면 묶음에 이미 들어 있는 값이라 공개 설정 표에 둬도 된다
insert into public.app_settings (key, value)
values ('keepwarm', jsonb_build_object(
  'mode', 'ab',
  'from', '2026-12-11T10:00:00+09:00',
  'until', '2026-12-12T10:00:00+09:00',
  'hours', jsonb_build_array(7, 24),
  'n', 10,
  'url', 'https://whnczhxyjmyywhlfbgsd.supabase.co',
  'key', 'sb_publishable_FeW9OXw5ZzQ4jDGzpo2rvw_GILQCOeX'))
on conflict (key) do nothing;

select cron.schedule('keepwarm-25s', '25 seconds', $cron$select public.keepwarm_fire()$cron$);

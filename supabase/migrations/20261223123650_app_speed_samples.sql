-- 회원 폰의 실제 속도 모으기 (2026-12-23 대표님 「다음 진행」 · 문서 96 3단계)
--   홈이 뜬 뒤 하루 한 번(업데이트 직후 열기는 따로 한 번) 숫자만 남긴다. 이름 · 아이디 · 전화번호는 없다.
--   k = md5(회원 + 날짜 + 업데이트직후) — 하루 중복만 막고, 누구인지는 되찾을 수 없다.
create table if not exists public.app_speed_samples (
  id bigserial primary key,
  day date not null default ((now() at time zone 'Asia/Seoul')::date),
  k text not null unique,
  device text not null check (device in ('phone','tablet','pc')),
  os text check (os in ('ios','android','other')),
  net text,
  after_update boolean not null default false,
  app_ms int check (app_ms between 0 and 120000),
  home_ms int check (home_ms between 0 and 120000),
  db_ms int check (db_ms between 0 and 120000),
  db_n smallint check (db_n between 0 and 500),
  created_at timestamptz not null default now()
);
alter table public.app_speed_samples enable row level security;
revoke all on public.app_speed_samples from anon, authenticated;
create index if not exists app_speed_samples_day on public.app_speed_samples (day);

create or replace function public.log_app_speed(p jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_day date := (now() at time zone 'Asia/Seoul')::date; v_after boolean := coalesce((p->>'after_update')::boolean, false);
  v_dev text := p->>'device'; v_os text := p->>'os';
  clamp int := 120000;
begin
  if v_uid is null then return; end if;
  if v_dev not in ('phone','tablet','pc') then return; end if;
  if v_os is not null and v_os not in ('ios','android','other') then v_os := 'other'; end if;
  insert into public.app_speed_samples (day, k, device, os, net, after_update, app_ms, home_ms, db_ms, db_n)
  values (v_day, md5(v_uid::text || v_day::text || v_after::text), v_dev, v_os, left(p->>'net', 12), v_after,
    least(greatest((p->>'app_ms')::int, 0), clamp), least(greatest((p->>'home_ms')::int, 0), clamp),
    least(greatest((p->>'db_ms')::int, 0), clamp), least(greatest((p->>'db_n')::int, 0), 500))
  on conflict (k) do nothing;
exception when others then return;
end $$;
revoke all on function public.log_app_speed(jsonb) from public, anon;
grant execute on function public.log_app_speed(jsonb) to authenticated;

-- 대표님 · 관리자만: 기기별 중간값과 느린 쪽(75%)
create or replace function public.app_speed_summary(p_days int default 7)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception '권한이 없습니다'; end if;
  return coalesce((select jsonb_agg(r order by r.device, r.after_update) from (
    select device, after_update, count(*) n,
      percentile_cont(0.5) within group (order by home_ms)::int home_p50,
      percentile_cont(0.75) within group (order by home_ms)::int home_p75,
      percentile_cont(0.5) within group (order by app_ms)::int app_p50,
      percentile_cont(0.5) within group (order by db_ms)::int db_p50,
      percentile_cont(0.75) within group (order by db_ms)::int db_p75
    from public.app_speed_samples where day > (now() at time zone 'Asia/Seoul')::date - greatest(p_days, 1)
    group by 1, 2) r), '[]'::jsonb);
end $$;
revoke all on function public.app_speed_summary(int) from public, anon;
grant execute on function public.app_speed_summary(int) to authenticated;

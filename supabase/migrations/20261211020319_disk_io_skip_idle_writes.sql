-- 디스크 쓰기 줄이기 (2026-12-11 대표님 — 수파베이스 디스크 경고)
-- 운영 DB 에 먼저 적용(schema_migrations 20261211020319 disk_io_skip_idle_writes)한 것을 저장소에 그대로 남긴다.
--  ① 브로제이 출입 읽기 실행 기록: 아무것도 안 바뀐 빈 실행은 10분에 한 줄만 남긴다.
--  ② 회원 프로필: 값이 하나도 안 바뀐 UPDATE 는 쓰지 않는다(이름 aaa_ 로 다른 트리거보다 먼저 돈다).

CREATE OR REPLACE FUNCTION public.broj_checkin_runs_skip_idle()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if coalesce(new.ok, false)
     and coalesce(new.inserted, 0) = 0 and coalesce(new.unmatched, 0) = 0
     and coalesce(new.created_accounts, 0) = 0 and new.error is null
     and exists (select 1 from public.broj_checkin_runs r
                  where r.ran_at > now() - interval '10 minutes' and r.ok) then
    return null;
  end if;
  return new;
end $function$;

DROP TRIGGER IF EXISTS broj_checkin_runs_skip_idle ON public.broj_checkin_runs;
CREATE TRIGGER broj_checkin_runs_skip_idle BEFORE INSERT ON public.broj_checkin_runs
  FOR EACH ROW EXECUTE FUNCTION public.broj_checkin_runs_skip_idle();

CREATE OR REPLACE FUNCTION public.skip_noop_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if to_jsonb(new) = to_jsonb(old) then
    return null;
  end if;
  return new;
end $function$;

DROP TRIGGER IF EXISTS aaa_skip_noop_update ON public.profiles;
CREATE TRIGGER aaa_skip_noop_update BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.skip_noop_update();

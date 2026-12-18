-- 브로제이 자동 입력 — 클로드 크롬 대타가 끝내면 「해결」 알림 (2026-12-18 · 문서 82)
-- 대표님 「왜 또 실패한 거지?? 크롬으로 해도 안 된 거야?」: 12/18 11:28 프로그램 실패 알림만 가고, 1분 뒤 클로드 크롬 대타
-- (broj_runs.requested_by '문지기(클로드 대타)')가 11:34 에 입력을 끝낸 것은 알림이 없었다.
-- → broj_run_finish: 클로드 회차가 무언가를 넣었고 그 전 3시간 안에 실패한 회차가 있으면 broj_robot_notify 로 「해결」 한 줄.
--   (클로드만 쓰는 방식에서 실패 없이 끝난 회차는 알리지 않는다 · 같은 글은 broj_robot_notify 가 10분 안에 한 번만)
-- 바뀐 함수: broj_run_finish 하나 — 12/18 DB 정의(20261208110812 그대로) 위에 알림만 더함. 인자 · 권한 그대로.

create or replace function public.broj_run_finish(p_key text, p_run uuid, p_result jsonb, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_n integer;
  v_run public.broj_runs%rowtype;
  v_did integer := 0;
  v_k text;
begin
  if not public._broj_export_key_ok(p_key) then
    raise exception 'FORBIDDEN';
  end if;
  update public.broj_runs
     set finished_at = now(), result = coalesce(p_result, '{}'::jsonb), note = left(p_note, 500)
   where id = p_run and finished_at is null
  returning * into v_run;
  get diagnostics v_n = row_count;

  -- 클로드 크롬 대타가 넣은 것이 있고, 그 전에 실패한 회차가 있었으면 「해결」 알림
  if v_n = 1 and coalesce(v_run.requested_by, '') like '%클로드%' then
    foreach v_k in array array['done', 'naver', 'kwsa', 'holds', 'transfers', 'refunds'] loop
      if coalesce(p_result ->> v_k, '') ~ '^[0-9]+$' then
        v_did := v_did + (p_result ->> v_k)::int;
      end if;
    end loop;
    if v_did > 0 and exists (
      select 1
        from public.broj_runs r
       where r.id <> v_run.id
         and r.started_at <= v_run.started_at
         and r.started_at > v_run.started_at - interval '3 hours'
         and (case when coalesce(r.result ->> 'failed', '') ~ '^[0-9]+$' then (r.result ->> 'failed')::int else 0 end) > 0
    ) then
      perform public.broj_robot_notify(
        p_key,
        '🥊 브로제이 자동 입력',
        '해결 — 클로드 크롬이 이어서 넣었어요: ' || coalesce(nullif(btrim(p_note), ''), v_did || '건')
      );
    end if;
  end if;

  return jsonb_build_object('ok', v_n = 1);
end;
$function$;

revoke all on function public.broj_run_finish(text, uuid, jsonb, text) from public;
grant execute on function public.broj_run_finish(text, uuid, jsonb, text) to anon, authenticated;

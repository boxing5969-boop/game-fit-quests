-- 153 × 복스로우 코치 지원 7 — 차액 이체 사진 (2026-12-16 · 작업판 myboxer:boxraw · 문서 92)
--   23:57 대표님 「20만원 초과된 코치님들은 이체까지 완료한 후에 이체완료된 사진 캡쳐후 나에게 보낼수있게 하자」
--
-- boxraw_requests.pay_proof   {path, at, amount, confirmed_at} — 코치(관장님)가 올린 이체 완료 사진. 사진 파일은 비공개 저장소 boxraw-pay.
--                             올리기 · 사진 주소는 Edge boxraw-shop 만(service role) — 저장소 정책(storage.objects)은 만들지 않는다.
-- _boxraw_req_json            'paid' = {at, amount, confirmed} (사진 경로는 내보내지 않는다) — 코치 · 현황판 모두.
-- boxraw_pay_proof_put        Edge 가 사진을 올린 뒤 부른다(service_role 만) — 기록 · 대표님(super_admin) 알림 「💸 복스로우 이체 사진」(→ /office).
-- boxraw_pay_proof_path       현황판 「사진 보기」 — 대표님 · 관리자만(사진에 이체 내역이 있어 지점장은 사진 없이 상태만 본다). Edge 가 사용자 토큰으로 부른다.
-- boxraw_admin_pay_confirm    현황판 「확인했어요」 · 취소 — 대표님 · 관리자만(돈이 대표님 계좌로 들어와서).
-- _boxraw_req_json 은 DB 지금 정의(md5 fe373d67 = 20261216233937 저장소)에 'paid' 한 칸만 더했다.

alter table public.boxraw_requests add column if not exists pay_proof jsonb;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('boxraw-pay', 'boxraw-pay', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public._boxraw_req_json(q public.boxraw_requests, r public.boxraw_rounds, p_staff boolean)
returns jsonb
language plpgsql
stable
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_basis  integer := case when r.price_basis = 'base' then q.base_total else q.total end;
  v_budget integer := coalesce(q.budget, r.per_coach * greatest(q.coaches, 0));
  o        jsonb;
begin
  o := jsonb_build_object(
    'id', q.id, 'branch', q.branch, 'name', q.coach_name, 'items', q.items,
    'total', q.total, 'base_total', q.base_total, 'basis_total', v_basis,
    'coaches', q.coaches, 'budget', v_budget, 'fixed_budget', q.budget,
    'over', case when q.budget is null and q.coaches = 0 then null else greatest(v_basis - v_budget, 0) end,
    'paid', case when q.pay_proof ? 'path' then jsonb_build_object(
              'at', q.pay_proof->'at', 'amount', q.pay_proof->'amount', 'confirmed', q.pay_proof ? 'confirmed_at') end,
    'status', q.status, 'updated_at', q.updated_at);
  if p_staff then
    o := o || jsonb_build_object('memo', q.staff_memo, 'source', q.source, 'created_at', q.created_at, 'has_pin', q.pin is not null);
  end if;
  return o;
end $function$;

create or replace function public.boxraw_pay_proof_put(p_id uuid, p_path text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  q      public.boxraw_requests;
  r      public.boxraw_rounds;
  v_old  text;
  v_over integer;
  a      record;
begin
  if p_id is null or coalesce(p_path, '') !~ '^[a-z0-9-]{3,40}/[0-9a-f-]{36}/[0-9]{10,16}\.(jpg|png|webp)$'
     or split_part(p_path, '/', 2) <> p_id::text then
    return jsonb_build_object('ok', false, 'code', 'BAD_PATH');
  end if;
  select * into q from public.boxraw_requests x where x.id = p_id for update;
  if q.id is null or q.status = 'canceled' or split_part(p_path, '/', 1) <> q.round then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  r := public._boxraw_round(q.round);
  v_old := q.pay_proof->>'path';
  v_over := coalesce((public._boxraw_req_json(q, r, false)->>'over')::integer, 0);
  update public.boxraw_requests
     set pay_proof = jsonb_build_object('path', p_path, 'at', now(), 'amount', v_over),
         updated_at = now()
   where id = p_id
  returning * into q;
  for a in select distinct ur.user_id from public.user_roles ur where ur.role = 'super_admin' loop
    insert into public.notifications (user_id, title, body, link)
    values (a.user_id, '💸 복스로우 이체 사진',
            regexp_replace(q.branch, '^153복싱짐\s*', '') || ' · ' || q.coach_name ||
              case when v_over > 0 then ' · 차액 ' || to_char(v_over, 'FM999,999,999') || '원' else '' end ||
              case when v_old is not null then ' (다시 올림)' else '' end ||
              ' · 운영본부 「복스로우 코치 지원 → 현황판」에서 사진을 보고 「확인했어요」를 눌러 주세요',
            '/office');
  end loop;
  return jsonb_build_object('ok', true, 'old_path', v_old, 'request', public._boxraw_req_json(q, r, false));
end $function$;

create or replace function public.boxraw_pay_proof_path(p_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope text := public._boxraw_staff_scope();
  q       public.boxraw_requests;
begin
  if v_scope <> '*' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  select * into q from public.boxraw_requests x where x.id = p_id;
  if q.id is null or q.pay_proof->>'path' is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  return jsonb_build_object('ok', true, 'path', q.pay_proof->>'path');
end $function$;

create or replace function public.boxraw_admin_pay_confirm(p_id uuid, p_ok boolean default true)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_scope text := public._boxraw_staff_scope();
  q       public.boxraw_requests;
  r       public.boxraw_rounds;
begin
  if v_scope <> '*' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  select * into q from public.boxraw_requests x where x.id = p_id for update;
  if q.id is null or q.pay_proof->>'path' is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  update public.boxraw_requests
     set pay_proof = case when coalesce(p_ok, true) then q.pay_proof || jsonb_build_object('confirmed_at', now())
                          else q.pay_proof - 'confirmed_at' end,
         updated_at = now()
   where id = p_id
  returning * into q;
  r := public._boxraw_round(q.round);
  return jsonb_build_object('ok', true, 'request', public._boxraw_req_json(q, r, true));
end $function$;

revoke all on function public.boxraw_pay_proof_put(uuid, text) from public, anon, authenticated;
grant execute on function public.boxraw_pay_proof_put(uuid, text) to service_role;
revoke all on function public.boxraw_pay_proof_path(uuid) from public, anon;
grant execute on function public.boxraw_pay_proof_path(uuid) to authenticated;
revoke all on function public.boxraw_admin_pay_confirm(uuid, boolean) from public, anon;
grant execute on function public.boxraw_admin_pay_confirm(uuid, boolean) to authenticated;

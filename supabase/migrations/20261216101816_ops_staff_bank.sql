-- 153운영본부 근무자 카드 — 코치님 계좌번호 (2026-12-16 대표님 「운영본부에 각 코치님들 계좌번호도 저장해놓자 내가 편히 볼 수 있게 나만 보면 돼」)
-- 보는 사람 = 대표님(본사 _strategy_hq)만. 회계매니저 · 지점장 · 본인도 못 본다.
-- 표는 권한 규칙 없이 잠그고(RLS on · 정책 없음 · 권한 회수) 아래 두 함수로만 읽고 쓴다.

create table if not exists public.ops_staff_bank (
  staff_id   uuid primary key references public.ops_staff(id) on delete cascade,
  bank       text not null,
  account_no text not null,
  holder     text,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table public.ops_staff_bank enable row level security;
revoke all on public.ops_staff_bank from anon, authenticated;

-- 한 사람 계좌 — 대표님이 아니면 {allowed:false} (화면이 칸을 숨긴다)
create or replace function public.ops_staff_bank_get(p_staff uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.ops_staff_bank;
begin
  if not public._strategy_hq(auth.uid()) then
    return jsonb_build_object('allowed', false);
  end if;
  select * into r from public.ops_staff_bank where staff_id = p_staff;
  return jsonb_build_object(
    'allowed', true,
    'bank', r.bank, 'account_no', r.account_no, 'holder', r.holder, 'updated_at', r.updated_at
  );
end $$;

-- 넣기 · 고치기 · 지우기(계좌번호를 비우면 지움) — 대표님만
create or replace function public.ops_staff_bank_set(p_staff uuid, p_bank text, p_account text, p_holder text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_bank text := nullif(btrim(coalesce(p_bank, '')), '');
  v_acc  text := nullif(regexp_replace(coalesce(p_account, ''), '[^0-9-]', '', 'g'), '');
  v_hold text := nullif(btrim(coalesce(p_holder, '')), '');
begin
  if not public._strategy_hq(auth.uid()) then
    raise exception '대표님만 계좌를 넣을 수 있어요';
  end if;
  if not exists (select 1 from public.ops_staff where id = p_staff) then
    raise exception '근무자를 찾지 못했어요';
  end if;
  if v_acc is null then
    delete from public.ops_staff_bank where staff_id = p_staff;
    return jsonb_build_object('ok', true, 'deleted', true);
  end if;
  if v_bank is null then raise exception '은행을 넣어 주세요'; end if;
  if length(regexp_replace(v_acc, '\D', '', 'g')) not between 8 and 20 then
    raise exception '계좌번호 자릿수를 확인해 주세요';
  end if;
  insert into public.ops_staff_bank (staff_id, bank, account_no, holder, updated_at, updated_by)
  values (p_staff, left(v_bank, 30), v_acc, left(v_hold, 40), now(), auth.uid())
  on conflict (staff_id) do update
    set bank = excluded.bank, account_no = excluded.account_no, holder = excluded.holder,
        updated_at = now(), updated_by = auth.uid();
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.ops_staff_bank_get(uuid) from public, anon;
revoke all on function public.ops_staff_bank_set(uuid, text, text, text) from public, anon;
grant execute on function public.ops_staff_bank_get(uuid) to authenticated;
grant execute on function public.ops_staff_bank_set(uuid, text, text, text) to authenticated;

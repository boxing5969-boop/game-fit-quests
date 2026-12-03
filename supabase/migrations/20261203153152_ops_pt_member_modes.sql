-- 153운영본부 · PT 수당 — 2:1 PT 회원 (2026-12-03 대표님 「2:1 2인 피티 수업당 한번 주는거야」 · 작업판 myboxer:ops-pt-pay)
--
--   둘이 함께 받는 PT 인데 수업권은 각자 1:1(「퍼스널 트레이닝 20회권」)이라, 그대로 두면 수업 한 번에 수당이 두 번 나간다
--   (11월 선릉역점 이재우 코치 — 한세희 · 조이준 2:1 5회가 10회로 셈해져 15만 원이 더 잡힘).
--   회원마다 「그날부터 몇 명이 함께 받는 수업인가」를 쌓아 두면 화면이 그날부터 그 회원의 수업권을 「2:1 …」로 읽는다
--   → 셈은 단체 PT 와 같은 길(src/lib/opsPt.ts applyPtModes · sessionRateFor · src/lib/opsPtPay.ts teamClasses):
--     기록 기준 달(12월~) = 같은 코치 · 같은 날 2:1 줄을 수업 하나로 묶어 1:1 수당 한 번 / 차감 기준 달 = 회원 차감 1회 = 1:1 수당 ÷ 2.
--   team_size 1 = 그날부터 다시 1:1. 줄은 지우지 않고 날짜마다 쌓는다(지난달 셈이 바뀌지 않게).
--
--   새 표 1 · 새 함수 2개만. 기존 표 · 함수 · 트리거 · 예약은 그대로다. 줄을 지우는 문장이 없다. 표는 anon · authenticated 모두 막고 함수로만.
--   보이는 범위: 읽기 = 관리자(대표님 · 그 지점 ops_managers) · 그 지점 PT 위탁 코치(본인 수당 셈에 필요) / 쓰기 = 관리자만. 금액은 없다.

-- ───────────────────────── 표 ─────────────────────────
create table if not exists public.ops_pt_member_modes (
  branch_name text not null references public.ops_branches(branch_name),
  member_user_id uuid not null,
  from_date date not null,                                                      -- 이날부터
  team_size smallint not null check (team_size between 1 and 5),                -- 함께 받는 인원(2 = 2:1) · 1 = 다시 1:1
  note text check (note is null or length(note) <= 100),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (branch_name, member_user_id, from_date)
);
alter table public.ops_pt_member_modes enable row level security;
revoke all on public.ops_pt_member_modes from anon, authenticated;

-- ───────────────────────── 읽기 ─────────────────────────
-- 그 지점의 모든 줄(날짜 순) — 화면이 그날 기준으로 고른다(opsPt ptModeSizeAt)
create or replace function public.ops_pt_member_modes(p_branch text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  if not public._ops_can_manage(v_uid, p_branch) and public._ops_pt_my_staff(v_uid, p_branch) is null then
    raise exception 'PT 자료를 볼 수 없어요';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', m.member_user_id, 'team_size', m.team_size, 'from_date', m.from_date, 'note', m.note)
                     order by m.member_user_id, m.from_date)
      from public.ops_pt_member_modes m
     where m.branch_name = p_branch
  ), '[]'::jsonb);
end $$;

-- ───────────────────────── 쓰기 ─────────────────────────
-- 그날부터 몇 명이 함께(1 = 다시 1:1) — 같은 날 줄이 있으면 고쳐 쓴다. 관리자만 · 그 지점 회원만 · 내일 뒤 날짜 막힘
create or replace function public.ops_pt_member_mode_set(p_branch text, p_member uuid, p_team_size integer, p_from date default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_from date := coalesce(p_from, (now() at time zone 'Asia/Seoul')::date);
  v_size integer := coalesce(p_team_size, 1);
begin
  if v_uid is null then raise exception '로그인이 필요해요'; end if;
  if not public._ops_can_manage(v_uid, p_branch) then raise exception '관리 권한이 없어요'; end if;
  if v_size < 1 or v_size > 5 then raise exception '함께 받는 인원은 1~5명이에요'; end if;
  if v_from > v_today + 1 then raise exception '시작일은 오늘까지만 고를 수 있어요'; end if;
  if v_from < v_today - 120 then raise exception '넉 달보다 앞 날짜는 고를 수 없어요'; end if;
  if p_member is null or not exists (select 1 from public.profiles p where p.user_id = p_member and p.branch_name = p_branch) then
    raise exception '그 지점 회원이 아니에요';
  end if;
  insert into public.ops_pt_member_modes (branch_name, member_user_id, from_date, team_size, note, updated_by, updated_at)
  values (p_branch, p_member, v_from, v_size, nullif(left(btrim(coalesce(p_note, '')), 100), ''), v_uid, now())
  on conflict (branch_name, member_user_id, from_date) do update
    set team_size = excluded.team_size, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
end $$;

revoke all on function public.ops_pt_member_modes(text) from public, anon;
revoke all on function public.ops_pt_member_mode_set(text, uuid, integer, date, text) from public, anon;
grant execute on function public.ops_pt_member_modes(text) to authenticated;
grant execute on function public.ops_pt_member_mode_set(text, uuid, integer, date, text) to authenticated;

-- 2026-12-30 「아이디 = 비밀번호 = 전화번호」 남은 계정 마저 막기 (대표님 12/30 17:57 「추천대로 하자」)
--
-- 배경: 11/24(20261124103957)에 새 계정은 트리거가, 넘겨받지 않은 계정 3,423개는 한 번에 무작위 비밀번호로 바꿨다.
--   12/30 온라인 복싱짐 검수에서 다시 재니 3,497개는 모두 막혀 있었고(번호 비밀번호 0개), 27개가 남아 있었다.
--   모두 8/3 일괄등록 때 만든 계정 · 한 번도 로그인하지 않음(칠금 22 · 잠실 3 · 역삼 2):
--     26개 = 「아직 넘겨받지 않음」 표시(must_change_credentials)가 빠져 있어 11/24 때 대상에서 빠졌다.
--            표시가 없으면 「기록 찾기」도 「이미 가입한 번호」로 막혀서, 회원이 앱을 시작할 길이 없었다.
--      1개 = 번호 앞자리가 0이 아니라 번호 모양 검사에 안 걸렸다.
-- 이제:
--   1) 트리거가 번호 앞자리와 상관없이 숫자 10~11자리 아이디를 본다(동기화 함수는 10자리부터 계정을 만든다).
--   2) 남은 27개: 비밀번호 무작위 + 「아직 넘겨받지 않음」 표시 → 다른 회원처럼 「기록 찾기」로 이어받는다.

create or replace function public._phone_id_password_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_local text;
begin
  if new.email is null or new.encrypted_password is null or new.encrypted_password = '' then
    return new;
  end if;
  v_local := split_part(new.email, '@', 1);
  if split_part(new.email, '@', 2) = '153rankup.app'
     and v_local ~ '^[0-9]{10,11}$'
     and extensions.crypt(v_local, new.encrypted_password) = new.encrypted_password then
    new.encrypted_password := extensions.crypt(encode(extensions.gen_random_bytes(24), 'hex'), extensions.gen_salt('bf'));
  end if;
  return new;
end;
$$;

revoke all on function public._phone_id_password_guard() from public, anon, authenticated;

-- $2a$10$ = 처음 만든 그대로인 비밀번호. 11/24에 바꾼 것($2a$06$)은 다시 계산하지 않는다.
with target as materialized (
  select u.id
    from auth.users u
    join public.profiles p on p.user_id = u.id
   where u.last_sign_in_at is null
     and split_part(u.email, '@', 2) = '153rankup.app'
     and split_part(u.email, '@', 1) ~ '^[0-9]{10,11}$'
     and case when left(u.encrypted_password, 7) = '$2a$10$'
              then extensions.crypt(split_part(u.email, '@', 1), u.encrypted_password) = u.encrypted_password
              else false end
), new_password as (
  update auth.users u
     set encrypted_password = extensions.crypt(encode(extensions.gen_random_bytes(24), 'hex'), extensions.gen_salt('bf'))
    from target t
   where t.id = u.id
  returning u.id
)
update public.profiles p
   set must_change_credentials = true
  from target t
 where t.id = p.user_id
   and p.must_change_credentials is not true;

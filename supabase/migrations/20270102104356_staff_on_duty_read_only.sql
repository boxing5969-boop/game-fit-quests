-- TV 출근 현황은 읽기 전용이다. 기존 조회 범위와 서버 역할은 바꾸지 않는다.
revoke insert, update, delete, truncate, references, trigger
  on table public.public_staff_on_duty from anon, authenticated;

do $$
declare
  viewer text;
begin
  foreach viewer in array array['anon', 'authenticated'] loop
    if not has_table_privilege(viewer, 'public.public_staff_on_duty', 'SELECT')
       or has_table_privilege(viewer, 'public.public_staff_on_duty', 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') then
      raise exception 'unexpected public_staff_on_duty grants for %', viewer;
    end if;
  end loop;
end;
$$;

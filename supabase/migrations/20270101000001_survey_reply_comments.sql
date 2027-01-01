-- 앱에서 보낸 의견의 답변에만 연결한다. 회원 식별 정보는 기존 영수증에만 둔다.
create table public.survey_reply_comments (
  id uuid primary key default gen_random_uuid(),
  response_id uuid not null references public.survey_replies(response_id) on delete cascade
    references public.survey_receipts(response_id) on delete cascade,
  staff boolean not null,
  body text not null check (char_length(body) between 1 and 1000 and body ~ '[^[:space:]]'),
  created_at timestamptz not null default clock_timestamp()
);
create index survey_reply_comments_thread on public.survey_reply_comments(response_id, created_at);
alter table public.survey_reply_comments enable row level security;
revoke all on public.survey_reply_comments from public, anon, authenticated;

create function public.get_survey_comments(p_ids uuid[], p_staff boolean)
returns table(response_id uuid, comments jsonb)
language sql stable security definer set search_path = ''
as $$
  select c.response_id, jsonb_agg(jsonb_build_object(
    'id', c.id, 'staff', c.staff, 'body', c.body, 'created_at', c.created_at
  ) order by c.created_at, c.id)
  from public.survey_reply_comments c
  join public.survey_receipts r using (response_id)
  where c.response_id = any(p_ids) and auth.uid() is not null
    and case when p_staff then
      public.has_role(auth.uid(), 'super_admin') or public.has_role(auth.uid(), 'admin')
    else r.user_id = auth.uid() end
  group by c.response_id;
$$;

create function public.add_survey_comment(p_response_id uuid, p_staff boolean, p_body text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  recipient uuid;
  message text := trim(p_body);
begin
  if actor is null or p_staff is null then raise exception '로그인이 필요해요'; end if;
  if message is null or message !~ '[^[:space:]]' or char_length(message) > 1000 then
    raise exception '댓글은 1~1000자로 입력해 주세요';
  end if;
  select r.user_id into recipient
    from public.survey_receipts r join public.survey_replies s using (response_id)
    where r.response_id = p_response_id and case when p_staff then
      public.has_role(actor, 'super_admin') or public.has_role(actor, 'admin')
    else r.user_id = actor end
    for key share of r, s;
  if recipient is null then raise exception '댓글을 남길 수 없는 답변이에요'; end if;

  insert into public.survey_reply_comments(response_id, staff, body)
    values (p_response_id, p_staff, message);
  if p_staff then
    insert into public.notifications(user_id, title, body, link)
      values (recipient, '💬 운영진이 댓글을 남겼어요', '내가 보낸 의견에서 확인해 주세요', '/survey?mine=1');
  end if;
end;
$$;
revoke all on function public.get_survey_comments(uuid[], boolean) from public, anon;
revoke all on function public.add_survey_comment(uuid, boolean, text) from public, anon;
grant execute on function public.get_survey_comments(uuid[], boolean) to authenticated;
grant execute on function public.add_survey_comment(uuid, boolean, text) to authenticated;

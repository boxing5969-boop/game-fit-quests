-- 오류 신고에 사진 붙이기 (2026-12-05 대표님 「사진으로 업로드해서 제보할수있게하자」 · 작업판 myboxer:feedback)
--   봄 회원님 신고 「이미지로 제보하고 싶은데 이미지 첨부가 안 됩니다」.
--   · app_feedback.image_paths — 신고 사진 경로(보관함 feedback-shots 안 '<신고한 회원 id>/<파일>.jpg') 최대 3장
--   · 비공개 보관함 feedback-shots (5MB · jpg/png/webp) — 올리기 = 내 폴더만 · 보기 = 내 폴더 + 전체관리자 · 관리자(_is_hq_user 와 같은 역할)
--   · 새 검사 트리거 app_feedback_images_guard — 본인 폴더 경로만 · 3장까지 · 같은 경로 겹침 없음 · 빈 배열은 null
--   기존 함수 · 정책 · 트리거(app_feedback_guard · notify · 받은 신고 함수들)는 그대로. 화면은 app_feedback 을 바로 읽는다(기존 SELECT 정책: 본인 · 운영진).
--   화면: src/pages/FeedbackPage.tsx(붙이기) · src/components/feedback/FeedbackShots.tsx(보기) · src/lib/feedbackShots.ts

alter table public.app_feedback add column if not exists image_paths text[];
grant insert (image_paths) on public.app_feedback to authenticated;

create or replace function public.app_feedback_images_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $fn$
declare
  v_p text;
  v_prefix text;
begin
  if new.image_paths is null or cardinality(new.image_paths) = 0 then
    new.image_paths := null;
    return new;
  end if;
  if cardinality(new.image_paths) > 3 then
    raise exception '사진은 3장까지 붙일 수 있어요';
  end if;
  v_prefix := new.user_id::text || '/';
  foreach v_p in array new.image_paths loop
    if v_p is null
       or left(v_p, length(v_prefix)) <> v_prefix
       or v_p !~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp)$' then
      raise exception '사진 경로가 올바르지 않아요';
    end if;
  end loop;
  if (select count(distinct x) from unnest(new.image_paths) as x) <> cardinality(new.image_paths) then
    raise exception '같은 사진이 두 번 들어갔어요';
  end if;
  return new;
end
$fn$;
revoke all on function public.app_feedback_images_guard() from public, anon, authenticated;

do $do$
begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.app_feedback'::regclass and tgname = 'app_feedback_images_guard') then
    create trigger app_feedback_images_guard before insert on public.app_feedback
      for each row execute function public.app_feedback_images_guard();
  end if;
end
$do$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-shots', 'feedback-shots', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

do $do$
begin
  create policy "feedback shots own insert" on storage.objects for insert to authenticated
    with check (bucket_id = 'feedback-shots' and (storage.foldername(name))[1] = (auth.uid())::text);
exception when duplicate_object then null;
end
$do$;

do $do$
begin
  create policy "feedback shots read" on storage.objects for select to authenticated
    using (bucket_id = 'feedback-shots'
           and ((storage.foldername(name))[1] = (auth.uid())::text
                or public.has_role(auth.uid(), 'super_admin')
                or public.has_role(auth.uid(), 'admin')));
exception when duplicate_object then null;
end
$do$;

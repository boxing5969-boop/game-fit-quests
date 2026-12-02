-- 스파링 영상 유튜브 보관 — 회원이 직접 켜고 끄기 (2026-12-02 대표님 「이거진행하자」 · 20261202170512_sparvid_youtube.sql 다음)
--   docs/features/64-스파링-영상.md 「유튜브 자동 보관」
--   · 동의서(SparringConsentModal sv3)를 새로 쓰는 회원은 그 자리에서 고른다(sparring_consents.video_youtube_ok).
--   · 이미 동의서를 쓴 회원은 「훈련 영상 › 내 영상」 맨 위 줄에서 켜고 끈다 — 동의서를 다시 쓰지 않게
--     가장 최근 동의서 줄의 video_youtube_ok 만 바꾸고(코치 동의서 목록에 같은 사람이 두 번 뜨지 않게),
--     언제 · 무엇을 · 어떤 글(sv3)로 골랐는지는 sparvid_yt_consent_log 에 남긴다.
--   · 끄기는 언제든 바로(18세 · 촬영 동의 조건 없음) — 끄면 다음 크론에서 유튜브에 있는 내 영상을 지운다.
--   · 새 표 · 새 함수만.

create table if not exists public.sparvid_yt_consent_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  consent_id uuid,
  ok boolean not null,
  via text not null default 'toggle',
  terms text,
  created_at timestamptz not null default now()
);
create index if not exists sparvid_yt_consent_log_user_idx on public.sparvid_yt_consent_log (user_id, created_at desc);
alter table public.sparvid_yt_consent_log enable row level security;
revoke all on table public.sparvid_yt_consent_log from anon, authenticated;   -- 앱 API 목록에도 안 보이게(함수는 security definer)

-- 내 유튜브 보관 상태 — live: 채널이 연결돼 돌아가는 중 · can: 켤 수 있음(촬영 동의 · 18세 이상) · on: 켜짐
create or replace function public.sparvid_yt_my_consent()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_live boolean := exists (select 1 from public.sparvid_yt_link l where l.id = 1 and l.status = 'ok');
  v_has boolean;
  v_on boolean;
  v_minor boolean;
begin
  if v_me is null then
    return jsonb_build_object('live', v_live, 'can', false, 'on', false, 'videos', 0);
  end if;
  select true, coalesce(s.video_youtube_ok, false), coalesce(s.is_minor, false)
    into v_has, v_on, v_minor
    from public.sparring_consents s
   where s.user_id = v_me
   order by s.created_at desc
   limit 1;
  return jsonb_build_object(
    'live', v_live,
    'can', coalesce(v_has, false) and public._sparvid_film_check(v_me) is null
           and not coalesce(v_minor, false) and coalesce(public._sparvid_age(v_me), 99) >= 18,
    'on', coalesce(v_on, false),
    'videos', (select count(*)
                 from public.member_video_people p
                 join public.member_videos v on v.id = p.video_id
                 join public.sparvid_yt_jobs j on j.video_id = v.id and j.state = 'done'
                where p.user_id = v_me and v.provider = 'youtube' and v.status <> 'deleted')
  );
end $$;

-- 켜기 · 끄기
create or replace function public.sparvid_yt_consent_set(_ok boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_ok boolean := coalesce(_ok, false);
  s public.sparring_consents;
begin
  if v_me is null then raise exception '로그인이 필요해요'; end if;
  select * into s from public.sparring_consents
   where user_id = v_me
   order by created_at desc
   limit 1
   for update;
  if not found then raise exception '스파링 동의서를 먼저 써 주세요'; end if;
  if v_ok then
    if public._sparvid_film_check(v_me) is not null then
      raise exception '영상 촬영에 동의한 회원만 켤 수 있어요';
    end if;
    if coalesce(s.is_minor, false) or coalesce(public._sparvid_age(v_me), 99) < 18 then
      raise exception '만 18세 이상 회원만 켤 수 있어요';
    end if;
  end if;
  if coalesce(s.video_youtube_ok, false) = v_ok then
    return jsonb_build_object('ok', true, 'on', v_ok, 'changed', false);
  end if;
  update public.sparring_consents
     set video_youtube_ok = v_ok,
         video_terms = case when v_ok then 'sv3' else video_terms end,
         video_agreed_at = case when v_ok then now() else video_agreed_at end
   where id = s.id;
  insert into public.sparvid_yt_consent_log (user_id, consent_id, ok, via, terms)
  values (v_me, s.id, v_ok, 'toggle', 'sv3');
  return jsonb_build_object('ok', true, 'on', v_ok, 'changed', true);
end $$;

revoke all on function public.sparvid_yt_my_consent() from public, anon;
revoke all on function public.sparvid_yt_consent_set(boolean) from public, anon;
grant execute on function public.sparvid_yt_my_consent() to authenticated, service_role;
grant execute on function public.sparvid_yt_consent_set(boolean) to authenticated, service_role;

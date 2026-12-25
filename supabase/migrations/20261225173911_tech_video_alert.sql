-- 새 기술 영상 알림 (2026-12-25 대표님 「새로운 기술 올라오면 바로 알려드린다고」 · 「앱통한 알림푸시 기능만들자」 · 문서 104 · 작업판 myboxer:push)
--   영상 목록 정본은 앱 코드(src/data/realTech.ts) → 배포할 때 /real-tech.json 으로도 나간다(vite.config.ts).
--   크론이 낮(10:00~20:50, 10분마다)에 그 파일을 읽어, 처음 보는 영상이 있으면 켠 지점 회원에게 알림 한 줄 — 진짜로 앱에 올라간 영상만 알린다.
--   · 하루 한 번만(여러 편이면 묶어서) · 밤에 올린 영상은 다음 날 10시 · 처음 읽은 목록은 기준으로만 삼고 알리지 않는다.
--   · notifications 에 넣으면 알림함 + 휴대폰 알림(켠 회원)이 지금 길 그대로 나간다(push-send). 회원 고르기 = 전체 메시지와 같은 _broadcast_targets.
--   · tech_alert_state.enabled 가 false 면 아무것도 하지 않는다(대표님 OK 뒤에만 켠다). 기존 함수 · 표는 그대로.

create table if not exists public.tech_alert_state (
  id              smallint primary key default 1 check (id = 1),
  enabled         boolean not null default false,
  branches        text[] not null default '{153복싱짐 선릉역점}',
  feed_url        text not null default 'https://myboxer153.com/real-tech.json' check (feed_url ~ '^https://'),
  request_id      bigint,
  checked_at      timestamptz,
  last_sent_on    date,
  last_recipients integer,
  last_error      text,
  updated_at      timestamptz not null default now()
);
insert into public.tech_alert_state (id) values (1) on conflict (id) do nothing;

create table if not exists public.tech_alert_videos (
  id           text primary key check (char_length(id) between 1 and 80),
  title        text not null check (char_length(title) between 1 and 120),
  seen_at      timestamptz not null default now(),
  announced_at timestamptz,
  baseline     boolean not null default false
);

alter table public.tech_alert_state enable row level security;
alter table public.tech_alert_videos enable row level security;
revoke all on public.tech_alert_state, public.tech_alert_videos from anon, authenticated;

-- 알림 글 — 한 편이면 영상 제목, 여러 편이면 맨 위 제목 + 몇 편 더
create or replace function public._tech_alert_text(p_titles text[])
returns table(title text, body text)
language sql immutable
set search_path to 'public'
as $function$
  select case when cardinality(p_titles) > 1
              then format('새 기술 영상 %s편이 올라왔어요', cardinality(p_titles))
              else '새 기술 영상이 올라왔어요' end,
         case when cardinality(p_titles) > 1
              then format('%s 외 %s편', left(p_titles[1], 80), cardinality(p_titles) - 1)
              else left(p_titles[1], 100) end
   where cardinality(p_titles) > 0;
$function$;

-- 읽은 목록(JSON)으로 새 영상을 적고, 보낼 때면 보낸다. 돌려주는 값 = 받은 사람 수
create or replace function public._tech_alert_apply(p_feed jsonb, p_at timestamptz default now())
returns integer
language plpgsql security definer
set search_path to 'public'
as $function$
declare
  st public.tech_alert_state;
  v_local timestamp := p_at at time zone 'Asia/Seoul';
  v_first boolean;
  v_ids text[];
  v_titles text[];
  v_n integer := 0;
begin
  select * into st from public.tech_alert_state where id = 1 for update;
  if not found or not st.enabled then return 0; end if;
  if p_feed is null or jsonb_typeof(p_feed) <> 'array' or jsonb_array_length(p_feed) = 0 then return 0; end if;

  v_first := not exists (select 1 from public.tech_alert_videos);
  insert into public.tech_alert_videos (id, title, seen_at, announced_at, baseline)
  select left(e->>'id', 80), left(btrim(e->>'title'), 120), p_at, case when v_first then p_at end, v_first
    from jsonb_array_elements(p_feed) e
   where nullif(btrim(e->>'id'), '') is not null and nullif(btrim(e->>'title'), '') is not null
  on conflict (id) do nothing;
  if v_first then return 0; end if;

  if v_local::time < time '10:00' or v_local::time >= time '21:00' or st.last_sent_on = v_local::date then return 0; end if;

  -- 지금 목록에 남아 있는 것만, 목록 순서(최근 것이 맨 앞)대로
  select array_agg(t.id order by t.ord), array_agg(t.title order by t.ord) into v_ids, v_titles
    from (select v.id, v.title, min(f.ord) ord
            from jsonb_array_elements(p_feed) with ordinality f(e, ord)
            join public.tech_alert_videos v on v.id = f.e->>'id'
           where v.announced_at is null
           group by v.id, v.title) t;
  if v_ids is null then return 0; end if;

  insert into public.notifications (user_id, title, body, link)
  select u.user_id, x.title, x.body, '/missions?learn=1&shelf=real'
    from (select distinct t.user_id from unnest(st.branches) b cross join lateral public._broadcast_targets(b) t) u
    cross join public._tech_alert_text(v_titles) x;
  get diagnostics v_n = row_count;

  update public.tech_alert_videos set announced_at = p_at where id = any (v_ids);
  update public.tech_alert_state set last_sent_on = v_local::date, last_recipients = v_n, updated_at = now() where id = 1;
  return v_n;
end
$function$;

-- 10분마다: 지난번에 부탁한 파일을 읽어 처리하고, 다음 파일을 부탁한다(pg_net 은 답이 나중에 온다)
create or replace function public.tech_alert_tick()
returns integer
language plpgsql security definer
set search_path to 'public'
as $function$
declare
  st public.tech_alert_state;
  r record;
  v_n integer := 0;
begin
  select * into st from public.tech_alert_state where id = 1;
  if not found or not st.enabled then return 0; end if;
  if st.request_id is not null then
    select status_code, content, error_msg into r from net._http_response where id = st.request_id;
    if found then
      begin
        if r.status_code = 200 then
          v_n := public._tech_alert_apply(r.content::jsonb);
          update public.tech_alert_state set last_error = null where id = 1;
        else
          update public.tech_alert_state set last_error = left(coalesce(r.error_msg, 'HTTP ' || r.status_code), 200) where id = 1;
        end if;
      exception when others then
        update public.tech_alert_state set last_error = left(sqlerrm, 200) where id = 1;
      end;
    end if;
  end if;
  update public.tech_alert_state
     set request_id = net.http_get(url := st.feed_url, timeout_milliseconds := 10000), checked_at = now()
   where id = 1;
  return v_n;
end
$function$;

revoke all on function public._tech_alert_text(text[]) from public, anon, authenticated;
revoke all on function public._tech_alert_apply(jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.tech_alert_tick() from public, anon, authenticated;

-- 10:00~20:50 (KST) 10분마다 — 꺼져 있으면 바로 끝난다
select cron.schedule('tech-video-alert', '*/10 1-11 * * *', $$select public.tech_alert_tick()$$);

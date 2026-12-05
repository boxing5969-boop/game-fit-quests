-- 153 확언 2차 — 예씨 빠진 기능 전부 (2026-12-06 대표님 「예씨의 모든 기능이 다 들어가야 돼」 → 「1→2→3 전부」 · 작업판 myboxer:affirm)
--   예씨 구글 플레이 공식 설명과 나란히 놓고 빈 칸을 채운다(예씨 글 · 그림은 쓰지 않음).
--   ① 카테고리 5개 더 — 사랑(나를 아끼는 말) · 행복 · 건강 · 성공 · 동기부여, 20개씩 새로 씀 → 모두 220개
--   ② 나만의 문구 종류 — 확언 · 목표 · 명언 · 할 일 · 아이디어 (감사는 ③ 감사 일기로)
--   ③ 감사 일기 — 하루 5줄까지 · 나만의 문구 20개 한도와 따로 · 날짜별로 쌓이고, 최근 20줄은 오늘의 확언 · 알림에 섞인다 · 이어 쓴 날
--   ④ 위젯 통로 — 아이폰 잠금화면 · 홈 위젯, 안드로이드 잠금화면 · 알림창 · 위젯이 로그인 없이 그 회원의 확언 목록을 받는 열쇠
--      (회원마다 무작위 32자리 · affirm_widget_key 로 받고 · 다시 만들면 옛 열쇠는 바로 막힘)
--   ⑤ 배경 테마를 서버에도(위젯 · 안드로이드 잠금화면이 같은 테마를 쓴다) — 직접 그린 동물 6종 포함
--   표 · 함수 이름은 그대로. 바꾸는 함수(_affirm_pick · affirm_state · affirm_save_settings · affirm_mine_add)는
--   2026-12-05 판(DB 지금 정의와 같음 — check-db-drift 새 어긋남 0) 위에 고쳤다. 알림 크론(affirm_push_tick)은 그대로.
--   화면: src/components/mindset/AffirmSection.tsx · AffirmFullscreen.tsx · src/lib/affirm153.ts · src/lib/affirmAnimals.ts

-- ── 표 ──────────────────────────────────────────────────────────────
alter table public.affirm_items drop constraint if exists affirm_items_cat_check;
alter table public.affirm_items add constraint affirm_items_cat_check
  check (cat in ('confidence', 'love', 'happy', 'health', 'steady', 'diet', 'mental', 'thanks', 'success', 'motive', 'proverb'));

alter table public.affirm_mine drop constraint if exists affirm_mine_kind_check;
alter table public.affirm_mine add constraint affirm_mine_kind_check
  check (kind in ('affirm', 'goal', 'quote', 'todo', 'idea', 'thanks'));

alter table public.affirm_settings add column if not exists theme text;
alter table public.affirm_settings alter column cats set default '{confidence,love,happy,health,steady,diet,mental,thanks,success,motive,proverb}';

create table if not exists public.affirm_widget_keys (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  token      text not null unique check (token ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default now()
);
alter table public.affirm_widget_keys enable row level security;
revoke all on public.affirm_widget_keys from anon, authenticated;

-- ── 새 확언 100개 (사랑 · 행복 · 건강 · 성공 · 동기부여) ──────────
insert into public.affirm_items (id, cat, body, sort) values
  ('l01', 'love', '나는 있는 그대로도 충분히 소중한 사람이다.', 121),
  ('l02', 'love', '오늘 나에게 가장 다정한 사람은 나 자신이다.', 122),
  ('l03', 'love', '지친 날엔 쉬어도 된다. 쉬는 것도 나를 아끼는 일이다.', 123),
  ('l04', 'love', '내 몸의 굳은살도 내가 걸어온 길이다.', 124),
  ('l05', 'love', '남의 속도 말고 내 걸음을 칭찬한다.', 125),
  ('l06', 'love', '하루를 마치며 나에게 수고했다고 말해 준다.', 126),
  ('l07', 'love', '나는 사랑받을 자격이 있고, 사랑을 줄 힘도 있다.', 127),
  ('l08', 'love', '실수한 나도 따뜻하게 안아 줄 수 있다.', 128),
  ('l09', 'love', '내 마음이 편해야 내 주먹도 가볍다.', 129),
  ('l10', 'love', '나는 내 마음의 소리에 귀 기울인다.', 130),
  ('l11', 'love', '오늘은 나를 깎아내리는 말을 하지 않는다.', 131),
  ('l12', 'love', '나는 내가 좋아하는 나로 조금씩 바뀌고 있다.', 132),
  ('l13', 'love', '땀 흘린 나에게 맛있는 한 끼를 대접한다.', 133),
  ('l14', 'love', '나는 나에게 너그럽고, 그래서 더 오래 간다.', 134),
  ('l15', 'love', '내 꿈을 가장 오래 기억해 줄 사람은 나다.', 135),
  ('l16', 'love', '부족한 점보다 해낸 일을 먼저 본다.', 136),
  ('l17', 'love', '나를 아끼는 사람들 덕분에 오늘도 힘이 난다.', 137),
  ('l18', 'love', '나는 나를 돌보는 일을 미안해하지 않는다.', 138),
  ('l19', 'love', '오늘의 나에게 점수 대신 미소를 준다.', 139),
  ('l20', 'love', '나는 지금 이대로도, 앞으로도 괜찮은 사람이다.', 140),

  ('h01', 'happy', '오늘 웃을 일 하나는 꼭 만든다.', 141),
  ('h02', 'happy', '하루 끝에 좋았던 일 세 가지를 떠올린다.', 142),
  ('h03', 'happy', '몸을 움직이면 기분도 따라서 가벼워진다.', 143),
  ('h04', 'happy', '행복은 멀리 있지 않다. 지금 이 숨 한 번에 있다.', 144),
  ('h05', 'happy', '나는 즐겁게 운동하는 법을 안다.', 145),
  ('h06', 'happy', '함께 웃는 사람이 있어 하루가 가볍다.', 146),
  ('h07', 'happy', '좋아하는 노래 한 곡이 오늘의 힘이 된다.', 147),
  ('h08', 'happy', '기분은 내가 고를 수 있다. 오늘은 맑음.', 148),
  ('h09', 'happy', '어제보다 조금 더 웃는 하루를 만든다.', 149),
  ('h10', 'happy', '샤워 뒤의 상쾌함, 그게 오늘의 작은 행복이다.', 150),
  ('h11', 'happy', '기쁜 일은 크게, 속상한 일은 작게 기억한다.', 151),
  ('h12', 'happy', '신나게 땀 흘린 오늘이 참 좋다.', 152),
  ('h13', 'happy', '오늘 만나는 사람에게 먼저 웃으며 인사한다.', 153),
  ('h14', 'happy', '행복한 사람이 되는 연습을 오늘도 한다.', 154),
  ('h15', 'happy', '따뜻한 밥 한 끼와 편한 잠이면 충분하다.', 155),
  ('h16', 'happy', '나는 나를 즐겁게 하는 일을 미루지 않는다.', 156),
  ('h17', 'happy', '숨이 차게 웃고, 땀이 나게 움직인다.', 157),
  ('h18', 'happy', '좋은 하루는 내가 만드는 하루다.', 158),
  ('h19', 'happy', '오늘의 즐거움을 내일로 미루지 않는다.', 159),
  ('h20', 'happy', '나는 행복해지기로 마음먹었고, 그 마음을 지킨다.', 160),

  ('g01', 'health', '내 몸은 내가 매일 고르는 습관으로 만들어진다.', 161),
  ('g02', 'health', '아침 햇빛을 쬐며 하루를 깨운다.', 162),
  ('g03', 'health', '오늘은 휴대폰을 내려놓고 일찍 잠든다.', 163),
  ('g04', 'health', '엘리베이터 대신 계단을 고르는 내가 좋다.', 164),
  ('g05', 'health', '나는 몸이 보내는 신호를 잘 듣는다.', 165),
  ('g06', 'health', '어깨를 펴고 깊게 숨 쉬면 몸이 풀린다.', 166),
  ('g07', 'health', '바른 자세가 오늘의 나를 지켜 준다.', 167),
  ('g08', 'health', '운동한 날은 잠도 더 달다.', 168),
  ('g09', 'health', '스트레칭 5분이 내일의 몸을 바꾼다.', 169),
  ('g10', 'health', '아픈 곳은 무리하지 않고 쉬면서 낫게 한다.', 170),
  ('g11', 'health', '건강한 몸이 있어 하고 싶은 일을 할 수 있다.', 171),
  ('g12', 'health', '오늘 먹는 음식이 내일의 힘이 된다.', 172),
  ('g13', 'health', '일어나서 기지개 한 번, 몸이 깨어난다.', 173),
  ('g14', 'health', '몸을 움직일수록 머리가 맑아진다.', 174),
  ('g15', 'health', '나는 몸을 아껴 쓰고 제때 쉬게 한다.', 175),
  ('g16', 'health', '꾸준한 운동이 가장 좋은 보약이다.', 176),
  ('g17', 'health', '오래 앉아 있었다면 지금 일어나 걷는다.', 177),
  ('g18', 'health', '맑은 공기 한 모금도 오늘 내 몸에 주는 선물이다.', 178),
  ('g19', 'health', '나는 건강을 미루지 않고 오늘 챙긴다.', 179),
  ('g20', 'health', '10년 뒤의 내가 오늘의 나에게 고마워할 것이다.', 180),

  ('u01', 'success', '오늘의 작은 승리가 내일의 큰 승리를 부른다.', 181),
  ('u02', 'success', '나는 목표를 정하고 오늘 할 일부터 한다.', 182),
  ('u03', 'success', '끝까지 해내는 힘이 나를 특별하게 만든다.', 183),
  ('u04', 'success', '실패는 끝이 아니라 다음 라운드의 준비다.', 184),
  ('u05', 'success', '나는 해야 할 일을 미루지 않는다.', 185),
  ('u06', 'success', '하루 1%씩 나아지면 1년 뒤엔 다른 내가 된다.', 186),
  ('u07', 'success', '준비한 만큼 기회가 보인다.', 187),
  ('u08', 'success', '나는 남이 정한 기준이 아니라 내 기준으로 성공한다.', 188),
  ('u09', 'success', '오늘 정한 일 하나를 끝내고 잔다.', 189),
  ('u10', 'success', '오늘 한 약속을 지키는 것부터가 성공이다.', 190),
  ('u11', 'success', '나는 배우는 것을 멈추지 않는다.', 191),
  ('u12', 'success', '나는 어제 배운 것을 오늘 써먹는다.', 192),
  ('u13', 'success', '내 목표는 분명하고, 나는 그쪽으로 걷고 있다.', 193),
  ('u14', 'success', '막히면 돌아가는 길을 찾는다. 길은 늘 있다.', 194),
  ('u15', 'success', '오늘의 노력은 반드시 어딘가에 쌓인다.', 195),
  ('u16', 'success', '나는 기회가 오면 잡을 준비가 되어 있다.', 196),
  ('u17', 'success', '큰일도 잘게 나누면 해낼 수 있다.', 197),
  ('u18', 'success', '나는 시작한 일을 끝맺는 사람이다.', 198),
  ('u19', 'success', '좋은 결과는 좋은 하루들이 모여서 온다.', 199),
  ('u20', 'success', '내가 정한 목표를 해낸 날이 가장 기쁘다.', 200),

  ('v01', 'motive', '지금 시작하면 오늘이 가장 빠른 날이다.', 201),
  ('v02', 'motive', '망설이는 시간에 한 세트를 끝낸다.', 202),
  ('v03', 'motive', '딱 10분만 해 보자. 시작하면 몸이 따라온다.', 203),
  ('v04', 'motive', '어제의 나를 이기러 간다.', 204),
  ('v05', 'motive', '생각은 짧게, 행동은 바로.', 205),
  ('v06', 'motive', '힘든 지금이 나중에 자랑할 이야기가 된다.', 206),
  ('v07', 'motive', '다 했다고 느낄 때 한 번 더, 거기서 실력이 붙는다.', 207),
  ('v08', 'motive', '가방을 챙기는 순간 오늘 운동은 시작됐다.', 208),
  ('v09', 'motive', '기다리지 말고 지금 움직인다.', 209),
  ('v10', 'motive', '땀 한 방울만큼 목표가 가까워진다.', 210),
  ('v11', 'motive', '오늘의 나는 미래의 나를 위해 움직인다.', 211),
  ('v12', 'motive', '동기는 기다리는 게 아니라 움직이면 생긴다.', 212),
  ('v13', 'motive', '지금 할 수 있는 한 가지에만 마음을 쓴다.', 213),
  ('v14', 'motive', '시작이 어렵지, 하고 나면 늘 잘했다고 생각한다.', 214),
  ('v15', 'motive', '오늘 흘린 땀이 내일의 자신감이 된다.', 215),
  ('v16', 'motive', '남들이 쉴 때 한 걸음 더 간다.', 216),
  ('v17', 'motive', '할 수 있다고 말하면 몸이 먼저 믿는다.', 217),
  ('v18', 'motive', '오늘 할 수 있는 만큼만, 그래도 꼭 한다.', 218),
  ('v19', 'motive', '목표를 떠올리면 다리에 다시 힘이 들어간다.', 219),
  ('v20', 'motive', '지금 이 한 걸음이 목표까지의 거리를 줄인다.', 220)
on conflict (id) do nothing;

-- ── 안쪽 도우미 ─────────────────────────────────────────────────────
-- 모든 카테고리(화면 lib/affirm153 AFFIRM_CATS 와 같은 순서)
create or replace function public._affirm_all_cats()
returns text[]
language sql
immutable
set search_path to 'public'
as $fn$
  select array['confidence', 'love', 'happy', 'health', 'steady', 'diet', 'mental', 'thanks', 'success', 'motive', 'proverb']
$fn$;

-- 배경 테마(화면 AFFIRM_THEMES 와 같음 — 동물 6종은 lib/affirmAnimals)
create or replace function public._affirm_themes()
returns text[]
language sql
immutable
set search_path to 'public'
as $fn$
  select array['night', 'dawn', 'mint', 'lavender', 'sky', 'white', 'puppy', 'kitty', 'bunny', 'bear', 'panda', 'chick']
$fn$;

-- 위젯 · 잠금화면에 붙는 이름표
create or replace function public._affirm_label(p_cat text, p_kind text)
returns text
language sql
immutable
set search_path to 'public'
as $fn$
  select case p_cat
    when 'confidence' then '자신감' when 'love' then '사랑' when 'happy' then '행복' when 'health' then '건강'
    when 'steady' then '꾸준함' when 'diet' then '다이어트' when 'mental' then '멘탈' when 'thanks' then '감사'
    when 'success' then '성공' when 'motive' then '동기부여' when 'proverb' then '격언'
    else case p_kind
      when 'goal' then '나의 목표' when 'quote' then '나의 명언' when 'todo' then '할 일' when 'idea' then '아이디어'
      when 'thanks' then '감사 일기' else '나만의 확언' end
  end
$fn$;

-- 후보 = 고른 카테고리의 확언(숨긴 것 빼고) + 나만의 문구 + 감사 일기 최근 20줄
create or replace function public._affirm_cand(p_uid uuid)
returns table (id text, cat text, body text)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  with st as (
    select coalesce(
      (select s.cats from public.affirm_settings s where s.user_id = p_uid and cardinality(s.cats) > 0),
      public._affirm_all_cats()
    ) as cats
  )
  select i.id, i.cat, i.body
    from public.affirm_items i, st
   where i.active and i.cat = any (st.cats)
     and not exists (select 1 from public.affirm_marks m where m.user_id = p_uid and m.item_id = i.id and m.kind = 'hide')
  union all
  select 'm:' || m.id::text, 'mine', m.body
    from public.affirm_mine m
   where m.user_id = p_uid and m.removed_at is null and m.kind <> 'thanks'
  union all
  select j.id, j.cat, j.body
    from (select 'm:' || m.id::text as id, 'mine'::text as cat, m.body
            from public.affirm_mine m
           where m.user_id = p_uid and m.removed_at is null and m.kind = 'thanks'
           order by m.created_at desc
           limit 20) j
$fn$;

-- 그날의 확언(칸 1 = 앱 「오늘의 확언」 = 그날 첫 알림) — 회원마다 섞은 순서 · 날마다 다른 자리 · 칸마다 다음 자리
create or replace function public._affirm_pick(p_uid uuid, p_day date, p_slot int)
returns table (id text, cat text, body text)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  with ord as (
    select c.id, c.cat, c.body,
           row_number() over (order by md5(c.id || p_uid::text)) - 1 as rn,
           count(*) over () as n
      from public._affirm_cand(p_uid) c
  )
  select o.id, o.cat, o.body
    from ord o
   where o.rn = ((abs(hashtext(p_uid::text || p_day::text)::bigint) + greatest(p_slot, 1) - 1) % o.n)
$fn$;

-- 그날 칸 1 ~ n 을 한 번에(위젯 · 잠금화면용) — 칸 k = _affirm_pick(회원, 날짜, k)
create or replace function public._affirm_seq(p_uid uuid, p_day date, p_n int)
returns table (slot int, id text, cat text, body text)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  with ord as (
    select c.id, c.cat, c.body,
           row_number() over (order by md5(c.id || p_uid::text)) - 1 as rn,
           count(*) over () as n
      from public._affirm_cand(p_uid) c
  ), base as (
    select abs(hashtext(p_uid::text || p_day::text)::bigint) as b
  )
  select g.k::int, o.id, o.cat, o.body
    from generate_series(1, least(greatest(coalesce(p_n, 1), 1), 60)) as g(k)
    cross join base
    join ord o on o.rn = ((base.b + g.k - 1) % o.n)
   order by g.k
$fn$;

revoke all on function public._affirm_all_cats() from public, anon, authenticated;
revoke all on function public._affirm_themes() from public, anon, authenticated;
revoke all on function public._affirm_label(text, text) from public, anon, authenticated;
revoke all on function public._affirm_cand(uuid) from public, anon, authenticated;
revoke all on function public._affirm_pick(uuid, date, int) from public, anon, authenticated;
revoke all on function public._affirm_seq(uuid, date, int) from public, anon, authenticated;

-- ── 화면 함수 ───────────────────────────────────────────────────────
create or replace function public.affirm_state()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'Asia/Seoul')::date;
  v_on boolean;
  v_times smallint[];
  v_cats text[];
  v_theme text;
  v_last date;
  v_streak int := 0;
  v_days int := 0;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  select s.push_on, s.times, s.cats, s.theme into v_on, v_times, v_cats, v_theme from public.affirm_settings s where s.user_id = v_uid;

  -- 감사 일기 — 쓴 날 수 · 오늘(또는 어제)까지 이어 쓴 날
  with d as (
    select distinct (m.created_at at time zone 'Asia/Seoul')::date as day
      from public.affirm_mine m
     where m.user_id = v_uid and m.removed_at is null and m.kind = 'thanks'
  ), r as (
    select d.day, d.day + (row_number() over (order by d.day desc))::int as k from d
  )
  select count(*)::int, max(r.day), count(*) filter (where r.k = (select max(day) from d) + 1)::int
    into v_days, v_last, v_streak
    from r;
  if v_last is null or v_last < v_day - 1 then v_streak := 0; end if;

  return jsonb_build_object(
    'day', v_day,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'cat', i.cat, 'text', i.body) order by i.sort, i.id), '[]'::jsonb)
                from public.affirm_items i where i.active),
    'settings', jsonb_build_object(
      'push_on', coalesce(v_on, false),
      'times', to_jsonb(coalesce(v_times, '{450,750,1260}'::smallint[])),
      'cats', to_jsonb(coalesce(v_cats, public._affirm_all_cats()))),
    'theme', v_theme,
    'favs', (select coalesce(jsonb_agg(m.item_id order by m.created_at desc), '[]'::jsonb)
               from public.affirm_marks m where m.user_id = v_uid and m.kind = 'fav'),
    'hidden', (select coalesce(jsonb_agg(m.item_id order by m.created_at desc), '[]'::jsonb)
                 from public.affirm_marks m where m.user_id = v_uid and m.kind = 'hide'),
    'mine', (select coalesce(jsonb_agg(jsonb_build_object('id', 'm:' || m.id::text, 'text', m.body, 'kind', m.kind) order by m.created_at), '[]'::jsonb)
               from public.affirm_mine m where m.user_id = v_uid and m.removed_at is null and m.kind <> 'thanks'),
    'journal', (select coalesce(jsonb_agg(jsonb_build_object('id', 'm:' || j.id::text, 'text', j.body, 'day', (j.created_at at time zone 'Asia/Seoul')::date) order by j.created_at desc), '[]'::jsonb)
                  from (select m.id, m.body, m.created_at from public.affirm_mine m
                         where m.user_id = v_uid and m.removed_at is null and m.kind = 'thanks'
                         order by m.created_at desc limit 120) j),
    'journal_days', v_days,
    'journal_streak', v_streak,
    'today', (select jsonb_build_object('id', p.id, 'cat', p.cat, 'text', p.body,
                                        'kind', (select m.kind from public.affirm_mine m where p.id = 'm:' || m.id::text))
                from public._affirm_pick(v_uid, v_day, 1) p limit 1)
  );
end
$fn$;

-- 알림 시간 = 하루 0시부터 분(30분 단위 · 6:00~21:30 · 5개까지). 밤 10시 ~ 아침 6시는 보내지 않는다.
create or replace function public.affirm_save_settings(p_push_on boolean, p_times int[], p_cats text[])
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_times smallint[];
  v_cats text[];
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  select coalesce(array_agg(distinct t order by t), '{}') into v_times
    from unnest(coalesce(p_times, '{}'::int[])) as t where t between 360 and 1290 and t % 30 = 0;
  if cardinality(v_times) > 5 then raise exception '알림 시간은 5개까지 고를 수 있어요'; end if;
  select coalesce(array_agg(distinct c order by c), '{}') into v_cats
    from unnest(coalesce(p_cats, '{}'::text[])) as c where c = any (public._affirm_all_cats());
  if cardinality(v_cats) = 0 then v_cats := public._affirm_all_cats(); end if;
  if coalesce(p_push_on, false) and cardinality(v_times) = 0 then
    raise exception '알림 받을 시간을 하나 이상 골라 주세요';
  end if;
  insert into public.affirm_settings (user_id, push_on, times, cats, updated_at)
  values (v_uid, coalesce(p_push_on, false), case when cardinality(v_times) = 0 then '{450,750,1260}'::smallint[] else v_times end, v_cats, now())
  on conflict (user_id) do update
    set push_on = excluded.push_on, times = excluded.times, cats = excluded.cats, updated_at = now();
  return public.affirm_state();
end
$fn$;

-- 나만의 문구(확언 · 목표 · 명언 · 할 일 · 아이디어 — 20개까지) · 감사 일기(thanks — 하루 5줄 · 20개 한도와 따로)
create or replace function public.affirm_mine_add(p_text text, p_kind text default 'affirm')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_text text := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
  v_kind text := coalesce(nullif(p_kind, ''), 'affirm');
  v_day date := (now() at time zone 'Asia/Seoul')::date;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if char_length(v_text) < 2 then raise exception '두 글자 이상 적어 주세요'; end if;
  if char_length(v_text) > 60 then raise exception '60자까지 적을 수 있어요'; end if;
  if v_kind not in ('affirm', 'goal', 'quote', 'todo', 'idea', 'thanks') then raise exception '알 수 없는 종류예요'; end if;
  if v_kind = 'thanks' then
    if (select count(*) from public.affirm_mine m
         where m.user_id = v_uid and m.kind = 'thanks' and m.removed_at is null
           and (m.created_at at time zone 'Asia/Seoul')::date = v_day) >= 5 then
      raise exception '감사 일기는 하루 5줄까지 쓸 수 있어요';
    end if;
    if (select count(*) from public.affirm_mine m where m.user_id = v_uid and m.kind = 'thanks' and m.removed_at is null) >= 2000 then
      raise exception '감사 일기가 가득 찼어요';
    end if;
  elsif (select count(*) from public.affirm_mine m where m.user_id = v_uid and m.removed_at is null and m.kind <> 'thanks') >= 20 then
    raise exception '나만의 문구는 20개까지 만들 수 있어요';
  end if;
  if (select count(*) from public.affirm_mine m where m.user_id = v_uid and m.created_at > now() - interval '1 day') >= 50 then
    raise exception '오늘은 문구를 충분히 넣었어요 · 내일 이어서 넣어 주세요';
  end if;
  insert into public.affirm_mine (user_id, body, kind) values (v_uid, v_text, v_kind);
  return public.affirm_state();
end
$fn$;

-- 배경 테마 — 위젯 · 안드로이드 잠금화면이 같은 테마를 쓰도록 서버에도
create or replace function public.affirm_save_theme(p_theme text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if coalesce(p_theme, '') <> all (public._affirm_themes()) then raise exception '알 수 없는 테마예요'; end if;
  insert into public.affirm_settings (user_id, theme, updated_at) values (v_uid, p_theme, now())
  on conflict (user_id) do update set theme = excluded.theme, updated_at = now();
  return jsonb_build_object('ok', true, 'theme', p_theme);
end
$fn$;

-- ── 위젯 통로 ───────────────────────────────────────────────────────
-- 열쇠 받기(없으면 만들기) · p_reset = 새로 만들기(옛 열쇠는 바로 막힘). 앱이 위젯 · 안드로이드 쪽에 넘긴다.
create or replace function public.affirm_widget_key(p_reset boolean default false)
returns text
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_tok text;
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if not coalesce(p_reset, false) then
    select k.token into v_tok from public.affirm_widget_keys k where k.user_id = v_uid;
    if v_tok is not null then return v_tok; end if;
  end if;
  v_tok := replace(gen_random_uuid()::text, '-', '');
  insert into public.affirm_widget_keys (user_id, token) values (v_uid, v_tok)
  on conflict (user_id) do update set token = excluded.token, created_at = now();
  return v_tok;
end
$fn$;

-- 위젯이 부르는 함수(로그인 없음 · 열쇠만) — 오늘 칸 1 ~ n(기본 24) + 내일 칸 1 ~ 6 + 테마 · 알림 시간.
-- 칸 1 = 앱 「오늘의 확언」. 위젯은 시간이 지나면 다음 칸을 보여 준다(안드로이드 잠금화면은 켤 때마다 다음 칸).
create or replace function public.affirm_widget(p_token text, p_n int default 24)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid;
  v_day date := (now() at time zone 'Asia/Seoul')::date;
  v_theme text;
  v_times smallint[];
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{32}$' then return jsonb_build_object('ok', false); end if;
  select k.user_id into v_uid from public.affirm_widget_keys k where k.token = p_token;
  if v_uid is null then return jsonb_build_object('ok', false); end if;
  select s.theme, s.times into v_theme, v_times from public.affirm_settings s where s.user_id = v_uid;
  return jsonb_build_object(
    'ok', true,
    'day', v_day,
    'theme', coalesce(v_theme, 'night'),
    'times', to_jsonb(coalesce(v_times, '{450,750,1260}'::smallint[])),
    'list', (select coalesce(jsonb_agg(jsonb_build_object('slot', q.slot, 'id', q.id, 'text', q.body, 'label', public._affirm_label(q.cat, mk.kind)) order by q.slot), '[]'::jsonb)
               from public._affirm_seq(v_uid, v_day, coalesce(p_n, 24)) q
               left join public.affirm_mine mk on q.id = 'm:' || mk.id::text),
    'next_day', v_day + 1,
    'next', (select coalesce(jsonb_agg(jsonb_build_object('slot', q.slot, 'id', q.id, 'text', q.body, 'label', public._affirm_label(q.cat, mk.kind)) order by q.slot), '[]'::jsonb)
               from public._affirm_seq(v_uid, v_day + 1, 6) q
               left join public.affirm_mine mk on q.id = 'm:' || mk.id::text)
  );
end
$fn$;

revoke all on function public.affirm_state() from public, anon;
revoke all on function public.affirm_save_settings(boolean, int[], text[]) from public, anon;
revoke all on function public.affirm_mine_add(text, text) from public, anon;
revoke all on function public.affirm_save_theme(text) from public, anon;
revoke all on function public.affirm_widget_key(boolean) from public, anon;
revoke all on function public.affirm_widget(text, int) from public;
grant execute on function public.affirm_state() to authenticated;
grant execute on function public.affirm_save_settings(boolean, int[], text[]) to authenticated;
grant execute on function public.affirm_mine_add(text, text) to authenticated;
grant execute on function public.affirm_save_theme(text) to authenticated;
grant execute on function public.affirm_widget_key(boolean) to authenticated;
grant execute on function public.affirm_widget(text, int) to anon, authenticated;

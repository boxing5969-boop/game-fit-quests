-- 153 확언 (2026-12-05 대표님 「예씨처럼 … 마이복서 153에 예씨의 모든 기능 삽입하자」 → 1단계 전부 · 알림 하루 3번(기본 꺼짐) · 작업판 myboxer:affirm)
--   예씨(Yessi) = 잠금화면 확언 앱(확언 · 명언 · 내 목표 · 카테고리 · 즐겨찾기 · 숨기기 · 사진 배경 · 알림 확언).
--   마이복서153 은 웹 앱이라 잠금화면을 직접 바꿀 수 없어서 → 휴대폰 알림(잠금화면에 뜸) + 잠금화면 배경 이미지 만들기로 같은 효과.
--   · affirm_items    — 153 확언 100개(자신감 · 꾸준함 · 다이어트 · 멘탈 · 감사 20개씩, 직접 씀) + 격언 20개(예씨의 '명언' 자리 —
--                       누구 말인지 틀릴 일이 없는 우리 속담 · 사자성어만) — 화면 · 알림이 같은 글을 쓴다
--   · affirm_settings — 알림 켜기(기본 꺼짐) · 알림 시간(하루 0시부터 분 · 30분 단위 · 6:00~21:30 · 5개까지 · 기본 7:30 · 12:30 · 21:00) · 고른 카테고리
--   · affirm_marks    — 즐겨찾기(fav) · 숨기기(hide) · 되돌림(none — 줄은 남기고 표시만 지움)
--   · affirm_mine     — 나만의 문구(확언 · 목표 · 감사, 20개까지 · 60자 · 지우기 = removed_at 만 찍음 · 하루 50번까지 넣기)
--   · _affirm_pick(회원, 날짜, 칸) — 그날의 확언(칸 1 = 앱 「오늘의 확언」 = 그날 첫 알림). 회원마다 섞은 순서 · 날마다 다른 자리
--   · affirm_push_tick() — 크론이 30분마다 부른다. 지금 시각을 알림 시간으로 고른 회원 + 휴대폰 알림을 켠 기기가 있는 회원에게만
--     notifications 한 줄(title '오늘의 확언' · 읽음으로 넣어 빨간 숫자 없음 · 알림함 목록에서는 화면이 뺀다 · 25분 안에 또 보내지 않음)
--   (2026-12-06 대표님 「Craft Anything 방식으로 예씨 마이복서153 버전 복제」 — 예씨처럼 알림 시간을 고르고 · 나만의 문구 종류를 나눈다)
--   표는 함수로만(RLS 켜고 정책 없음 · 표 권한 없음). 기존 함수 · 표는 그대로.
--   화면: src/components/mindset/AffirmSection.tsx(153마인드셋 「확언」 칸) · AffirmFullscreen.tsx(잠금화면처럼 보기) · src/components/home/HomeAffirmLine.tsx · src/lib/affirm153.ts

-- ── 표 ──────────────────────────────────────────────────────────────
create table if not exists public.affirm_items (
  id     text primary key check (id ~ '^[a-z][0-9]{2}$'),
  cat    text not null check (cat in ('confidence', 'steady', 'diet', 'mental', 'thanks', 'proverb')),
  body   text not null check (char_length(body) between 2 and 80),
  sort   smallint not null default 0,
  active boolean not null default true
);

create table if not exists public.affirm_settings (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  push_on    boolean not null default false,
  times      smallint[] not null default '{450,750,1260}',
  cats       text[] not null default '{confidence,steady,diet,mental,thanks,proverb}',
  updated_at timestamptz not null default now()
);

create table if not exists public.affirm_marks (
  user_id    uuid not null references auth.users(id) on delete cascade,
  item_id    text not null references public.affirm_items(id) on delete cascade,
  kind       text not null check (kind in ('fav', 'hide', 'none')),
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table if not exists public.affirm_mine (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  body       text not null check (char_length(body) between 2 and 60),
  kind       text not null default 'affirm' check (kind in ('affirm', 'goal', 'thanks')),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists affirm_mine_user_idx on public.affirm_mine (user_id, created_at);

alter table public.affirm_items enable row level security;
alter table public.affirm_settings enable row level security;
alter table public.affirm_marks enable row level security;
alter table public.affirm_mine enable row level security;
revoke all on public.affirm_items, public.affirm_settings, public.affirm_marks, public.affirm_mine from anon, authenticated;

-- ── 153 확언 100개 ──────────────────────────────────────────────────
insert into public.affirm_items (id, cat, body, sort) values
  ('c01', 'confidence', '나는 어제보다 한 걸음 더 나아간 사람이다.', 1),
  ('c02', 'confidence', '내 주먹에는 내가 쌓은 시간이 실려 있다.', 2),
  ('c03', 'confidence', '나는 내 속도로 충분히 잘하고 있다.', 3),
  ('c04', 'confidence', '오늘의 나는 지난번의 나보다 강하다.', 4),
  ('c05', 'confidence', '나는 해낼 수 있는 사람이라는 걸 이미 보여 줬다.', 5),
  ('c06', 'confidence', '가드를 올리듯 나는 내 마음을 지킬 수 있다.', 6),
  ('c07', 'confidence', '나는 처음 링에 섰던 날보다 훨씬 단단하다.', 7),
  ('c08', 'confidence', '내가 흘린 땀은 나를 배신하지 않는다.', 8),
  ('c09', 'confidence', '나는 남이 아니라 나와 싸워서 이긴다.', 9),
  ('c10', 'confidence', '나는 내 몸을 믿고, 내 몸은 나를 믿는다.', 10),
  ('c11', 'confidence', '실수해도 괜찮다. 나는 다시 가드를 올린다.', 11),
  ('c12', 'confidence', '나는 배우는 사람이고, 날마다 조금씩 자란다.', 12),
  ('c13', 'confidence', '내 원투는 오늘도 더 곧게 뻗는다.', 13),
  ('c14', 'confidence', '겁이 나도 나는 한 발 앞으로 나간다.', 14),
  ('c15', 'confidence', '나를 가장 먼저 응원하는 사람은 나다.', 15),
  ('c16', 'confidence', '오늘 나는 어제 못 한 것을 하나 해낸다.', 16),
  ('c17', 'confidence', '내 안에는 생각보다 큰 힘이 있다.', 17),
  ('c18', 'confidence', '나는 비교 대신 성장을 고른다.', 18),
  ('c19', 'confidence', '나는 내 이름을 걸고 끝까지 간다.', 19),
  ('c20', 'confidence', '상대는 지난번의 나. 오늘 나는 그 나를 넘는다.', 20),

  ('s01', 'steady', '오늘 한 번 더 나온 내가 가장 멋있다.', 21),
  ('s02', 'steady', '천천히 가도 멈추지 않으면 도착한다.', 22),
  ('s03', 'steady', '하기 싫은 날 나온 하루가 나를 바꾼다.', 23),
  ('s04', 'steady', '나는 기분이 아니라 약속으로 움직인다.', 24),
  ('s05', 'steady', '10분이라도 했다면 오늘은 이긴 날이다.', 25),
  ('s06', 'steady', '작은 반복이 큰 변화를 만든다.', 26),
  ('s07', 'steady', '오늘 쌓은 한 라운드가 내일의 나를 만든다.', 27),
  ('s08', 'steady', '나는 꾸준함이라는 재능을 키우고 있다.', 28),
  ('s09', 'steady', '완벽하지 않아도 계속하는 내가 대단하다.', 29),
  ('s10', 'steady', '운동화 끈을 묶는 순간 이미 반은 해냈다.', 30),
  ('s11', 'steady', '빠진 날이 있어도 다시 시작하면 된다.', 31),
  ('s12', 'steady', '나는 오늘도 나와의 약속을 지킨다.', 32),
  ('s13', 'steady', '일주일에 세 번, 나는 나를 위해 시간을 낸다.', 33),
  ('s14', 'steady', '날마다 흘린 땀이 모여 내 실력이 된다.', 34),
  ('s15', 'steady', '지치는 날엔 가볍게라도 몸을 움직인다.', 35),
  ('s16', 'steady', '나는 하루를 운동으로 여는 사람이다.', 36),
  ('s17', 'steady', '오늘의 한 걸음은 작아도 방향은 맞다.', 37),
  ('s18', 'steady', '꾸준한 사람이 결국 가장 멀리 간다.', 38),
  ('s19', 'steady', '나는 핑계보다 한 번의 실행을 고른다.', 39),
  ('s20', 'steady', '1일차, 2일차, 3일차. 반복이 나를 단단하게 만든다.', 40),

  ('d01', 'diet', '나는 내 몸을 아끼는 선택을 한다.', 41),
  ('d02', 'diet', '한 끼를 잘 챙겨 먹는 것도 운동이다.', 42),
  ('d03', 'diet', '숫자보다 가벼워진 내 몸을 먼저 느낀다.', 43),
  ('d04', 'diet', '나는 배고픔과 입이 심심한 것을 구분한다.', 44),
  ('d05', 'diet', '물 한 잔이 내 몸을 깨운다.', 45),
  ('d06', 'diet', '천천히 먹고 푹 자는 것도 실력이다.', 46),
  ('d07', 'diet', '땀 흘린 만큼 내 몸은 정직하게 답한다.', 47),
  ('d08', 'diet', '오늘 먹은 것 하나로 무너지지 않는다.', 48),
  ('d09', 'diet', '나는 굶지 않고 건강하게 뺀다.', 49),
  ('d10', 'diet', '거울 속 내 몸에게 고맙다고 말한다.', 50),
  ('d11', 'diet', '줄넘기 한 번, 계단 한 층도 나를 바꾼다.', 51),
  ('d12', 'diet', '나는 몸이 좋아하는 음식을 고른다.', 52),
  ('d13', 'diet', '체중계 숫자는 오늘의 기분일 뿐이다.', 53),
  ('d14', 'diet', '내 몸은 날마다 조금씩 좋아지고 있다.', 54),
  ('d15', 'diet', '맛있게 먹고, 신나게 움직인다.', 55),
  ('d16', 'diet', '야식 대신 내일 아침의 가벼움을 고른다.', 56),
  ('d17', 'diet', '나는 오래 건강하게 쓰는 몸을 만든다.', 57),
  ('d18', 'diet', '오늘 흘린 땀만큼 몸이 가벼워진다.', 58),
  ('d19', 'diet', '숨이 찬 순간 내 심장은 더 튼튼해진다.', 59),
  ('d20', 'diet', '다이어트는 벌이 아니라 나를 아끼는 일이다.', 60),

  ('m01', 'mental', '숨부터 고르면 다시 보인다.', 61),
  ('m02', 'mental', '맞아도 괜찮다. 나는 다시 가드를 올린다.', 62),
  ('m03', 'mental', '힘든 라운드도 3분이면 끝난다.', 63),
  ('m04', 'mental', '두려움은 내가 자라고 있다는 신호다.', 64),
  ('m05', 'mental', '지금 이 순간, 나는 내 숨에만 집중한다.', 65),
  ('m06', 'mental', '넘어진 게 진 게 아니다. 안 일어나는 게 진 거다.', 66),
  ('m07', 'mental', '나는 압박 속에서도 차분하게 판단한다.', 67),
  ('m08', 'mental', '마지막 10초, 나는 한 번 더 뻗는다.', 68),
  ('m09', 'mental', '내 마음의 코너에는 늘 내 편이 있다.', 69),
  ('m10', 'mental', '긴장된다는 건 준비가 됐다는 뜻이다.', 70),
  ('m11', 'mental', '오늘 힘든 건 내일 쉬워지기 위해서다.', 71),
  ('m12', 'mental', '나는 결과보다 과정에서 이긴다.', 72),
  ('m13', 'mental', '화가 나면 주먹보다 숨을 먼저 쓴다.', 73),
  ('m14', 'mental', '한 번 진 날은 배우는 날이다.', 74),
  ('m15', 'mental', '나는 버틸 줄 아는 사람이다.', 75),
  ('m16', 'mental', '머릿속 잡음을 끄고 지금 한 동작에 집중한다.', 76),
  ('m17', 'mental', '그만두고 싶을 때가 자라는 순간이다.', 77),
  ('m18', 'mental', '나는 나를 다그치지 않고 다독인다.', 78),
  ('m19', 'mental', '무거운 하루도 링 위에서는 가벼워진다.', 79),
  ('m20', 'mental', '나는 다시 일어서는 법을 안다.', 80),

  ('t01', 'thanks', '오늘도 운동할 수 있는 몸이 있어 감사하다.', 81),
  ('t02', 'thanks', '함께 땀 흘리는 동료가 있어 든든하다.', 82),
  ('t03', 'thanks', '나를 가르쳐 주는 코치님께 고맙다.', 83),
  ('t04', 'thanks', '숨 쉬고 움직일 수 있는 오늘이 선물이다.', 84),
  ('t05', 'thanks', '작은 성장에도 기뻐할 줄 아는 내가 좋다.', 85),
  ('t06', 'thanks', '운동을 마친 뒤의 개운함이 고맙다.', 86),
  ('t07', 'thanks', '오늘 하루도 나를 위해 시간을 냈다.', 87),
  ('t08', 'thanks', '건강한 하루가 가장 큰 행복이다.', 88),
  ('t09', 'thanks', '땀 흘린 뒤 마시는 물 한 잔이 고맙다.', 89),
  ('t10', 'thanks', '나를 응원해 주는 사람들을 떠올린다.', 90),
  ('t11', 'thanks', '어제의 나에게 고맙다. 덕분에 오늘이 있다.', 91),
  ('t12', 'thanks', '힘들었지만 해낸 오늘의 나를 칭찬한다.', 92),
  ('t13', 'thanks', '나는 좋은 사람들 곁에서 자라고 있다.', 93),
  ('t14', 'thanks', '웃으며 운동할 수 있는 지금이 좋다.', 94),
  ('t15', 'thanks', '오늘 받은 응원을 내일 누군가에게 건넨다.', 95),
  ('t16', 'thanks', '버텨 준 내 몸에게 오늘도 고맙다고 말한다.', 96),
  ('t17', 'thanks', '작은 것에 감사하면 큰 힘이 생긴다.', 97),
  ('t18', 'thanks', '운동하는 시간은 나에게 주는 선물이다.', 98),
  ('t19', 'thanks', '오늘의 땀이 내일의 건강으로 돌아온다.', 99),
  ('t20', 'thanks', '153 건강과 행복. 오늘도 그 길 위에 있다.', 100),

  ('p01', 'proverb', '천 리 길도 한 걸음부터.', 101),
  ('p02', 'proverb', '시작이 반이다.', 102),
  ('p03', 'proverb', '티끌 모아 태산.', 103),
  ('p04', 'proverb', '낙숫물이 댓돌을 뚫는다.', 104),
  ('p05', 'proverb', '칠전팔기. 일곱 번 넘어져도 여덟 번 일어난다.', 105),
  ('p06', 'proverb', '고생 끝에 낙이 온다.', 106),
  ('p07', 'proverb', '급할수록 돌아가라.', 107),
  ('p08', 'proverb', '구슬이 서 말이라도 꿰어야 보배.', 108),
  ('p09', 'proverb', '백지장도 맞들면 낫다.', 109),
  ('p10', 'proverb', '우공이산. 꾸준히 하면 산도 옮긴다.', 110),
  ('p11', 'proverb', '마부작침. 도끼를 갈아 바늘을 만든다.', 111),
  ('p12', 'proverb', '대기만성. 큰 그릇은 늦게 이루어진다.', 112),
  ('p13', 'proverb', '일취월장. 날마다 달마다 자란다.', 113),
  ('p14', 'proverb', '초지일관. 처음 먹은 마음을 끝까지.', 114),
  ('p15', 'proverb', '유비무환. 준비하면 걱정이 없다.', 115),
  ('p16', 'proverb', '절차탁마. 갈고 닦아 빛을 낸다.', 116),
  ('p17', 'proverb', '호랑이 굴에 들어가도 정신만 차리면 산다.', 117),
  ('p18', 'proverb', '열 번 찍어 안 넘어가는 나무 없다.', 118),
  ('p19', 'proverb', '자강불식. 스스로 힘쓰며 쉬지 않는다.', 119),
  ('p20', 'proverb', '뜻이 있는 곳에 길이 있다.', 120)
on conflict (id) do nothing;

-- ── 그날의 확언 ─────────────────────────────────────────────────────
-- 후보 = 고른 카테고리의 확언(숨긴 것 빼고) + 나만의 확언. 회원마다 섞은 순서에서 날마다 다른 자리 · 칸(1 · 2 · 3)마다 다음 자리.
create or replace function public._affirm_pick(p_uid uuid, p_day date, p_slot int)
returns table (id text, cat text, body text)
language sql
stable
security definer
set search_path to 'public'
as $fn$
  with st as (
    select coalesce(
      (select s.cats from public.affirm_settings s where s.user_id = p_uid and cardinality(s.cats) > 0),
      array['confidence', 'steady', 'diet', 'mental', 'thanks', 'proverb']
    ) as cats
  ), cand as (
    select i.id, i.cat, i.body
      from public.affirm_items i, st
     where i.active and i.cat = any (st.cats)
       and not exists (select 1 from public.affirm_marks m where m.user_id = p_uid and m.item_id = i.id and m.kind = 'hide')
    union all
    select 'm:' || m.id::text, 'mine', m.body from public.affirm_mine m where m.user_id = p_uid and m.removed_at is null
  ), ord as (
    select c.id, c.cat, c.body,
           row_number() over (order by md5(c.id || p_uid::text)) - 1 as rn,
           count(*) over () as n
      from cand c
  )
  select o.id, o.cat, o.body
    from ord o
   where o.rn = ((abs(hashtext(p_uid::text || p_day::text)::bigint) + greatest(p_slot, 1) - 1) % o.n)
$fn$;
revoke all on function public._affirm_pick(uuid, date, int) from public, anon, authenticated;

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
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  select s.push_on, s.times, s.cats into v_on, v_times, v_cats from public.affirm_settings s where s.user_id = v_uid;
  return jsonb_build_object(
    'day', v_day,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'cat', i.cat, 'text', i.body) order by i.sort, i.id), '[]'::jsonb)
                from public.affirm_items i where i.active),
    'settings', jsonb_build_object(
      'push_on', coalesce(v_on, false),
      'times', to_jsonb(coalesce(v_times, '{450,750,1260}'::smallint[])),
      'cats', to_jsonb(coalesce(v_cats, array['confidence', 'steady', 'diet', 'mental', 'thanks', 'proverb']))),
    'favs', (select coalesce(jsonb_agg(m.item_id order by m.created_at desc), '[]'::jsonb)
               from public.affirm_marks m where m.user_id = v_uid and m.kind = 'fav'),
    'hidden', (select coalesce(jsonb_agg(m.item_id order by m.created_at desc), '[]'::jsonb)
                 from public.affirm_marks m where m.user_id = v_uid and m.kind = 'hide'),
    'mine', (select coalesce(jsonb_agg(jsonb_build_object('id', 'm:' || m.id::text, 'text', m.body, 'kind', m.kind) order by m.created_at), '[]'::jsonb)
               from public.affirm_mine m where m.user_id = v_uid and m.removed_at is null),
    'today', (select jsonb_build_object('id', p.id, 'cat', p.cat, 'text', p.body) from public._affirm_pick(v_uid, v_day, 1) p limit 1)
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
    from unnest(coalesce(p_cats, '{}'::text[])) as c where c in ('confidence', 'steady', 'diet', 'mental', 'thanks', 'proverb');
  if cardinality(v_cats) = 0 then v_cats := array['confidence', 'steady', 'diet', 'mental', 'thanks', 'proverb']; end if;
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

-- 즐겨찾기(fav) · 숨기기(hide) · 되돌리기(none)
create or replace function public.affirm_mark(p_item text, p_kind text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if p_kind not in ('fav', 'hide', 'none') then raise exception '알 수 없는 표시예요'; end if;
  if not exists (select 1 from public.affirm_items i where i.id = p_item) then raise exception '없는 확언이에요'; end if;
  -- 되돌리기(none)도 같은 줄의 표시만 바꾼다 — 화면 · 알림은 fav · hide 만 본다
  insert into public.affirm_marks (user_id, item_id, kind) values (v_uid, p_item, p_kind)
  on conflict (user_id, item_id) do update set kind = excluded.kind, created_at = now();
  return public.affirm_state();
end
$fn$;

create or replace function public.affirm_mine_add(p_text text, p_kind text default 'affirm')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_text text := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if char_length(v_text) < 2 then raise exception '두 글자 이상 적어 주세요'; end if;
  if char_length(v_text) > 60 then raise exception '60자까지 적을 수 있어요'; end if;
  if coalesce(p_kind, 'affirm') not in ('affirm', 'goal', 'thanks') then raise exception '알 수 없는 종류예요'; end if;
  if (select count(*) from public.affirm_mine m where m.user_id = v_uid and m.removed_at is null) >= 20 then
    raise exception '나만의 문구는 20개까지 만들 수 있어요';
  end if;
  if (select count(*) from public.affirm_mine m where m.user_id = v_uid and m.created_at > now() - interval '1 day') >= 50 then
    raise exception '오늘은 문구를 충분히 넣었어요 · 내일 이어서 넣어 주세요';
  end if;
  insert into public.affirm_mine (user_id, body, kind) values (v_uid, v_text, coalesce(p_kind, 'affirm'));
  return public.affirm_state();
end
$fn$;

create or replace function public.affirm_mine_remove(p_id text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_uid uuid := auth.uid();
  v_raw text := regexp_replace(coalesce(p_id, ''), '^m:', '');
begin
  if v_uid is null then raise exception '로그인이 필요합니다'; end if;
  if v_raw !~ '^[0-9a-f-]{36}$' then raise exception '없는 확언이에요'; end if;
  update public.affirm_mine m set removed_at = now() where m.user_id = v_uid and m.id = v_raw::uuid and m.removed_at is null;
  return public.affirm_state();
end
$fn$;

revoke all on function public.affirm_state() from public, anon;
revoke all on function public.affirm_save_settings(boolean, int[], text[]) from public, anon;
revoke all on function public.affirm_mark(text, text) from public, anon;
revoke all on function public.affirm_mine_add(text, text) from public, anon;
revoke all on function public.affirm_mine_remove(text) from public, anon;
grant execute on function public.affirm_state() to authenticated;
grant execute on function public.affirm_save_settings(boolean, int[], text[]) to authenticated;
grant execute on function public.affirm_mark(text, text) to authenticated;
grant execute on function public.affirm_mine_add(text, text) to authenticated;
grant execute on function public.affirm_mine_remove(text) to authenticated;

-- ── 알림 (크론 · 30분마다) ─────────────────────────────────────────
-- 지금(KST) 시각을 알림 시간으로 고른 회원 + 휴대폰 알림이 켜진 기기가 있는 회원만. 그날 몇 번째 알림인지(고른 시간 순서)가 칸 번호 →
-- 첫 알림 = 앱 「오늘의 확언」과 같은 글. 읽음으로 넣는다(빨간 숫자 없음) — 휴대폰 알림(push-send)은 read_at 을 보지 않는다.
-- 크론이 두 번 돌아도 같은 회원에게 25분 안에 또 보내지 않는다.
create or replace function public.affirm_push_tick(p_at timestamptz default now())
returns int
language plpgsql
security definer
set search_path to 'public'
as $fn$
declare
  v_local timestamp := p_at at time zone 'Asia/Seoul';
  v_day date := v_local::date;
  v_min int := extract(hour from v_local)::int * 60 + (extract(minute from v_local)::int / 30) * 30;
  v_n int := 0;
begin
  if v_min < 360 or v_min > 1290 then return 0; end if;
  insert into public.notifications (user_id, title, body, link, read_at)
  select s.user_id, '오늘의 확언', left(p.body, 200), '/myboxer/visualization?affirm=1', now()
    from public.affirm_settings s
    cross join lateral (
      select array_position(array(select t from unnest(s.times) as t order by t), v_min::smallint) as slot
    ) k
    cross join lateral public._affirm_pick(s.user_id, v_day, k.slot) p
   where s.push_on and v_min::smallint = any (s.times)
     and exists (select 1 from public.push_subscriptions ps where ps.user_id = s.user_id and ps.active)
     and not exists (
       select 1 from public.notifications n
        where n.user_id = s.user_id and n.title = '오늘의 확언' and n.created_at > now() - interval '25 minutes');
  get diagnostics v_n = row_count;
  return v_n;
end
$fn$;
revoke all on function public.affirm_push_tick(timestamptz) from public, anon, authenticated;

select cron.schedule('affirm-push', '0,30 * * * *', $cron$select public.affirm_push_tick()$cron$);

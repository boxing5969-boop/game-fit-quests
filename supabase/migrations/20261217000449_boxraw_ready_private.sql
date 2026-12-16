-- 153 × 복스로우 코치 지원 8 — 코치 링크에서 남의 목록 숨기기 (2026-12-17 · 작업판 myboxer:boxraw · 문서 92)
--   00:03 대표님 「다른 코치님들이 어떤걸 구매했는지 링크통해서 못보게 본인이 주문한것만 볼수있게해줘」
--
-- boxraw_info.ready  번호(PIN) 없는 줄 중 관장님 지점 묶음(지원 금액 있음 · 몇 명 0)만 · 상품 목록 없이(개수 · 합계 · 지원 금액 · 품절 수만).
--                    사진으로 받은 1인 목록은 노란 칸에 안 나온다 — 코치님은 「내 목록 불러오기」에 이름 + 휴대폰 뒤 4자리
--                    (boxraw_mine → CLAIMABLE → boxraw_claim — 줄 이름이 코치님 이름과 같아야 열린다).
--                    'ready_named' = 그런 1인 목록 수(안내 한 줄에만).
-- 고른 상품은 이제 자기 목록(이름 + 번호)과 관장님이 연 묶음에서만 보인다. 현황판(로그인)은 그대로.
-- boxraw_info 는 DB 지금 정의(md5 b76f1f93 = 20261216233937 저장소)에서 ready 부분만 바꿨다.

create or replace function public.boxraw_info(p_round text default null, p_key text default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  r        public.boxraw_rounds := public._boxraw_round(p_round);
  v_keyb   text := public._boxraw_key_branch(p_key);
  v_branch text := v_keyb;
  v_link   text;
  v_n      integer := 0;
  v_sync   timestamptz;
  v_ready  jsonb := '[]'::jsonb;
  v_named  integer := 0;
begin
  if r.slug is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
  end if;
  if v_branch is not null and not (v_branch = any (r.branches)) then
    v_branch := null;
  end if;
  -- ok = 이 회차 지점 링크 · out = 맞는 지점 링크인데 이번 회차에 그 지점이 없음(다음 회차에 같은 링크로) · none = 링크 없음 · bad = 없는(바뀐) 링크
  v_link := case when v_branch is not null then 'ok'
                 when v_keyb is not null then 'out'
                 when nullif(btrim(coalesce(p_key, '')), '') is null then 'none'
                 else 'bad' end;
  select max(p.checked_at) into v_sync from public.boxraw_products p where p.active;
  if v_branch is not null then
    select count(*) into v_n
      from public.boxraw_requests q
     where q.round = r.slug and q.branch = v_branch and q.status <> 'canceled' and q.source = 'link';
    -- 번호 없는 줄 — 관장님 지점 묶음만 노란 칸에(상품 목록 없이) · 1인 목록은 수만
    if r.is_open and (r.closes_at is null or r.closes_at > now()) then
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', q.id, 'branch', q.branch, 'name', q.coach_name, 'coaches', q.coaches,
               'budget', coalesce(q.budget, r.per_coach * greatest(q.coaches, 0)), 'fixed_budget', q.budget,
               'total', case when r.price_basis = 'base' then q.base_total else q.total end,
               'count', jsonb_array_length(q.items),
               'soldout', (select count(*) from jsonb_array_elements(q.items) x where x->>'state' = 'soldout'))
               order by q.created_at), '[]'::jsonb)
        into v_ready
        from public.boxraw_requests q
       where q.round = r.slug and q.branch = v_branch and q.pin is null and q.status in ('submitted', 'carted')
         and (q.budget is not null or q.coaches = 0);
      select count(*) into v_named
        from public.boxraw_requests q
       where q.round = r.slug and q.branch = v_branch and q.pin is null and q.status in ('submitted', 'carted')
         and not (q.budget is not null or q.coaches = 0);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'round', public._boxraw_round_json(r), 'branch', v_branch, 'link', v_link,
                            'link_branch', case when v_link = 'out' then v_keyb end,
                            'pay_account', case when v_branch is not null then r.pay_account end,
                            'coaches', v_n, 'synced_at', v_sync, 'ready', v_ready, 'ready_named', v_named);
end $function$;

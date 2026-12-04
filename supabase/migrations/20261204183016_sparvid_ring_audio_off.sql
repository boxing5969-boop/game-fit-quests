-- 링 카메라 소리 끄기 · 홈 「영상 찍기」 가벼운 확인 (2026-12-04 18:26 대표님 「메뉴를 만들어서 회원님들이 본인의 영상을 볼수있도록 하자
--   소리는 끄거나 링위 소리만 가져올수있게 할수있는 방법은없나?링밖에 소리가 더 잘들려서 그리고 소리 음질이 너무 안좋아」 · 문서 64)
--
-- 링 카메라 소리는 카메라에 붙은 마이크(노트북 dshow · 방향 없음)라 링 밖 말소리 · 음악이 더 크게 들어가고 음질도 낮다.
-- → 회원 영상 소리를 스위치로 끈다: app_settings 'sparvid_ring_audio' = {"on": false, "branches": []}.
--   링 위에 마이크를 따로 단 지점은 branches 에 넣으면 그 지점만 다시 소리(나온 사람 동의대로) — on = true 면 모든 지점.
--   회원 소리 동의(sparvid_audio_consents)는 그대로 둔다 — 다시 켜면 그대로 쓴다.
--   노트북 녹화 조각(원본 · 7일)의 소리는 노트북 설정(config audio)이 따로 정한다.
-- 홈 「🎥 링 영상」 · 전체 메뉴 「영상 찍기」 칸은 sparvid_self_status(자동 닫기 쓰기 포함) 대신 읽기만 하는 sparvid_rec_on() 으로 본다
--   (12/03 밤 DB 디스크 소진 장애 뒤라 홈에서 부르는 것은 가볍게).

-- 1) 스위치 — 처음엔 꺼짐
insert into public.app_settings (key, value)
values ('sparvid_ring_audio', jsonb_build_object('on', false, 'branches', '[]'::jsonb,
        'why', '카메라 마이크 — 링 밖 소리가 더 크고 음질이 낮음 · 링 위 마이크를 단 지점만 branches 에(2026-12-04 대표님)'))
on conflict (key) do nothing;

create or replace function public._sparvid_ring_audio_on(_branch text)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select coalesce((select coalesce((s.value->>'on')::boolean, false) or coalesce(s.value->'branches' ? _branch, false)
                     from public.app_settings s where s.key = 'sparvid_ring_audio'), false);
$$;

-- 2) 소리를 넣어도 되나 — 이 지점 링 소리가 켜져 있을 때만(그다음은 그대로 나온 사람 동의)
create or replace function public._sparvid_audio_ok(m public.sparring_matches)
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select public._sparvid_ring_audio_on(m.branch_name)
     and coalesce(m.film_ok, false) and m.status <> 'cancelled'
     and public._sparvid_film_check(m.user_a) is null
     and case
           when m.user_b is null then
             public._sparvid_audio_consent(m.user_a)
             and (public._sparvid_audio_holder(m) is null
                  or public._sparvid_audio_holder(m) = m.user_a
                  or public._sparvid_audio_consent(public._sparvid_audio_holder(m)))
           else
             public._sparvid_film_check(m.user_b) is null
             and public._sparvid_audio_consent_sparring(m.user_a)
             and public._sparvid_audio_consent_sparring(m.user_b)
             and (public._sparvid_audio_holder(m) is null
                  or public._sparvid_audio_holder(m) in (m.user_a, m.user_b)
                  or public._sparvid_audio_consent_sparring(public._sparvid_audio_holder(m)))
         end;
$$;

-- 3) 내 소리 동의 — ring_audio(우리 지점 링 소리 켜짐)를 같이 준다 · 꺼져 있으면 앱이 「영상 소리」 줄을 숨긴다
create or replace function public.sparvid_audio_my()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  a public.sparvid_audio_consents;
  v_age int;
  v_minor boolean;
  v_kind text;
  v_branch text;
begin
  if v_me is null then return jsonb_build_object('can', false, 'on', false); end if;
  select * into a from public.sparvid_audio_consents where user_id = v_me;
  v_age := public._sparvid_age(v_me);
  select coalesce(s.is_minor, false) into v_minor
    from public.sparring_consents s where s.user_id = v_me order by s.created_at desc limit 1;
  select p.account_kind, p.branch_name into v_kind, v_branch
    from public.profiles p where p.user_id = v_me order by (p.merged_into is null) desc limit 1;
  return jsonb_build_object(
    'on', public._sparvid_audio_consent(v_me),
    'sparring', public._sparvid_audio_consent_sparring(v_me),
    'can', coalesce(v_kind, '') <> 'guardian' and coalesce(v_age, 99) >= 18 and not coalesce(v_minor, false),
    'reason', case when coalesce(v_kind, '') = 'guardian' then '보호자 계정은 켤 수 없어요'
                   when coalesce(v_age, 99) < 18 or coalesce(v_minor, false) then '만 18세 이상만 켤 수 있어요' end,
    'staff', public._sparvid_branch_staff(v_me, v_branch),
    'ring_audio', public._sparvid_ring_audio_on(v_branch),
    'agreed_at', case when coalesce(a.ok, false) and a.revoked_at is null then a.agreed_at end,
    'terms', coalesce(a.terms, 'sa2'),
    'terms_now', 'sa2');
end $$;

-- 4) 촬영 상태 — 20261203205424 판 위에 ring_audio(이 지점 링 소리 켜짐) · 표시 촬영 소리도 스위치를 따른다
create or replace function public.sparvid_self_status()
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  me uuid := auth.uid();
  v_branch text;
  v_kind text;
  v_ok boolean;
  v_live jsonb;
  v_in jsonb;
  v_out jsonb;
  v_after jsonb;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  perform public._sparvid_self_autoclose();
  select p.branch_name, p.account_kind, coalesce(p.is_approved, false) into v_branch, v_kind, v_ok
    from public.profiles p where p.user_id = me order by (p.merged_into is null) desc limit 1;
  if coalesce(v_branch, '') = '' or coalesce(v_kind, '') = 'guardian' or not v_ok then
    return jsonb_build_object('available', false);
  end if;
  select jsonb_build_object('id', m.id, 'source', 'match', 'match_code', m.match_code, 'kind', case when m.user_b is null then 'mitt' else 'sparring' end,
           'started_at', m.started_at, 'rounds', m.rounds, 'round_sec', m.round_sec, 'rest_sec', m.rest_sec,
           'ends_at_est', m.started_at + make_interval(secs => m.rounds * m.round_sec + greatest(m.rounds - 1, 0) * m.rest_sec),
           'a_name', public._sparvid_name(m.user_a), 'b_name', case when m.user_b is null then null else public._sparvid_name(m.user_b) end,
           'film_ok', m.film_ok, 'started_via', m.started_via, 'can_end', m.started_via = 'member',
           'audio', public._sparvid_audio_ok(m),
           'holder_name', case when m.holder_id is null then null else public._sparvid_staff_name(m.holder_id) end)
    into v_live
    from public.sparring_matches m
   where m.status = 'live' and (m.user_a = me or m.user_b = me) and m.match_date >= (now() at time zone 'Asia/Seoul')::date - 1
   order by m.started_at desc limit 1;
  if v_live is null then
    select jsonb_build_object(
             'id', k.id, 'source', 'mark', 'match_code', null, 'kind', k.kind,
             'started_at', k.started_at, 'rounds', 6, 'round_sec', 300, 'rest_sec', 0,
             'ends_at_est', k.started_at + interval '30 minutes',
             'a_name', public._sparvid_name(coalesce(k.member, k.user_id)),
             'b_name', case when k.kind = 'sparring' then public._sparvid_name(k.partner) end,
             'film_ok', public._sparvid_film_check(coalesce(k.member, k.user_id)) is null
                        and (k.partner is null or public._sparvid_film_check(k.partner) is null),
             'started_via', 'member',   -- 화면은 「끝을 누를 때까지」 시계(코치님이 회원 미트를 찍어도)
             'can_end', true,
             'for_member', k.member is not null,
             'audio', public._sparvid_ring_audio_on(k.branch_name) and case
                        when k.kind = 'sparring' then public._sparvid_audio_consent_sparring(k.user_id)
                                                      and public._sparvid_audio_consent_sparring(k.partner)
                        when k.member is not null then public._sparvid_audio_consent(k.member) and public._sparvid_audio_consent(k.user_id)
                        else public._sparvid_audio_consent(k.user_id) and (k.holder is null or public._sparvid_audio_consent(k.holder))
                      end,
             'holder_name', case when k.member is not null then public._sparvid_staff_name(k.user_id)
                                 when k.holder is not null then public._sparvid_staff_name(k.holder) end)
      into v_live
      from public.sparvid_live_marks k
     where k.status = 'live' and (k.user_id = me or k.partner = me or k.member = me)
     order by k.started_at desc limit 1;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'from_name', public._sparvid_name(r.requester), 'kind', r.kind,
           'mode', r.mode, 'origin', r.origin, 'start_at', r.start_at, 'end_at', r.end_at,
           'rounds', r.rounds, 'round_sec', r.round_sec, 'rest_sec', r.rest_sec, 'created_at', r.created_at,
           'expires_at', r.created_at + case when r.mode = 'after' then interval '24 hours' else interval '3 minutes' end)
           order by r.created_at desc), '[]'::jsonb)
    into v_in
    from public.sparvid_self_requests r where r.partner = me and r.status = 'pending';
  select jsonb_build_object('id', r.id, 'partner_name', public._sparvid_name(r.partner), 'status', r.status,
           'created_at', r.created_at, 'expires_at', r.created_at + interval '3 minutes', 'match_id', r.match_id)
    into v_out
    from public.sparvid_self_requests r
   where r.requester = me and r.kind = 'sparring' and r.mode = 'live'
     and (r.status = 'pending' or r.responded_at > now() - interval '2 minutes')
   order by r.created_at desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'kind', r.kind, 'start_at', r.start_at, 'end_at', r.end_at, 'status', r.status,
           'mine', r.requester = me, 'origin', r.origin,
           'other_name', case when r.requester = me then case when r.partner is null then null else public._sparvid_name(r.partner) end
                              else public._sparvid_name(r.requester) end,
           'holder_name', case when r.holder is null then null else public._sparvid_staff_name(r.holder) end,
           'created_at', r.created_at, 'expires_at', r.created_at + interval '24 hours',
           'film_ok', m.film_ok, 'match_status', m.status, 'video_id', v.id,
           'audio', case when m.id is null then null else public._sparvid_audio_ok(m) end)
           order by r.created_at desc), '[]'::jsonb)
    into v_after
    from (select * from public.sparvid_self_requests x
           where x.mode = 'after' and (x.requester = me or (x.partner = me and x.status = 'accepted'))
             and x.created_at > now() - interval '2 days'
           order by x.created_at desc limit 8) r
    left join public.sparring_matches m on m.id = r.match_id
    left join lateral (select y.id from public.member_videos y
                        where y.match_id = m.id and y.provider = 'storage' and y.status = 'ready'
                        order by y.created_at desc limit 1) v on true;
  return jsonb_build_object(
    'available', public._sparvid_self_branch_ok(v_branch),
    'branch', v_branch,
    'checked_in', public._sparvid_checked_in_today(me, v_branch),
    'staff', public._sparvid_after_staff(me, v_branch),
    'my_block', public._sparvid_film_check(me),
    'audio_me', public._sparvid_audio_consent(me),
    'audio_all_me', public._sparvid_audio_consent_sparring(me),
    'ring_audio', public._sparvid_ring_audio_on(v_branch),
    'auto_accept', coalesce((select p.auto_accept from public.sparvid_after_prefs p where p.user_id = me), false),
    'incoming', v_in,
    'outgoing', v_out,
    'after', v_after,
    'live', v_live);
end $$;

-- 5) 홈 · 전체 메뉴 — 우리 지점에 링 카메라가 있나(읽기만 · sparvid_self_status.available 과 같은 기준)
create or replace function public.sparvid_rec_on()
returns boolean language sql stable security definer set search_path to 'public'
as $$
  select coalesce((
    select coalesce(p.branch_name, '') <> '' and coalesce(p.account_kind, '') <> 'guardian' and coalesce(p.is_approved, false)
           and public._sparvid_self_branch_ok(p.branch_name)
      from public.profiles p where p.user_id = auth.uid()
     order by (p.merged_into is null) desc limit 1), false);
$$;

-- 6) 권한
revoke all on function public._sparvid_ring_audio_on(text) from public, anon, authenticated;
grant execute on function public._sparvid_ring_audio_on(text) to service_role;
revoke all on function public.sparvid_rec_on() from public, anon;
grant execute on function public.sparvid_rec_on() to authenticated;

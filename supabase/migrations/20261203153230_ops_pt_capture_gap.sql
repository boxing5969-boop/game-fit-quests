-- 153운영본부 · PT 차감 잡기(_ops_pt_capture) — 새 수업권 첫 차감 · 브로제이 되돌림 (2026-12-03 대표님 점검 → 「다음가자」 · 작업판 myboxer:ops-pt-pay)
--
--   11월 선릉역점 이재우 코치 PT 수당을 코치 목록과 맞춰 보다 찾은 두 빈틈:
--   ① 새 수업권을 앱이 처음 봤을 때 이미 쓴 회가 있으면 그 차감이 남지 않았다 — 김홍민 10회권이 10→9 인 채로 처음 보여 11/8 수업이 어느 달에도 안 잡힘.
--      → 확인 카드(kind used · status check · 「새 수업권을 앱이 처음 봤을 때 이미 n회 쓴 상태예요」)를 남긴다. 지점장 · 대표님이 「수업」이면 수당에 든다.
--        새로 산 수업권으로 보일 때만(끝나는 날까지 수업권 기간 — 회당 6일 — 의 절반 넘게 남음): 오래 쓰던 수업권을 앱이 늦게 본 것(앱 가입이 늦음)은 묻지 않는다.
--        재등록(같은 이름 · 끝나는 날이 늦어짐)은 옛 장을 다 쓴 뒤(남은 0)에도 새 장의 쓴 회를 본다. 수업권 목록(pt_tickets · total · start)이 오면 그 길에서도.
--   ② 브로제이에서 차감을 되돌리면(남은 횟수가 늘어남 · 기한 그대로) 앱 차감은 그대로 남았다 — 김지환 11/10 6→4 뒤 5 로 되돌림.
--      → 14일 안의 가장 최근 자동 차감 하나만: 늘어난 수보다 크면 그만큼 줄이고(두 번 누른 차감), 같거나 작으면 확인 카드로(「빼기」 또는 서비스 횟수면 「수업」).
--        사람이 고친 차감(인정 · 뺌)은 건드리지 않는다.
--   달라지는 곳은 이 트리거 함수 안의 세 갈래(목록의 새 장 · 대표 장 재등록 · 되돌림 · 처음 보는 수업권)뿐 — 나머지 문장 · 트리거 · 권한은
--   20261106154112_ops_pt_tickets.sql 그대로(운영 본문 md5 c591ca1a… = 그 파일 · 2026-12-03 확인). 새 안쪽 함수 _ops_pt_new_ticket_gap 하나.
--   줄을 지우는 문장이 없다. 확인 카드는 수당에 세지 않는다(opsPt countsForPay) — 기록 기준 달(12월~)에는 그 회원의 기록이 「확인 중」으로 보류된다.

-- ───────────────────────── 안쪽 함수: 새 수업권의 앞선 차감 ─────────────────────────
create or replace function public._ops_pt_new_ticket_gap(_branch text, _member uuid, _name text, _ticket text, _left integer,
                                                          _end date, _coach uuid, _today date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_total integer;
  v_gap integer;
begin
  v_total := nullif(substring(coalesce(_ticket, '') from '(\d+)\s*회'), '')::integer;
  if v_total is null or v_total <= 0 or _left is null or _left < 0 or _left >= v_total then return; end if;
  v_gap := v_total - _left;
  if v_gap > 50 then return; end if;
  -- 새로 산 수업권으로 보일 때만 — 끝나는 날까지 수업권 기간(회당 6일: 10회 60일 · 20회 120일)의 절반 넘게 남음
  if _end is not null and _end - _today < v_total * 3 then return; end if;
  -- 같은 회원 · 같은 수업권 카드가 21일 안에 있으면 또 만들지 않는다(같은 장이 사라졌다 다시 보일 때)
  if exists (select 1 from public.ops_pt_events x
              where x.member_user_id = _member and x.kind = 'used' and x.ticket_name is not distinct from _ticket
                and x.note like '새 수업권을 앱이 처음 봤을 때%' and x.work_date >= _today - 21) then
    return;
  end if;
  insert into public.ops_pt_events (branch_name, member_user_id, member_name, ticket_name, before_remaining, after_remaining,
                                    used, kind, status, coach_staff_id, work_date, note)
  values (_branch, _member, _name, _ticket, v_total, _left, v_gap, 'used', 'check', _coach, _today,
          left('새 수업권을 앱이 처음 봤을 때 이미 ' || v_gap || '회 쓴 상태예요(' || v_total || '→' || _left
               || ') — 앱이 알아채기 전 수업이면 「수업」, 옮겨 온 · 양도받은 횟수면 「빼기」', 300));
end $$;
revoke all on function public._ops_pt_new_ticket_gap(text, uuid, text, text, integer, date, uuid, date) from public, anon, authenticated;

-- ───────────────────────── 트리거 함수 ─────────────────────────
create or replace function public._ops_pt_capture()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_branch text := coalesce(new.branch_name, old.branch_name);
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_member text := coalesce(nullif(btrim(new.name), ''), '회원');
  v_coach uuid;
  v_used integer;
  v_kind text;
  v_status text := 'auto';
  v_note text;
  v_after integer;
  t jsonb;
  o jsonb;
  e public.ops_pt_events;
  v_fresh boolean;
begin
  begin
    if v_branch is null or not exists (select 1 from public.ops_branches b where b.branch_name = v_branch and b.enabled) then
      return new;
    end if;
    if (select count(*) from public.ops_staff s where s.branch_name = v_branch and s.active and s.pt_freelancer) = 1 then
      select s.id into v_coach from public.ops_staff s where s.branch_name = v_branch and s.active and s.pt_freelancer;
    end if;

    -- ① 수업권 목록(pt_tickets)이 있으면 수업권 id 마다 비교한다
    if jsonb_typeof(new.pt_tickets) = 'array' then
      if jsonb_typeof(old.pt_tickets) is distinct from 'array' then
        -- 목록이 처음 들어온 순간 — 예전 대표 장(같은 이름 · 같은 끝나는 날)이 줄었으면 그만큼만 수업으로 잇는다
        if old.pt_ticket is not null and old.pt_remaining is not null then
          select x into t from jsonb_array_elements(new.pt_tickets) x
           where x->>'name' = old.pt_ticket
             and (x->>'end') is not distinct from to_char(old.pt_end_date, 'YYYY-MM-DD')
             and jsonb_typeof(x->'left') = 'number'
           limit 1;
          if t is not null and (t->>'left')::int < old.pt_remaining and old.pt_remaining - (t->>'left')::int <= 50 then
            insert into public.ops_pt_events (branch_name, member_user_id, member_name, ticket_name, ticket_key,
                                              before_remaining, after_remaining, used, kind, status, coach_staff_id, work_date)
            values (v_branch, new.user_id, v_member, old.pt_ticket, t->>'id', old.pt_remaining, (t->>'left')::int,
                    old.pt_remaining - (t->>'left')::int, 'used', 'auto', v_coach, v_today);
          end if;
        end if;
        return new;
      end if;

      for t in select x from jsonb_array_elements(new.pt_tickets) x loop
        o := null;
        select y into o from jsonb_array_elements(old.pt_tickets) y where y->>'id' = t->>'id' limit 1;
        if o is null then
          -- 새 장(재등록) — 앱이 처음 본 순간 이미 쓴 회가 있으면(앱이 알아채기 전 수업) 확인 카드(2026-12-03 · total 이 있을 때만)
          --   시작일(start)이 있으면 21일 안에 시작한 장만(오래 쓰던 장을 늦게 본 것은 묻지 않는다)
          v_fresh := true;
          if (t->>'start') ~ '^\d{4}-\d{2}-\d{2}$' then v_fresh := (t->>'start')::date >= v_today - 21; end if;
          if v_fresh and jsonb_typeof(t->'total') = 'number' and jsonb_typeof(t->'left') = 'number'
             and (t->>'left')::int < (t->>'total')::int and (t->>'total')::int - (t->>'left')::int <= 50
             and coalesce((t->>'on')::boolean, true) then
            insert into public.ops_pt_events (branch_name, member_user_id, member_name, ticket_name, ticket_key,
                                              before_remaining, after_remaining, used, kind, status, coach_staff_id, work_date, note)
            values (v_branch, new.user_id, v_member, t->>'name', t->>'id', (t->>'total')::int, (t->>'left')::int,
                    (t->>'total')::int - (t->>'left')::int, 'used', 'check', v_coach, v_today,
                    left('새 수업권을 앱이 처음 봤을 때 이미 ' || ((t->>'total')::int - (t->>'left')::int) || '회 쓴 상태예요('
                         || (t->>'total') || '→' || (t->>'left') || ') — 앱이 알아채기 전 수업이면 「수업」, 옮겨 온 · 양도받은 횟수면 「빼기」', 300));
          end if;
          continue;
        end if;
        -- 남은 횟수가 줄어든 만큼 = 수업
        if jsonb_typeof(o->'left') = 'number' and jsonb_typeof(t->'left') = 'number'
           and (t->>'left')::int < (o->>'left')::int and (o->>'left')::int - (t->>'left')::int <= 50 then
          insert into public.ops_pt_events (branch_name, member_user_id, member_name, ticket_name, ticket_key,
                                            before_remaining, after_remaining, used, kind, status, coach_staff_id, work_date)
          values (v_branch, new.user_id, v_member, coalesce(t->>'name', o->>'name'), t->>'id', (o->>'left')::int, (t->>'left')::int,
                  (o->>'left')::int - (t->>'left')::int, 'used', 'auto', v_coach, v_today);
        end if;
        -- 닫혔던 장이 다시 살아남(기한 연장 등) → 그 장의 「끝남」 확인 카드는 스스로 뺀다
        if coalesce((o->>'on')::boolean, false) = false and coalesce((t->>'on')::boolean, false) then
          update public.ops_pt_events
             set status = 'excluded', updated_at = now(),
                 note = left('기한이 늘어나 다시 살아남(~' || coalesce(t->>'end', '?') || ') — 끝남 아님, 자동으로 뺐어요', 300)
           where member_user_id = new.user_id and ticket_key = t->>'id' and kind = 'ended' and status = 'check';
        end if;
        -- 남은 횟수가 있는데 닫힘(기한 지남 · 해지 · 환불) → 지점장 확인
        if coalesce((o->>'on')::boolean, false) and coalesce((t->>'on')::boolean, false) = false
           and jsonb_typeof(t->'left') = 'number' and (t->>'left')::int between 1 and 50 then
          insert into public.ops_pt_events (branch_name, member_user_id, member_name, ticket_name, ticket_key,
                                            before_remaining, after_remaining, used, kind, status, coach_staff_id, work_date, note)
          values (v_branch, new.user_id, v_member, coalesce(t->>'name', o->>'name'), t->>'id', (t->>'left')::int, null,
                  (t->>'left')::int, 'ended', 'check', v_coach, v_today,
                  case when (t->>'end') ~ '^\d{4}-\d{2}-\d{2}$' and (t->>'end')::date < v_today
                       then '수업권 기한이 지나 끝났을 수 있어요' else '수업권이 닫혔어요 — 환불 · 정지인지 확인해 주세요' end);
        end if;
      end loop;

      -- 목록에서 사라진 장 — 살아 있었고 남은 횟수가 있었으면 확인(마지막 수업 · 환불 · 삭제)
      for o in select y from jsonb_array_elements(old.pt_tickets) y
                where coalesce((y->>'on')::boolean, false)
                  and jsonb_typeof(y->'left') = 'number' and (y->>'left')::int between 1 and 50
                  and not exists (select 1 from jsonb_array_elements(new.pt_tickets) x where x->>'id' = y->>'id') loop
        insert into public.ops_pt_events (branch_name, member_user_id, member_name, ticket_name, ticket_key,
                                          before_remaining, after_remaining, used, kind, status, coach_staff_id, work_date, note)
        values (v_branch, new.user_id, v_member, o->>'name', o->>'id', (o->>'left')::int, null,
                (o->>'left')::int, 'ended', 'check', v_coach, v_today,
                case when (o->>'end') ~ '^\d{4}-\d{2}-\d{2}$' and (o->>'end')::date < v_today
                     then '수업권 기한이 지나 끝났을 수 있어요' else '마지막 수업인지 확인해 주세요' end);
      end loop;
      return new;
    end if;

    -- ② 목록이 아직 없을 때(153OS 워커 배포 전) — 대표 한 장으로 비교
    v_after := new.pt_remaining;
    if old.pt_ticket is not null and new.pt_ticket is not distinct from old.pt_ticket
       and old.pt_remaining is not null and new.pt_remaining is not null and new.pt_remaining < old.pt_remaining then
      v_used := old.pt_remaining - new.pt_remaining;
      v_kind := 'used';
    elsif old.pt_ticket is not null and new.pt_ticket is null and coalesce(old.pt_remaining, 0) > 0 then
      v_used := old.pt_remaining;
      v_kind := 'ended';
      v_status := 'check';
      v_note := case when old.pt_end_date is not null and old.pt_end_date < v_today
                     then '수업권 기한이 지나 끝났을 수 있어요' else '마지막 수업인지 확인해 주세요' end;
    elsif old.pt_ticket is not null and new.pt_ticket is not distinct from old.pt_ticket
       and new.pt_remaining is not null and new.pt_remaining > coalesce(old.pt_remaining, 0)
       and old.pt_end_date is not null and new.pt_end_date is not null and new.pt_end_date > old.pt_end_date then
      -- 보강 b) 재등록으로 대표 장이 새 장으로 바뀜 — 옛 장의 남은 횟수는 이제 안 보이므로 확인 카드로 남긴다
      --   + 새 장을 처음 봤을 때 이미 쓴 회(앱이 알아채기 전 수업)도 확인 카드로 · 옛 장을 다 쓴 뒤 재등록도 여기로(2026-12-03)
      perform public._ops_pt_new_ticket_gap(v_branch, new.user_id, v_member, new.pt_ticket, new.pt_remaining, new.pt_end_date, v_coach, v_today);
      if coalesce(old.pt_remaining, 0) <= 0 then return new; end if;
      v_used := old.pt_remaining;
      v_kind := 'ended';
      v_status := 'check';
      v_after := null;
      v_note := '새 수업권으로 바뀌었어요 — 옛 수업권(~' || to_char(old.pt_end_date, 'FMMM/FMDD') || ') 남은 '
                || old.pt_remaining || '회를 다 썼으면 「수업」, 남았으면 「빼기」';
    elsif old.pt_ticket is not null and new.pt_ticket is not distinct from old.pt_ticket
       and old.pt_remaining is not null and new.pt_remaining is not null and new.pt_remaining > old.pt_remaining
       and new.pt_remaining - old.pt_remaining <= 50 then
      -- 되돌림(2026-12-03) — 같은 수업권의 남은 횟수가 늘었다(기한은 그대로): 잘못 찍은 차감을 브로제이에서 되돌렸거나 서비스 횟수를 더했다.
      --   14일 안의 가장 최근 자동 차감 하나만 본다 — 그 차감이 늘어난 수보다 크면 그만큼 줄이고(두 번 누른 차감),
      --   같거나 작으면 확인 카드로 돌린다(지점장 · 대표님이 「빼기」 또는 「수업」). 사람이 고친 차감(인정 · 뺌)은 건드리지 않는다.
      select * into e from public.ops_pt_events
       where member_user_id = new.user_id and branch_name = v_branch and kind = 'used' and status = 'auto'
         and ticket_name is not distinct from old.pt_ticket and work_date >= v_today - 14
       order by detected_at desc
       limit 1;
      if e.id is not null then
        if e.used > new.pt_remaining - old.pt_remaining then
          update public.ops_pt_events
             set used = e.used - (new.pt_remaining - old.pt_remaining),
                 after_remaining = case when e.after_remaining is null then null else e.after_remaining + (new.pt_remaining - old.pt_remaining) end,
                 updated_at = now(),
                 note = left(coalesce(e.note || ' · ', '') || '브로제이에서 ' || (new.pt_remaining - old.pt_remaining) || '회 되돌림('
                             || old.pt_remaining || '→' || new.pt_remaining || ' · ' || to_char(v_today, 'FMMM/FMDD') || ') — 차감 '
                             || e.used || '회를 ' || (e.used - (new.pt_remaining - old.pt_remaining)) || '회로 줄였어요', 300)
           where id = e.id;
        else
          update public.ops_pt_events
             set status = 'check', updated_at = now(),
                 note = left(coalesce(e.note || ' · ', '') || '브로제이 남은 횟수가 ' || old.pt_remaining || '→' || new.pt_remaining
                             || '로 늘었어요(' || to_char(v_today, 'FMMM/FMDD') || ') — 이 차감을 되돌린 거면 「빼기」, 서비스 횟수를 더한 거면 「수업」', 300)
           where id = e.id;
        end if;
      end if;
      return new;
    elsif old.pt_ticket is null and new.pt_ticket is not null and new.pt_remaining is not null then
      -- 보강 a) 「끝남」 뒤에 같은 이름 수업권이 다시 보임 — 45일 안의 확인 카드를 정리한다
      select * into e from public.ops_pt_events
       where member_user_id = new.user_id and kind = 'ended' and status = 'check' and ticket_key is null
         and ticket_name is not distinct from new.pt_ticket and before_remaining is not null
         and work_date >= v_today - 45
         and coalesce(note, '') not like '새 수업권으로%'   -- 재등록 겹침 카드(보강 b)는 '끝남'이 아니라 옛 장 확인이라 건드리지 않는다
       order by work_date desc, detected_at desc
       limit 1;
      if e.id is not null then
        if new.pt_remaining = e.before_remaining then
          update public.ops_pt_events
             set status = 'excluded', updated_at = now(),
                 note = left('기한이 늘어나 다시 살아남(~' || coalesce(to_char(new.pt_end_date, 'FMMM/FMDD'), '?')
                             || ') — 끝남 아님, 자동으로 뺐어요', 300)
           where id = e.id;
        elsif new.pt_remaining < e.before_remaining and e.before_remaining - new.pt_remaining <= 50 then
          update public.ops_pt_events
             set kind = 'used', status = 'auto', used = e.before_remaining - new.pt_remaining,
                 after_remaining = new.pt_remaining, work_date = v_today, updated_at = now(),
                 note = left('기한이 늘어나 다시 살아남(~' || coalesce(to_char(new.pt_end_date, 'FMMM/FMDD'), '?')
                             || ') — 그사이 ' || (e.before_remaining - new.pt_remaining) || '회 수업', 300)
           where id = e.id;
        end if;
        -- 남은 횟수가 늘었으면 새 장(재등록) — 옛 장 카드는 그대로 둔다(지점장 확인)
      end if;
      -- 처음 보는 수업권(새 회원 · 새 장) — 앱이 알아채기 전에 쓴 회가 있으면 확인 카드(2026-12-03)
      if e.id is null or new.pt_remaining > e.before_remaining then
        perform public._ops_pt_new_ticket_gap(v_branch, new.user_id, v_member, new.pt_ticket, new.pt_remaining, new.pt_end_date, v_coach, v_today);
      end if;
      return new;
    else
      return new;
    end if;
    if v_used <= 0 or v_used > 50 then return new; end if;

    insert into public.ops_pt_events (branch_name, member_user_id, member_name, ticket_name, before_remaining, after_remaining,
                                      used, kind, status, coach_staff_id, work_date, note)
    values (v_branch, new.user_id, v_member, old.pt_ticket, old.pt_remaining, v_after,
            v_used, v_kind, v_status, v_coach, v_today, v_note);
  exception when others then
    raise warning 'ops_pt_capture: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function public._ops_pt_capture() from public, anon, authenticated;

-- ============================================================================
-- 마이그레이션: 방 옵션 훈수(#84), 재촉(#85) 허용 여부
-- 운영 DB(wrdeqbqwxnmjsbwwnatx)에 증분 적용. schema.sql(전체 소스)과 동일 결과.
--   - rooms.kibitz_allowed, rooms.nudge_allowed (기본 true, 기존 방도 true 로 채워짐)
--   - create_room: p_kibitz_allowed, p_nudge_allowed 추가(구 4인자 오버로드 제거 후 재생성 + grant)
-- 훈수, 재촉은 Realtime broadcast 로만 오가므로 서버는 방 옵션만 저장하고, 끈 방에서는 클라이언트가 보내지도 받지도 않음.
-- 헬퍼와 달리 리더보드 등록, 개인 평균에는 영향 없음.
-- 하위호환: 새 인자는 기본값이 있어 구버전 클라이언트(4인자 이름 지정 호출)도 그대로 동작.
-- ============================================================================
begin;

alter table public.rooms add column if not exists kibitz_allowed boolean not null default true;
alter table public.rooms add column if not exists nudge_allowed boolean not null default true;

drop function if exists public.create_room(text, boolean, int, text);
create or replace function public.create_room(
  p_display_name text, p_helper_allowed boolean default false, p_max_players int default 4,
  p_rule_preset text default 'default', p_kibitz_allowed boolean default true, p_nudge_allowed boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); new_id uuid; new_code text; preset text; helper boolean;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if p_max_players < 2 or p_max_players > 4 then raise exception 'max_players must be 2..4'; end if;
  if char_length(coalesce(p_display_name,'')) = 0 then raise exception 'display name required'; end if;
  preset := coalesce(p_rule_preset, 'default');
  if preset not in ('default','additional') then raise exception 'invalid rule preset'; end if;
  -- 추가 룰은 헬퍼(최적 EV)를 지원하지 않으므로 강제로 끈다.
  helper := case when preset = 'additional' then false else coalesce(p_helper_allowed, false) end;
  new_code := public.generate_unique_room_code();
  insert into public.rooms(code, status, helper_allowed, rule_preset_id, max_players, host_id, kibitz_allowed, nudge_allowed)
    values (new_code, 'lobby', helper, preset, p_max_players, uid, coalesce(p_kibitz_allowed, true), coalesce(p_nudge_allowed, true))
    returning id into new_id;
  insert into public.room_players(room_id, user_id, seat, display_name, is_host)
    values (new_id, uid, 0, left(p_display_name,24), true);
  return jsonb_build_object('room_id', new_id, 'code', new_code, 'seat', 0, 'rule_preset', preset);
end $$;

revoke execute on function public.create_room(text, boolean, int, text, boolean, boolean) from public, anon;
grant execute on function public.create_room(text, boolean, int, text, boolean, boolean) to authenticated;

commit;

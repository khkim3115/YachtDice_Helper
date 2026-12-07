-- ============================================================================
-- 마이그레이션: 게임이 끝난 방을 같은 멤버로 대기실로 되돌리기 (#83)
-- 운영 DB(wrdeqbqwxnmjsbwwnatx)에 증분 적용. schema.sql(전체 소스)과 동일 결과.
--   - return_to_lobby(uuid): 방 멤버 누구나, 끝난 방에서만. 이미 대기실이면 아무것도 안 함(동시에 눌러도 안전).
--     종료 후 나간 사람(connected=false) 정리, 방장이 나갔으면 앞 좌석에게 이양,
--     점수판과 판 상태 초기화 → 같은 방 코드로 새 멤버 참가, 방장 재시작 가능.
-- 하위호환: 새 RPC 추가만 함. 구버전 클라이언트는 방이 lobby 로 바뀌면 기존 경로로 대기실 화면을 보여 줌.
-- 방 코드는 rooms.code UNIQUE 라 되돌린 방과 다른 방의 코드가 겹칠 수 없음.
-- ============================================================================
begin;

create or replace function public.return_to_lobby(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.rooms; me public.room_players; new_host public.room_players;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into r from public.rooms where id = p_room for update;
  if not found then raise exception 'room not found'; end if;
  select * into me from public.room_players where room_id = r.id and user_id = uid;
  if not found then raise exception 'not a member'; end if;
  if r.status = 'lobby' then return; end if; -- 다른 멤버가 먼저 되돌림
  if r.status <> 'finished' then raise exception 'game not finished'; end if;
  -- 되돌리는 본인은 남김, 종료 후 나간 사람은 정리
  update public.room_players set connected = true, last_seen_at = now() where id = me.id;
  delete from public.room_players where room_id = r.id and connected = false;
  -- 방장이 나갔으면 남은 사람 중 앞 좌석에게 이양
  if not exists (select 1 from public.room_players where room_id = r.id and user_id = r.host_id) then
    select * into new_host from public.room_players where room_id = r.id order by seat limit 1;
    update public.room_players set is_host = (id = new_host.id) where room_id = r.id;
    r.host_id := new_host.user_id;
  end if;
  update public.room_players set scorecard = '{"scores":{}}'::jsonb where room_id = r.id;
  update public.rooms set status = 'lobby', host_id = r.host_id, current_seat = null, round = 0,
    dice = '{}', held = '{}', rolls_used = 0, turn_started_at = null, winner_seat = null, is_tie = false
    where id = r.id;
end $$;

revoke execute on function public.return_to_lobby(uuid) from public, anon;
grant execute on function public.return_to_lobby(uuid) to authenticated;

commit;

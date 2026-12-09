-- ============================================================================
-- 마이그레이션: 리더보드 플레이어별 최고 기록 (#111)
-- 운영 DB(wrdeqbqwxnmjsbwwnatx)에 증분 적용. schema.sql(전체 소스)과 동일 결과.
--   - submit_score: 규칙별 '전체 Top 10 이거나 그 닉네임의 최고 기록'만 남기고 삭제
--   - leaderboard_best 뷰: 규칙, 닉네임(대소문자, 앞뒤 공백 무시)별 최고 기록 1행
-- 하위호환: submit_score 인자, 반환형 그대로. 전체 Top 10 조회 결과도 그대로라 구버전 클라이언트 영향 없음.
-- 이미 삭제된 과거 기록은 복구 불가. 뷰는 남아 있는 기록과 이후 등록분으로 채워짐.
-- ============================================================================
begin;

create or replace function public.submit_score(
  p_nickname text, p_score int, p_mode text, p_rule_preset text default 'default')
returns void language plpgsql security definer set search_path = public as $$
declare preset text;
begin
  if char_length(coalesce(p_nickname,'')) = 0 then raise exception 'nickname required'; end if;
  if p_score < 0 or p_score > 2000 then raise exception 'score out of range'; end if;
  if p_mode not in ('solo','multi','desktop') then raise exception 'invalid mode'; end if;
  preset := coalesce(p_rule_preset, 'default');
  if preset not in ('default','additional') then raise exception 'invalid rule preset'; end if;
  insert into public.leaderboard(user_id, nickname, score, mode, rule_preset_id)
    values (auth.uid(), left(p_nickname,24), p_score, p_mode, preset);
  -- 규칙별로 전체 Top 10(점수 desc, 먼저 등록 순)도 아니고 그 닉네임의 최고 기록도 아닌 행만 삭제.
  delete from public.leaderboard where id in (
    select id from (
      select id,
        row_number() over (
          partition by rule_preset_id order by score desc, created_at asc) as rn_all,
        row_number() over (
          partition by rule_preset_id, lower(btrim(nickname)) order by score desc, created_at asc) as rn_nick
      from public.leaderboard
    ) t where t.rn_all > 10 and t.rn_nick > 1
  );
end $$;

grant execute on function public.submit_score(text, int, text, text) to anon, authenticated;

-- 플레이어별 최고 기록. 동점이면 먼저 등록한 기록. 호출자 권한(RLS)으로 읽음.
create or replace view public.leaderboard_best with (security_invoker = true) as
  select distinct on (rule_preset_id, lower(btrim(nickname)))
         nickname, score, mode, rule_preset_id, created_at
    from public.leaderboard
   order by rule_preset_id, lower(btrim(nickname)), score desc, created_at asc;

revoke all on public.leaderboard_best from anon, authenticated;
grant  select on public.leaderboard_best to anon, authenticated;

commit;

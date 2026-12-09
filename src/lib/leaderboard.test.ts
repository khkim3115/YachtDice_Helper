// 리더보드 조회: 보기(플레이어별 최고 / 전체 기록)에 따라 읽는 대상이 다름(#111).
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { nickname: string; score: number; mode: string; rule_preset_id: string; created_at: string };

// 가짜 Supabase: 테이블/뷰별 행을 들고 select, eq, order, limit 를 흉내 냄.
const fake = vi.hoisted(() => {
  const tables: Record<string, Row[]> = {};
  function from(name: string) {
    let rows = [...(tables[name] ?? [])];
    const sorts: { col: keyof Row; asc: boolean }[] = [];
    let n = Infinity;
    const q = {
      select: () => q,
      eq: (col: keyof Row, v: unknown) => {
        rows = rows.filter((r) => r[col] === v);
        return q;
      },
      order: (col: keyof Row, o: { ascending: boolean }) => {
        sorts.push({ col, asc: o.ascending });
        return q;
      },
      limit: (k: number) => {
        n = k;
        return q;
      },
      then: (res: (v: { data: unknown; error: null }) => unknown) => {
        const out = [...rows].sort((a, b) => {
          for (const s of sorts) {
            if (a[s.col] !== b[s.col]) return (a[s.col] < b[s.col] ? -1 : 1) * (s.asc ? 1 : -1);
          }
          return 0;
        });
        return Promise.resolve({ data: out.slice(0, n), error: null }).then(res);
      },
    };
    return q;
  }
  return { tables, client: { from } };
});

vi.mock('./supabase', () => ({ supabase: fake.client, isSupabaseConfigured: true }));

import { fetchTopScores } from './leaderboard';

const row = (nickname: string, score: number, rule_preset_id = 'default', created_at = '2026-12-09T00:00:00Z'): Row => ({
  nickname,
  score,
  mode: 'solo',
  rule_preset_id,
  created_at,
});

describe('fetchTopScores', () => {
  beforeEach(() => {
    fake.tables.leaderboard = [row('ME', 211), row('ME', 210), row('OTHER', 150), row('Kim', 300, 'additional')];
    fake.tables.leaderboard_best = [row('ME', 211), row('OTHER', 150), row('Kim', 300, 'additional')];
  });

  it('전체 기록 보기는 leaderboard 를 점수 순으로 읽음', async () => {
    const r = await fetchTopScores('default', 'all');
    expect(r.map((e) => [e.nickname, e.score])).toEqual([
      ['ME', 211],
      ['ME', 210],
      ['OTHER', 150],
    ]);
  });

  it('플레이어별 최고 보기는 leaderboard_best 를 읽음', async () => {
    const r = await fetchTopScores('default', 'best');
    expect(r.map((e) => [e.nickname, e.score])).toEqual([
      ['ME', 211],
      ['OTHER', 150],
    ]);
  });

  it('규칙별로 나뉨', async () => {
    const r = await fetchTopScores('additional', 'best');
    expect(r.map((e) => e.nickname)).toEqual(['Kim']);
  });

  it('최대 10개, 동점은 먼저 등록한 순', async () => {
    fake.tables.leaderboard_best = Array.from({ length: 12 }, (_, i) =>
      row(`P${i}`, 100, 'default', `2026-12-09T00:00:${String(59 - i).padStart(2, '0')}Z`),
    );
    const r = await fetchTopScores('default', 'best');
    expect(r).toHaveLength(10);
    expect(r[0].nickname).toBe('P11');
  });
});

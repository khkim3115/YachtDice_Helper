import { beforeEach, describe, expect, it, vi } from 'vitest';

// 가짜 Supabase(네트워크 대신): RPC 는 큐에 쌓였다가 테스트가 commit 할 때 서버 상태에 반영되고,
// 커밋마다 rooms 의 Realtime 이벤트가 이벤트 큐에 쌓였다가 deliver 할 때 구독 콜백으로 전달됨.
const fake = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  type Rpc = { name: string; params: Row; resolve: (v: { data: unknown; error: unknown }) => void };
  const state = {
    room: {} as Row,
    players: [] as Row[],
    rpcs: [] as Rpc[],
    events: [] as Row[],
    handlers: {} as Record<string, (payload: Row) => void>,
    failNext: null as string | null,
  };
  const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
  function reset() {
    state.room = {
      id: 'r1', code: 'ABC123', status: 'playing', helper_allowed: false, rule_preset_id: 'default',
      max_players: 4, host_id: 'u-me', current_seat: 0, round: 3, dice: [2, 3, 3, 5, 6],
      held: [false, false, false, false, false], rolls_used: 1, winner_seat: null, is_tie: false,
      turn_started_at: '2026-12-07T00:00:00Z', created_at: '2026-12-07T00:00:00Z', updated_at: '2026-12-07T00:00:00Z',
    };
    state.players = [
      { id: 'p0', room_id: 'r1', user_id: 'u-me', seat: 0, display_name: '나', is_host: true, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } },
      { id: 'p1', room_id: 'r1', user_id: 'u-op', seat: 1, display_name: '상대', is_host: false, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } },
    ];
    state.rpcs = [];
    state.events = [];
    state.handlers = {};
    state.failNext = null;
  }
  function apply(r: Rpc) {
    const room = state.room;
    if (state.failNext) {
      const message = state.failNext;
      state.failNext = null;
      r.resolve({ data: null, error: { message } });
      return;
    }
    if (r.name === 'set_held') room.held = (r.params.p_held as boolean[]).slice();
    else if (r.name === 'roll_dice') {
      const held = room.held as boolean[];
      room.dice = (room.dice as number[]).map((v, i) => (held[i] ? v : 1)); // 새 눈은 항상 1(판별용)
      room.rolls_used = (room.rolls_used as number) + 1;
    } else throw new Error('unexpected rpc ' + r.name);
    state.events.push({ eventType: 'UPDATE', schema: 'public', table: 'rooms', new: clone(room), old: { id: room.id }, commit_timestamp: '2026-12-07T00:00:00Z', errors: null });
    r.resolve({ data: null, error: null });
  }
  const query = (table: string) => {
    const result = () => Promise.resolve({ data: table === 'rooms' ? clone(state.room) : clone(state.players), error: null });
    const q = { select: () => q, eq: () => q, order: result, maybeSingle: result };
    return q;
  };
  const client = {
    rpc: (name: string, params: Row) => new Promise((resolve) => state.rpcs.push({ name, params, resolve })),
    from: query,
    channel: () => {
      const ch = {
        on: (_type: string, filter: { table?: string; event?: string }, cb: (p: Row) => void) => {
          state.handlers[filter.table ?? filter.event ?? '?'] = cb;
          return ch;
        },
        subscribe: () => ch,
        send: () => Promise.resolve('ok'),
      };
      return ch;
    },
    removeChannel: () => Promise.resolve('ok'),
  };
  return { state, reset, apply, client };
});

vi.mock('../lib/supabase', () => ({
  supabase: fake.client,
  isSupabaseConfigured: true,
  ensureAnonSession: () => Promise.resolve('u-me'),
}));

import { useMultiplayerStore } from './multiplayerStore';

const tick = () => new Promise((r) => setTimeout(r, 0));
const str = (a: boolean[]) => a.map((x) => (x ? 'H' : '.')).join('');
const store = () => useMultiplayerStore.getState();

/** 큐의 RPC 하나를 커밋(이름을 주면 그 RPC 가 있을 때 먼저). */
async function commit(prefer?: string) {
  await tick();
  const q = fake.state.rpcs;
  const idx = prefer ? Math.max(0, q.findIndex((r) => r.name === prefer)) : 0;
  const [r] = q.splice(idx, 1);
  fake.apply(r);
  await tick();
}
/** 쌓인 Realtime 이벤트 하나를 전달. */
async function deliver() {
  const ev = fake.state.events.shift()!;
  fake.state.handlers.rooms(ev);
  await tick();
}
async function drain(prefer?: string) {
  for (let i = 0; i < 20; i++) {
    await tick();
    if (fake.state.rpcs.length) await commit(prefer);
    else if (fake.state.events.length) await deliver();
    else return;
  }
}

beforeEach(async () => {
  fake.reset();
  useMultiplayerStore.setState({ room: null, players: [], myUserId: 'u-me', error: null, channel: null });
  store().subscribeRoom('r1');
  await store().refetch('r1');
});

describe('멀티 보관 동기화 (웹 스토어, #82)', () => {
  it('연타 중 앞 커밋의 Realtime 이벤트가 끼어들어도 보관이 사라지지 않음 (서버, 화면 모두 HHH..)', async () => {
    store().toggleHeld(0);
    await commit(); // H.... 커밋, 이벤트 대기
    store().toggleHeld(1);
    await deliver(); // 앞 커밋 이벤트(H....)가 뒤 토글 전송 중에 도착
    expect(str(store().room!.held)).toBe('HH...');
    store().toggleHeld(2);
    await drain();
    expect(str(fake.state.room.held as boolean[])).toBe('HHH..');
    expect(str(store().room!.held)).toBe('HHH..');
  });

  it('보관 직후 굴려도 서버가 굴리기를 먼저 처리할 틈이 없어 방금 보관한 주사위가 유지됨', async () => {
    store().toggleHeld(4); // 5번(6) 보관
    const rolled = store().rollDice();
    await drain('roll_dice'); // 둘 다 진행 중이면 서버가 roll_dice 를 먼저 처리하는 경우
    await rolled;
    expect(fake.state.room.dice).toEqual([1, 1, 1, 1, 6]);
  });

  it('보관 전송이 실패하면 오류를 보여 주고 서버 보관 상태로 되돌림', async () => {
    fake.state.failNext = 'no rerolls left';
    store().toggleHeld(0);
    await drain();
    expect(store().error).toBe('no rerolls left');
    expect(str(store().room!.held)).toBe('.....');
  });
});

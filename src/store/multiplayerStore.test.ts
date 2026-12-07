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
  const event = (table: string, row: Row) =>
    state.events.push({ eventType: 'UPDATE', schema: 'public', table, new: clone(row), old: { id: row.id }, commit_timestamp: '2026-12-07T00:00:00Z', errors: null });
  // 서버 쪽 변화(다른 사람의 동작 포함): 상태를 바꾸고 rooms, room_players 이벤트를 쌓음.
  function serverFinish() {
    state.players[0].scorecard = { scores: { ones: 3 } };
    state.players[1].scorecard = { scores: { ones: 4 } };
    Object.assign(state.room, { status: 'finished', round: 12, current_seat: null, winner_seat: 1, is_tie: false, dice: [], held: [], rolls_used: 0 });
    for (const p of state.players) event('room_players', p);
    event('rooms', state.room);
  }
  // 서버 return_to_lobby 와 같은 순서: 나간 사람 삭제, 점수판 초기화(room_players) 뒤 방 상태(rooms).
  function serverReturnToLobby(removeSeat?: number) {
    if (removeSeat !== undefined) {
      const gone = state.players.find((p) => p.seat === removeSeat)!;
      state.players = state.players.filter((p) => p !== gone);
      state.events.push({ eventType: 'DELETE', schema: 'public', table: 'room_players', new: {}, old: { id: gone.id }, commit_timestamp: '2026-12-07T00:00:00Z', errors: null });
    }
    for (const p of state.players) { p.scorecard = { scores: {} }; event('room_players', p); }
    Object.assign(state.room, { status: 'lobby', round: 0, current_seat: null, winner_seat: null, is_tie: false, dice: [], held: [], rolls_used: 0, turn_started_at: null });
    event('rooms', state.room);
  }
  function serverStart() {
    Object.assign(state.room, { status: 'playing', current_seat: 0, round: 0 });
    event('rooms', state.room);
  }
  function apply(r: Rpc) {
    const room = state.room;
    if (state.failNext) {
      const message = state.failNext;
      state.failNext = null;
      r.resolve({ data: null, error: { message } });
      return;
    }
    if (r.name === 'return_to_lobby') {
      serverReturnToLobby();
      r.resolve({ data: null, error: null });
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
  return { state, reset, apply, client, serverFinish, serverReturnToLobby, serverStart };
});

vi.mock('../lib/supabase', () => ({
  supabase: fake.client,
  isSupabaseConfigured: true,
  ensureAnonSession: () => Promise.resolve('u-me'),
}));

import { mpScreenFor, useMultiplayerStore } from './multiplayerStore';
import type { MpRoom } from './multiplayerStore';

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
/** 쌓인 Realtime 이벤트 하나를 전달(테이블별 구독 콜백으로). */
async function deliver() {
  const ev = fake.state.events.shift()!;
  fake.state.handlers[ev.table as string](ev);
  await tick();
}
async function deliverAll() {
  while (fake.state.events.length) await deliver();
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

describe('mpScreenFor (방 상태와 결과 화면 여부로 멀티 화면 결정, #83)', () => {
  const r = (status: MpRoom['status']) => ({ status }) as MpRoom;
  it.each([
    ['방 없음', 'home', null, false],
    ['방 종료(abandoned)', 'home', r('abandoned'), true],
    ['게임 중', 'mpgame', r('playing'), false],
    ['끝남 + 결과 보는 중', 'mpgame', r('finished'), true],
    ['끝남 + 결과 닫음(되돌리기 요청 중)', 'lobby', r('finished'), false],
    ['대기실 + 아직 결과 보는 중', 'mpgame', r('lobby'), true],
    ['대기실 + 결과 닫음', 'lobby', r('lobby'), false],
  ] as const)('%s → %s', (_name, want, room, open) => {
    expect(mpScreenFor(room, open)).toBe(want);
  });
});

describe('판이 끝난 뒤 대기실로 (웹 스토어, #83)', () => {
  async function finish() {
    fake.serverFinish();
    await deliverAll();
  }

  it('게임이 끝나면 결과 화면이 열리고 결과 스냅샷이 생김', async () => {
    await finish();
    expect(store().resultOpen).toBe(true);
    expect(store().result?.players.map((p) => p.scorecard.scores.ones)).toEqual([3, 4]);
  });

  it('다른 사람이 대기실로 되돌려도 내 결과 화면과 점수는 그대로', async () => {
    await finish();
    fake.serverReturnToLobby(); // 다른 멤버가 먼저 되돌림
    await deliverAll();
    expect(store().room!.status).toBe('lobby');
    expect(store().resultOpen).toBe(true);
    expect(store().result?.room.status).toBe('finished');
    expect(store().result?.players.map((p) => p.scorecard.scores.ones)).toEqual([3, 4]);
    expect(mpScreenFor(store().room, store().resultOpen)).toBe('mpgame');
  });

  it('되돌릴 때 나간 사람 행이 방 상태보다 먼저 지워져도 결과에는 그대로 남음', async () => {
    await finish();
    fake.serverReturnToLobby(1); // 상대(좌석 1)가 종료 후 나가서 정리됨
    await deliverAll();
    expect(store().players.map((p) => p.seat)).toEqual([0]);
    expect(store().result?.players.map((p) => [p.seat, p.scorecard.scores.ones])).toEqual([[0, 3], [1, 4]]);
  });

  it('대기실로를 누르면 결과 화면이 닫히고 서버에 return_to_lobby 를 보냄', async () => {
    await finish();
    const done = store().returnToLobby();
    expect(store().resultOpen).toBe(false);
    expect(mpScreenFor(store().room, store().resultOpen)).toBe('lobby');
    await tick();
    expect(fake.state.rpcs.map((x) => [x.name, x.params.p_room])).toEqual([['return_to_lobby', 'r1']]);
    await drain();
    await done;
    expect(store().room!.status).toBe('lobby');
  });

  it('이미 대기실이면 대기실로는 서버 호출 없이 화면만 닫음', async () => {
    await finish();
    fake.serverReturnToLobby();
    await deliverAll();
    await store().returnToLobby();
    await tick();
    expect(fake.state.rpcs).toEqual([]);
    expect(store().resultOpen).toBe(false);
  });

  it('결과를 보는 중에 방장이 새 게임을 시작하면 결과 화면이 닫히고 게임으로', async () => {
    await finish();
    fake.serverReturnToLobby();
    fake.serverStart();
    await deliverAll();
    expect(store().resultOpen).toBe(false);
    expect(mpScreenFor(store().room, store().resultOpen)).toBe('mpgame');
  });
});

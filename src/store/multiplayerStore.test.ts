import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    sent: [] as Row[], // 내가 보낸 broadcast(채팅, 훈수, 재촉)
  };
  const clone = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
  function reset() {
    state.room = {
      id: 'r1', code: 'ABC123', status: 'playing', helper_allowed: false, rule_preset_id: 'default',
      max_players: 4, host_id: 'u-me', current_seat: 0, round: 3, dice: [2, 3, 3, 5, 6],
      held: [false, false, false, false, false], rolls_used: 1, winner_seat: null, is_tie: false,
      turn_started_at: '2026-12-07T00:00:00Z', created_at: '2026-12-07T00:00:00Z', updated_at: '2026-12-07T00:00:00Z',
      kibitz_allowed: true, nudge_allowed: true,
    };
    state.players = [
      { id: 'p0', room_id: 'r1', user_id: 'u-me', seat: 0, display_name: '나', is_host: true, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } },
      { id: 'p1', room_id: 'r1', user_id: 'u-op', seat: 1, display_name: '상대', is_host: false, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } },
    ];
    state.rpcs = [];
    state.events = [];
    state.handlers = {};
    state.failNext = null;
    state.sent = [];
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
    if (r.name === 'create_room') {
      r.resolve({ data: { room_id: 'r1', code: 'ABC123', seat: 0, rule_preset: r.params.p_rule_preset }, error: null });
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
        // self:true 처럼 내가 보낸 broadcast 도 같은 콜백으로 되돌아옴.
        send: (m: Row) => {
          state.sent.push(clone(m));
          const h = state.handlers[m.event as string];
          if (h) h({ payload: clone(m.payload) });
          return Promise.resolve('ok');
        },
      };
      return ch;
    },
    removeChannel: () => Promise.resolve('ok'),
  };
  /** 다른 사람이 보낸 broadcast 를 받음. */
  function broadcast(ev: string, payload: Row) {
    state.handlers[ev]?.({ payload: clone(payload) });
  }
  return { state, reset, apply, client, serverFinish, serverReturnToLobby, serverStart, broadcast };
});

vi.mock('../lib/supabase', () => ({
  supabase: fake.client,
  isSupabaseConfigured: true,
  ensureAnonSession: () => Promise.resolve('u-me'),
}));

import { NUDGE_COOLDOWN_MS, kibitzByCategory, kibitzHoldByDie, mpScreenFor, useMultiplayerStore } from './multiplayerStore';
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

describe('방 옵션: 훈수, 재촉 허용 (#84, #85)', () => {
  it('서버 방 값으로 훈수, 재촉 허용 여부를 읽음', async () => {
    Object.assign(fake.state.room, { kibitz_allowed: false, nudge_allowed: true });
    await store().refetch('r1');
    expect([store().room!.kibitzAllowed, store().room!.nudgeAllowed]).toEqual([false, true]);
  });

  it('방을 만들 때 훈수, 재촉 옵션을 서버로 보냄', async () => {
    const made = store().createRoom('나', false, 4, 'default', false, true);
    await tick();
    await tick();
    const call = fake.state.rpcs.find((r) => r.name === 'create_room')!;
    expect([call.params.p_kibitz_allowed, call.params.p_nudge_allowed]).toEqual([false, true]);
    await commit('create_room');
    await made;
  });
});

describe('훈수 (웹 스토어, #84)', () => {
  // 훈수, 재촉은 방 멤버가 보낸 것만 받음 → 세 번째 멤버(광휘, 좌석 2)를 둠
  beforeEach(async () => {
    fake.state.players.push({ id: 'p2', room_id: 'r1', user_id: 'u-x', seat: 2, display_name: '광휘', is_host: false, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } });
    await store().refetch('r1');
  });
  // 상대(좌석 1) 차례로 바꿈
  async function opTurn() {
    Object.assign(fake.state.room, { current_seat: 1 });
    fake.state.events.push({ eventType: 'UPDATE', schema: 'public', table: 'rooms', new: JSON.parse(JSON.stringify(fake.state.room)), old: { id: 'r1' } });
    await deliverAll();
  }
  const kibitzSent = () => fake.state.sent.filter((m) => m.event === 'kibitz').map((m) => m.payload as Record<string, unknown>);

  it('상대 차례에 칸을 고르면 훈수를 보내고 그 칸에 내 이름이 표시됨', async () => {
    await opTurn();
    store().toggleKibitz('fullHouse');
    expect(kibitzSent()).toEqual([{ userId: 'u-me', displayName: '나', seat: 1, round: 3, category: 'fullHouse', ts: expect.any(Number) }]);
    expect(kibitzByCategory(store().kibitz)).toEqual({ fullHouse: ['나'] });
  });

  it('같은 칸을 다시 고르면 취소, 다른 칸을 고르면 한 사람당 하나만', async () => {
    await opTurn();
    store().toggleKibitz('fullHouse');
    store().toggleKibitz('fullHouse');
    expect(kibitzSent().map((p) => p.category)).toEqual(['fullHouse', null]);
    expect(kibitzByCategory(store().kibitz)).toEqual({});
    store().toggleKibitz('fullHouse');
    store().toggleKibitz('yacht');
    expect(kibitzByCategory(store().kibitz)).toEqual({ yacht: ['나'] });
  });

  it('다른 사람 훈수도 받아서 칸별로 이름을 모음', async () => {
    await opTurn();
    fake.broadcast('kibitz', { userId: 'u-x', displayName: '광휘', seat: 1, round: 3, category: 'yacht', ts: 1 });
    store().toggleKibitz('yacht');
    expect(kibitzByCategory(store().kibitz)).toEqual({ yacht: ['광휘', '나'] });
  });

  it('내 차례에는 훈수를 보내지 않음', async () => {
    store().toggleKibitz('fullHouse'); // 좌석 0(나) 차례
    expect(kibitzSent()).toEqual([]);
  });

  it('훈수를 끈 방에서는 보내지도 받지도 않음', async () => {
    fake.state.room.kibitz_allowed = false;
    await opTurn();
    store().toggleKibitz('fullHouse');
    fake.broadcast('kibitz', { userId: 'u-x', displayName: '광휘', seat: 1, round: 3, category: 'yacht', ts: 1 });
    expect(kibitzSent()).toEqual([]);
    expect(store().kibitz).toEqual([]);
  });

  it('늦게 온 이전 차례 훈수, 차례인 사람이 보낸 훈수, 없는 칸 이름, 방 멤버가 아닌 사람의 훈수는 무시', async () => {
    await opTurn();
    fake.broadcast('kibitz', { userId: 'u-x', displayName: '광휘', seat: 1, round: 2, category: 'yacht', ts: 1 });
    fake.broadcast('kibitz', { userId: 'u-x', displayName: '광휘', seat: 0, round: 3, category: 'yacht', ts: 2 });
    fake.broadcast('kibitz', { userId: 'u-op', displayName: '상대', seat: 1, round: 3, category: 'yacht', ts: 3 });
    fake.broadcast('kibitz', { userId: 'u-x', displayName: '광휘', seat: 1, round: 3, category: 'bogus', ts: 4 });
    fake.broadcast('kibitz', { userId: 'u-zz', displayName: '모르는 사람', seat: 1, round: 3, category: 'yacht', ts: 5 });
    expect(store().kibitz).toEqual([]);
  });

  it('차례가 바뀌면 훈수 표시가 사라짐', async () => {
    await opTurn();
    store().toggleKibitz('fullHouse');
    Object.assign(fake.state.room, { current_seat: 0, round: 4 });
    fake.state.events.push({ eventType: 'UPDATE', schema: 'public', table: 'rooms', new: JSON.parse(JSON.stringify(fake.state.room)), old: { id: 'r1' } });
    await deliverAll();
    expect(store().kibitz).toEqual([]);
  });
});

describe('재촉 (웹 스토어, #85)', () => {
  // 훈수, 재촉은 방 멤버가 보낸 것만 받음 → 세 번째 멤버(광휘, 좌석 2)를 둠
  beforeEach(async () => {
    fake.state.players.push({ id: 'p2', room_id: 'r1', user_id: 'u-x', seat: 2, display_name: '광휘', is_host: false, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } });
    await store().refetch('r1');
  });
  async function opTurn() {
    Object.assign(fake.state.room, { current_seat: 1 });
    fake.state.events.push({ eventType: 'UPDATE', schema: 'public', table: 'rooms', new: JSON.parse(JSON.stringify(fake.state.room)), old: { id: 'r1' } });
    await deliverAll();
  }
  const nudgeSent = () => fake.state.sent.filter((m) => m.event === 'nudge').map((m) => m.payload as Record<string, unknown>);

  it('상대 차례에 재촉하면 보내고, 쿨다운 안에는 다시 보내지 않고, 지나면 다시 보냄', async () => {
    await opTurn();
    const now = vi.spyOn(Date, 'now').mockReturnValue(100_000);
    expect(store().sendNudge()).toBe(true);
    expect(nudgeSent()).toEqual([{ userId: 'u-me', displayName: '나', toSeat: 1, text: '빨리!', ts: 100_000 }]); // 문구를 안 정하면 기본(#96)
    now.mockReturnValue(100_000 + NUDGE_COOLDOWN_MS - 1);
    expect(store().sendNudge()).toBe(false);
    now.mockReturnValue(100_000 + NUDGE_COOLDOWN_MS);
    expect(store().sendNudge()).toBe(true);
    expect(nudgeSent().length).toBe(2);
    now.mockRestore();
  });

  it('받은 재촉은 이름과 함께 한 번 표시되고, 같은 사람이 쿨다운 안에 또 보낸 건 무시', async () => {
    await opTurn();
    const now = vi.spyOn(Date, 'now').mockReturnValue(200_000);
    fake.broadcast('nudge', { userId: 'u-x', displayName: '광휘', toSeat: 1, ts: 1 });
    const first = store().lastNudge;
    expect(first?.displayName).toBe('광휘');
    now.mockReturnValue(201_000);
    fake.broadcast('nudge', { userId: 'u-x', displayName: '광휘', toSeat: 1, ts: 2 });
    expect(store().lastNudge?.key).toBe(first?.key);
    now.mockReturnValue(200_000 + NUDGE_COOLDOWN_MS);
    fake.broadcast('nudge', { userId: 'u-x', displayName: '광휘', toSeat: 1, ts: 3 });
    expect(store().lastNudge?.key).not.toBe(first?.key);
    now.mockRestore();
  });

  it('내 차례엔 재촉을 보낼 수 없음', async () => {
    expect(store().sendNudge()).toBe(false);
    expect(nudgeSent()).toEqual([]);
  });

  it('재촉을 끈 방에서는 보내지도 받지도 않음', async () => {
    fake.state.room.nudge_allowed = false;
    await opTurn();
    expect(store().sendNudge()).toBe(false);
    fake.broadcast('nudge', { userId: 'u-x', displayName: '광휘', toSeat: 1, ts: 1 });
    expect(nudgeSent()).toEqual([]);
    expect(store().lastNudge).toBeNull();
  });
});

describe('고정 훈수 (웹 스토어, #97)', () => {
  // 방 멤버가 보낸 것만 받음 → 세 번째 멤버(광휘, 좌석 2)를 둠. 기본 방은 라운드 3, 한 번 굴린 상태(rolls_used 1).
  beforeEach(async () => {
    fake.state.players.push({ id: 'p2', room_id: 'r1', user_id: 'u-x', seat: 2, display_name: '광휘', is_host: false, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } });
    await store().refetch('r1');
  });
  async function serverRoom(patch: Record<string, unknown>) {
    Object.assign(fake.state.room, patch);
    fake.state.events.push({ eventType: 'UPDATE', schema: 'public', table: 'rooms', new: JSON.parse(JSON.stringify(fake.state.room)), old: { id: 'r1' } });
    await deliverAll();
  }
  const opTurn = () => serverRoom({ current_seat: 1 });
  const holdSent = () => fake.state.sent.filter((m) => m.event === 'kibitz_hold').map((m) => m.payload as Record<string, unknown>);
  const H = (s: string) => [...s].map((c) => c === 'H');
  const fromX = (held: boolean[], over: Record<string, unknown> = {}) =>
    ({ userId: 'u-x', displayName: '광휘', seat: 1, round: 3, roll: 1, held, ts: 1, ...over });

  it('상대 차례(굴린 뒤)에 주사위를 누르면 고정 훈수를 보내고 그 주사위에 내 이름이 표시됨', async () => {
    await opTurn();
    store().toggleKibitzHold(0);
    expect(holdSent()).toEqual([{ userId: 'u-me', displayName: '나', seat: 1, round: 3, roll: 1, held: H('H....'), ts: expect.any(Number) }]);
    expect(kibitzHoldByDie(store().kibitzHold)).toEqual([['나'], [], [], [], []]);
  });

  it('여러 주사위를 고르고, 다시 누르면 빼고, 다 빼면 내 훈수가 사라짐', async () => {
    await opTurn();
    store().toggleKibitzHold(0);
    store().toggleKibitzHold(2);
    expect(holdSent().at(-1)!.held).toEqual(H('H.H..'));
    store().toggleKibitzHold(0);
    expect(kibitzHoldByDie(store().kibitzHold)).toEqual([[], [], ['나'], [], []]);
    store().toggleKibitzHold(2);
    expect(holdSent().at(-1)!.held).toEqual(H('.....'));
    expect(store().kibitzHold).toEqual([]);
  });

  it('다른 사람 고정 훈수도 받아서 주사위별로 이름을 모음', async () => {
    await opTurn();
    fake.broadcast('kibitz_hold', fromX(H('HH...')));
    store().toggleKibitzHold(1);
    expect(kibitzHoldByDie(store().kibitzHold)).toEqual([['광휘'], ['광휘', '나'], [], [], []]);
  });

  it('내 차례, 굴리기 전, 마지막 굴림 뒤에는 보내지 않음', async () => {
    store().toggleKibitzHold(0); // 좌석 0(나) 차례
    await serverRoom({ current_seat: 1, rolls_used: 0, dice: [], held: [] });
    store().toggleKibitzHold(0);
    await serverRoom({ rolls_used: 3, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false] });
    store().toggleKibitzHold(0);
    expect(holdSent()).toEqual([]);
  });

  it('훈수를 끈 방에서는 보내지도 받지도 않음', async () => {
    fake.state.room.kibitz_allowed = false;
    await opTurn();
    store().toggleKibitzHold(0);
    fake.broadcast('kibitz_hold', fromX(H('H....')));
    expect(holdSent()).toEqual([]);
    expect(store().kibitzHold).toEqual([]);
  });

  it('지난 굴림, 지난 차례, 차례인 사람, 방 멤버가 아닌 사람, 잘못된 모양의 고정 훈수는 무시', async () => {
    await opTurn();
    fake.broadcast('kibitz_hold', fromX(H('H....'), { roll: 2 }));
    fake.broadcast('kibitz_hold', fromX(H('H....'), { round: 2 }));
    fake.broadcast('kibitz_hold', fromX(H('H....'), { seat: 0 }));
    fake.broadcast('kibitz_hold', fromX(H('H....'), { userId: 'u-op' }));
    fake.broadcast('kibitz_hold', fromX(H('H....'), { userId: 'u-zz' }));
    fake.broadcast('kibitz_hold', fromX(H('H...')));
    fake.broadcast('kibitz_hold', fromX([1, 0, 0, 0, 0] as unknown as boolean[]));
    expect(store().kibitzHold).toEqual([]);
  });

  it('다시 굴리거나 차례가 바뀌면 고정 훈수 표시가 사라짐', async () => {
    await opTurn();
    store().toggleKibitzHold(0);
    await serverRoom({ rolls_used: 2, dice: [6, 6, 1, 2, 3] });
    expect(store().kibitzHold).toEqual([]);
    store().toggleKibitzHold(1);
    expect(holdSent().at(-1)!.roll).toBe(2);
    await serverRoom({ current_seat: 2, rolls_used: 0, dice: [], held: [] });
    expect(store().kibitzHold).toEqual([]);
  });

  it('고정 훈수는 실제 보관(room.held)과 set_held 에 영향 없음, 칸 훈수와도 따로', async () => {
    await opTurn();
    const before = str(store().room!.held);
    store().toggleKibitz('yacht');
    store().toggleKibitzHold(3);
    await tick();
    expect(fake.state.rpcs.map((r) => r.name)).toEqual([]);
    expect(str(store().room!.held)).toBe(before);
    expect(kibitzByCategory(store().kibitz)).toEqual({ yacht: ['나'] });
    store().toggleKibitz('yacht'); // 칸 훈수만 취소
    expect(kibitzHoldByDie(store().kibitzHold)).toEqual([[], [], [], ['나'], []]);
  });
});

describe('재촉 문구 (웹 스토어, #96)', () => {
  const mem = new Map<string, string>();
  beforeEach(async () => {
    mem.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, String(v)),
      removeItem: (k: string) => void mem.delete(k),
    });
    fake.state.players.push({ id: 'p2', room_id: 'r1', user_id: 'u-x', seat: 2, display_name: '광휘', is_host: false, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } });
    Object.assign(fake.state.room, { current_seat: 1 });
    await store().refetch('r1');
  });
  afterEach(() => vi.unstubAllGlobals());
  const nudgeSent = () => fake.state.sent.filter((m) => m.event === 'nudge').map((m) => m.payload as Record<string, unknown>);
  // 쿨다운(같은 사람 5초)에 걸리지 않게 받을 때마다 시각을 옮김
  let t = 1_000_000;
  const receive = (payload: Record<string, unknown>) => {
    const now = vi.spyOn(Date, 'now').mockReturnValue((t += NUDGE_COOLDOWN_MS + 1));
    fake.broadcast('nudge', { userId: 'u-x', displayName: '광휘', toSeat: 1, ts: 1, ...payload });
    now.mockRestore();
    return store().lastNudge;
  };

  it('기기에 저장한 내 문구(정리해서)로 재촉함', () => {
    mem.set('yd_nudge_text', '  얼른\n굴려  ');
    expect(store().sendNudge()).toBe(true);
    expect(nudgeSent().at(-1)!.text).toBe('얼른 굴려');
  });

  it('받은 재촉은 보낸 사람 문구로 표시, 길면 잘리고 비었으면 기본 문구', () => {
    expect(receive({ text: '빨리 해!!' })?.text).toBe('빨리 해!!');
    expect(receive({ text: '가'.repeat(30) })?.text).toBe('가'.repeat(20));
    expect(receive({ text: '   ' })?.text).toBe('빨리!');
  });

  it('문구가 없는 구버전 재촉은 기본 문구로 표시', () => {
    expect(receive({})?.text).toBe('빨리!');
  });
});

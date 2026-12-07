import { describe, expect, it } from 'vitest';
import { createHeldSync } from './heldSync';
import type { HeldRoom } from './heldSync';

// 'H' = 보관, '.' = 안 보관. 기대값은 손으로 적은 문자열.
const h = (s: string) => [...s].map((c) => c === 'H');
const str = (a: boolean[]) => a.map((x) => (x ? 'H' : '.')).join('');
const tick = () => new Promise((r) => setTimeout(r, 0));

function room(held: string, extra: Partial<HeldRoom> = {}): HeldRoom {
  return { status: 'playing', currentSeat: 0, round: 3, rollsUsed: 1, held: h(held), ...extra };
}

// 가짜 서버: send 는 요청을 쌓아 두고, 테스트가 commit/fail 로 하나씩 끝낸다.
function fakeServer() {
  const sent: string[] = [];
  const inflight: { held: boolean[]; done: () => void; fail: (e: unknown) => void }[] = [];
  let committed = '.....';
  const send = (held: boolean[]) =>
    new Promise<void>((resolve, reject) => {
      sent.push(str(held));
      inflight.push({ held: held.slice(), done: resolve, fail: reject });
    });
  async function commit() {
    const req = inflight.shift()!;
    committed = str(req.held);
    req.done();
    await tick();
  }
  async function fail(e: unknown) {
    inflight.shift()!.fail(e);
    await tick();
  }
  return { sent, inflight, send, commit, fail, committed: () => committed };
}

describe('createHeldSync (멀티 보관 연타, 굴리기 순서)', () => {
  it('앞 보관의 서버 스냅샷이 뒤 보관 전송 중에 와도 화면은 방금 누른 보관을 유지함', async () => {
    const srv = fakeServer();
    const sync = createHeldSync({ send: srv.send });
    let shown = sync.toggle(room('.....'), 0);
    await srv.commit(); // H.... 커밋
    shown = sync.toggle(room(str(shown)), 1); // HH... 전송 중
    const snap = sync.reconcile(room('H....')); // 앞 커밋의 스냅샷이 늦게 도착
    expect(str(snap.held)).toBe('HH...');
  });

  it('스냅샷이 끼어든 뒤 다음 토글을 해도 앞 보관을 잃지 않음 (서버 최종 HHH..)', async () => {
    const srv = fakeServer();
    const sync = createHeldSync({ send: srv.send });
    let shown = sync.toggle(room('.....'), 0);
    await srv.commit();
    shown = sync.toggle(room(str(shown)), 1);
    shown = sync.reconcile(room('H....')).held;
    shown = sync.toggle(room(str(shown)), 2);
    while (srv.inflight.length) await srv.commit();
    expect(srv.committed()).toBe('HHH..');
    expect(str(shown)).toBe('HHH..');
  });

  it('화면이 아직 낡은 방 값을 들고 있어도 토글은 내가 고른 보관 기준으로 계산함', async () => {
    const srv = fakeServer();
    const sync = createHeldSync({ send: srv.send });
    sync.toggle(room('.....'), 0);
    await srv.commit();
    expect(str(sync.toggle(room('.....'), 1))).toBe('HH...'); // 넘겨받은 방은 갱신 전 값
  });

  it('전송은 한 번에 하나씩, 밀린 토글은 마지막 상태 하나로 합쳐 보냄', async () => {
    const srv = fakeServer();
    const sync = createHeldSync({ send: srv.send });
    let shown = sync.toggle(room('.....'), 0);
    shown = sync.toggle(room(str(shown)), 1);
    shown = sync.toggle(room(str(shown)), 2);
    expect(srv.sent).toEqual(['H....']); // 첫 요청이 끝나기 전엔 더 보내지 않음
    await srv.commit();
    expect(srv.sent).toEqual(['H....', 'HHH..']);
    await srv.commit();
    expect(srv.committed()).toBe('HHH..');
  });

  it('settle 은 진행 중인 보관 전송이 끝난 뒤에야 풀림 (굴리기 전 대기)', async () => {
    const srv = fakeServer();
    const sync = createHeldSync({ send: srv.send });
    sync.toggle(room('.....'), 4);
    let settled: boolean | undefined;
    void sync.settle().then((ok) => (settled = ok));
    await tick();
    expect(settled).toBeUndefined();
    await srv.commit();
    expect(settled).toBe(true);
    expect(srv.committed()).toBe('....H');
  });

  it('빠르게 켰다 끄면 늦게 온 켠 상태 스냅샷에도 꺼진 채로, 서버 최종도 꺼짐', async () => {
    const srv = fakeServer();
    const sync = createHeldSync({ send: srv.send });
    let shown = sync.toggle(room('.....'), 0);
    shown = sync.toggle(room(str(shown)), 0);
    await srv.commit(); // H.... 커밋
    expect(str(sync.reconcile(room('H....')).held)).toBe('.....');
    while (srv.inflight.length) await srv.commit();
    expect(srv.committed()).toBe('.....');
  });

  it('보관 전송이 실패하면 onError 를 부르고 settle 은 false, 이후 스냅샷은 서버 값 그대로', async () => {
    const srv = fakeServer();
    const errors: unknown[] = [];
    const sync = createHeldSync({ send: srv.send, onError: (e) => errors.push(e) });
    sync.toggle(room('.....'), 0);
    const settled = sync.settle();
    const boom = new Error('no rerolls left');
    await srv.fail(boom);
    expect(errors).toEqual([boom]);
    expect(await settled).toBe(false);
    expect(str(sync.reconcile(room('.....')).held)).toBe('.....');
  });

  it('굴림이나 차례가 바뀐 스냅샷이 오면 로컬 보관을 버리고, 다음 토글도 서버 값 기준', async () => {
    const srv = fakeServer();
    const sync = createHeldSync({ send: srv.send });
    sync.toggle(room('.....'), 0);
    await srv.commit();
    // 차례가 넘어감(서버가 held 초기화)
    expect(str(sync.reconcile(room('.....', { currentSeat: 1 })).held)).toBe('.....');
    // 다음 내 차례 첫 굴림 뒤: 지난 차례의 H.... 가 섞이면 안 됨
    const mine = room('.....', { round: 4, rollsUsed: 1 });
    expect(str(sync.toggle(mine, 1))).toBe('.H...');
  });

  it('reset 뒤에는 남은 로컬 보관이 새 방 스냅샷을 덮지 않음', async () => {
    const srv = fakeServer();
    const sync = createHeldSync({ send: srv.send });
    sync.toggle(room('.....'), 0);
    await srv.commit();
    sync.reset();
    expect(str(sync.reconcile(room('.....')).held)).toBe('.....');
  });
});

// 멀티 주사위 보관(held) 동기화 (#82). 순수 모듈(React/DOM/네트워크 없음) — 전송은 send 로 주입.
//
// 문제: 보관은 5칸 전체를 set_held 로 보내고, 화면은 Realtime 스냅샷으로 덮인다. 연타 중 앞 커밋의
// 스냅샷이 뒤 토글의 낙관적 값을 덮으면 다음 토글이 그 낡은 값 기준으로 계산돼 보관이 실제로 사라지고,
// 굴리기가 진행 중인 set_held 를 기다리지 않아 직전 보관이 빠진 채 굴려질 수 있음.
// 규칙:
//  1. 같은 굴림(상태, 좌석, 라운드, 굴린 횟수) 동안은 내가 고른 보관이 서버 스냅샷보다 우선함.
//     굴림이나 차례가 바뀌면 버리고 서버 값을 씀.
//  2. 전송은 한 번에 하나씩. 전송 중에 더 누르면 끝난 뒤 마지막 상태 하나만 보냄(순서 역전 방지).
//  3. 굴리기 전에는 settle() 로 진행 중인 전송을 기다림.

export interface HeldRoom {
  status: string;
  currentSeat: number | null;
  round: number;
  rollsUsed: number;
  held: boolean[];
}

export interface HeldSync {
  /** 서버 스냅샷 보정: 같은 굴림이면 내가 고른 보관으로 덮고, 굴림이 바뀌었으면 로컬 보관을 버림. */
  reconcile<T extends HeldRoom>(room: T): T;
  /** i번 주사위 보관 토글. 화면에 쓸 새 보관 목록을 돌려주고 전송은 뒤에서 함. */
  toggle(room: HeldRoom, i: number): boolean[];
  /** 진행 중인 보관 전송이 끝날 때까지 대기. 실패했으면 false. */
  settle(): Promise<boolean>;
  /** 방을 나가거나 바꿀 때 로컬 보관을 버림. */
  reset(): void;
}

export interface HeldSyncOptions {
  send: (held: boolean[]) => Promise<void>;
  /** 전송 실패 시 호출(로컬 보관은 이미 버린 상태 — 호출 측은 서버 상태를 다시 읽으면 됨). */
  onError?: (e: unknown) => void;
}

const EMPTY_HELD = [false, false, false, false, false];

// 같은 굴림인지 판별하는 키.
const rollKey = (r: HeldRoom) => `${r.status}|${r.currentSeat}|${r.round}|${r.rollsUsed}`;
const same = (a: boolean[], b: boolean[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export function createHeldSync({ send, onError }: HeldSyncOptions): HeldSync {
  // 이번 굴림에서 내가 고른 보관(전송 중이거나 이미 반영됨).
  let local: { key: string; held: boolean[] } | null = null;
  // 진행 중인 전송 루프.
  let flushing: Promise<boolean> | null = null;

  async function flush(): Promise<boolean> {
    try {
      for (;;) {
        const target = local;
        if (!target) return true;
        const held = target.held.slice();
        await send(held);
        // 보내는 사이 더 누르지 않았으면 끝. 눌렀으면 마지막 상태로 한 번 더 보냄.
        if (!local || (local.key === target.key && same(local.held, held))) return true;
      }
    } catch (e) {
      local = null;
      onError?.(e);
      return false;
    } finally {
      flushing = null;
    }
  }

  return {
    reconcile(room) {
      if (!local) return room;
      if (local.key !== rollKey(room)) {
        local = null;
        return room;
      }
      return { ...room, held: local.held.slice() };
    },
    toggle(room, i) {
      const key = rollKey(room);
      const base = local && local.key === key ? local.held : room.held.length === 5 ? room.held : EMPTY_HELD;
      const next = base.slice();
      next[i] = !next[i];
      local = { key, held: next };
      if (!flushing) flushing = flush();
      return next.slice();
    },
    settle: () => flushing ?? Promise.resolve(true),
    reset() {
      local = null;
    },
  };
}

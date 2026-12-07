// 서버 권위 멀티플레이 상태(읽기 전용 모델 + RPC 래퍼 + Realtime 구독).
// 모든 변경은 Supabase RPC 경유. Postgres Changes 로 방 멤버에게 동기화.

import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, ensureAnonSession } from '../lib/supabase';
import { RULE_PRESETS } from '../core/rules';
import type { CategoryId, RulePresetId } from '../core/rules';
import { filledCount, grandTotal, isGameOver } from '../core/gameState';
import type { Scorecard } from '../core/gameState';
import { bucketKey, recordCompleted } from '../core/averageStats';
import { loadStats, saveStats, loadIncludeDefault } from './averageStorage';
import { appendCapped, sanitizeChatText } from '../lib/chat';
import type { ChatMessage } from '../lib/chat';
import { createHeldSync } from '../lib/heldSync';

export type RoomStatus = 'lobby' | 'playing' | 'finished' | 'abandoned';

export interface MpRoom {
  id: string;
  code: string;
  status: RoomStatus;
  helperAllowed: boolean;
  /** 룰 프리셋(기본/추가). 방 만들 때 결정, 게임 중 불변. */
  rulePreset: RulePresetId;
  maxPlayers: number;
  hostId: string;
  currentSeat: number | null;
  round: number;
  dice: number[];
  held: boolean[];
  rollsUsed: number;
  winnerSeat: number | null;
  isTie: boolean;
}

export interface MpPlayer {
  id: string;
  userId: string;
  seat: number;
  displayName: string;
  isHost: boolean;
  connected: boolean;
  scorecard: Scorecard;
}

interface MpState {
  room: MpRoom | null;
  players: MpPlayer[];
  myUserId: string | null;
  /** 점수표로 보고 있는 좌석(로컬 UI 전용). null = 현재 차례 따라가기. */
  selectedSeat: number | null;
  busy: boolean;
  error: string | null;
  channel: RealtimeChannel | null;
  /** 방 채팅(broadcast, 최근 CHAT_KEEP개만 유지). 방을 나가면 비워진다. */
  messages: ChatMessage[];
  /** 이 멀티 게임 평균 포함 여부(playing 진입 시 스냅샷). */
  mpIncludeThisGame: boolean;
  /** 이 멀티 게임 기록 완료 가드(멱등). */
  mpAvgRecorded: boolean;
  recordMpResultIfNeeded: () => void;
  /** 결과 화면을 보고 있는지(#83). */
  resultOpen: boolean;
  /** 결과 화면용 스냅샷(#83). */
  result: { room: MpRoom; players: MpPlayer[] } | null;
  /** 결과 화면 닫고 대기실로(#83). */
  returnToLobby: () => Promise<void>;

  selectPlayer: (seat: number | null) => void;
  sendChat: (text: string) => void;
  createRoom: (
    name: string,
    helperAllowed: boolean,
    maxPlayers: number,
    rulePreset: RulePresetId,
  ) => Promise<boolean>;
  joinRoom: (code: string, name: string) => Promise<boolean>;
  startGame: () => Promise<void>;
  rollDice: () => Promise<void>;
  toggleHeld: (i: number) => void;
  assignCategory: (cat: CategoryId) => Promise<void>;
  leave: () => Promise<void>;
  clearError: () => void;
  subscribeRoom: (roomId: string) => void;
  refetch: (roomId: string) => Promise<void>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapRoom(r: any): MpRoom {
  return {
    id: r.id,
    code: r.code,
    status: r.status,
    helperAllowed: !!r.helper_allowed,
    rulePreset: (r.rule_preset_id ?? 'default') as RulePresetId,
    maxPlayers: r.max_players,
    hostId: r.host_id,
    currentSeat: r.current_seat,
    round: r.round,
    dice: (r.dice ?? []) as number[],
    held: (r.held ?? []) as boolean[],
    rollsUsed: r.rolls_used,
    winnerSeat: r.winner_seat,
    isTie: !!r.is_tie,
  };
}

// 방 상태 갱신 시 lobby/finished → playing 전이를 감지해 포함 여부를 시작 시점에 고정.
function setRoomDetectingStart(
  get: () => MpState, set: (p: Partial<MpState>) => void, next: MpRoom,
) {
  const prev = get().room;
  if (next.status === 'playing' && prev?.status !== 'playing') {
    set({ mpIncludeThisGame: loadIncludeDefault(), mpAvgRecorded: false });
  }
  // 결과 화면(#83): 끝나는 순간 열고, 새 게임이 시작되면 닫음. 그 사이 방이 대기실로 돌아가도 각자 닫을 때까지 유지.
  if (next.status === 'finished' && prev?.status !== 'finished') set({ resultOpen: true });
  if (next.status === 'playing' && get().resultOpen) set({ resultOpen: false });
  // 같은 굴림이면 내가 고른 보관이 서버 스냅샷보다 우선(#82).
  const room = heldSync.reconcile(next);
  set({ room });
  snapshotResult(get, set);
}

// 결과 스냅샷(#83): 방이 끝난 상태인 동안에만 최신 방, 플레이어로 갱신. 방이 대기실로 돌아가면 마지막 값이 남음.
// 대기실로 되돌릴 때 점수판 초기화, 나간 사람 삭제 이벤트가 방 상태 이벤트보다 먼저 올 수 있어서,
// 같은 판 결과에서는 플레이어가 빠지지 않고 점수판이 덜 채워진 값으로 바뀌지 않게 합침.
function snapshotResult(get: () => MpState, set: (p: Partial<MpState>) => void) {
  const { room, players, result } = get();
  if (room?.status !== 'finished') return;
  const merged = new Map((result?.room.id === room.id ? result.players : []).map((p) => [p.id, p]));
  for (const p of players) {
    const old = merged.get(p.id);
    if (!old || filledCount(p.scorecard) >= filledCount(old.scorecard)) merged.set(p.id, p);
  }
  set({ result: { room, players: [...merged.values()].sort((a, b) => a.seat - b.seat) } });
}

// 보관 동기화(#82): 연타 중 스냅샷 덮어쓰기, 전송 순서 역전, 굴리기 순서 경쟁 방지. 전송과 오류 처리만 스토어에 연결.
const heldSync = createHeldSync({
  send: async (held) => {
    const room = useMultiplayerStore.getState().room;
    if (!room) return;
    const { error } = await supabase.rpc('set_held', { p_room: room.id, p_held: held });
    if (error) throw error;
  },
  // 실패 시 로컬 보관은 이미 버려짐 → 오류 표시 후 서버 상태를 다시 읽음.
  onError: (e) => {
    const { room, refetch } = useMultiplayerStore.getState();
    useMultiplayerStore.setState({ error: humanError(e) });
    if (room) void refetch(room.id);
  },
});

function mapPlayer(p: any): MpPlayer {
  return {
    id: p.id,
    userId: p.user_id,
    seat: p.seat,
    displayName: p.display_name,
    isHost: !!p.is_host,
    connected: !!p.connected,
    scorecard: (p.scorecard ?? { scores: {} }) as Scorecard,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

const ERROR_KO: [string, string][] = [
  ['Anonymous sign-ins are disabled', '익명 로그인이 비활성화되어 있습니다. Supabase 대시보드에서 켜주세요.'],
  ['room not found', '방을 찾을 수 없습니다. 코드를 확인하세요.'],
  ['game already started', '이미 시작된 게임입니다.'],
  ['room is full', '방이 가득 찼습니다.'],
  ['need at least 2 players', '2명 이상이어야 시작할 수 있습니다.'],
  ['only host can start', '방장만 시작할 수 있습니다.'],
  ['not your turn', '당신의 차례가 아닙니다.'],
  ['display name required', '닉네임을 입력하세요.'],
  ['category already filled', '이미 기록된 칸입니다.'],
  ['invalid rule preset', '알 수 없는 규칙입니다.'],
];

function humanError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  for (const [needle, ko] of ERROR_KO) if (msg.includes(needle)) return ko;
  return msg;
}

export const useMultiplayerStore = create<MpState>((set, get) => ({
  room: null,
  players: [],
  myUserId: null,
  selectedSeat: null,
  busy: false,
  error: null,
  channel: null,
  messages: [],
  mpIncludeThisGame: false,
  mpAvgRecorded: false,
  resultOpen: false,
  result: null,

  // 결과 화면을 닫고 대기실로(#83). 방이 아직 끝난 상태면 서버에서 대기실로 되돌림(이미 대기실이면 화면만 닫음).
  returnToLobby: async () => {
    set({ resultOpen: false });
    const room = get().room;
    if (!room || room.status !== 'finished') return;
    const { error } = await supabase.rpc('return_to_lobby', { p_room: room.id });
    if (error) set({ error: humanError(error) });
  },

  selectPlayer: (seat) => set({ selectedSeat: seat }),

  // 채팅 전송: 정리(공백/빈/200자) → 내 표시명 결정 → 같은 채널에 broadcast.
  // self:true 구독이라 내 메시지도 동일 경로로 되돌아와 화면에 표시된다.
  sendChat: (text) => {
    const clean = sanitizeChatText(text);
    if (!clean) return;
    const { channel, myUserId, players } = get();
    if (!channel || !myUserId) return;
    const me = players.find((p) => p.userId === myUserId);
    const displayName =
      me?.displayName || localStorage.getItem('yd_mp_name') || '익명';
    const payload: ChatMessage = { userId: myUserId, displayName, text: clean, ts: Date.now() };
    void channel.send({ type: 'broadcast', event: 'chat', payload });
  },

  createRoom: async (name, helperAllowed, maxPlayers, rulePreset) => {
    set({ busy: true, error: null });
    try {
      const uid = await ensureAnonSession();
      set({ myUserId: uid });
      const { data, error } = await supabase.rpc('create_room', {
        p_display_name: name,
        p_helper_allowed: helperAllowed,
        p_max_players: maxPlayers,
        p_rule_preset: rulePreset,
      });
      if (error) throw error;
      const roomId = (data as { room_id: string }).room_id;
      const code = (data as { code: string }).code;
      localStorage.setItem('yd_mp_code', code);
      get().subscribeRoom(roomId);
      await get().refetch(roomId);
      set({ busy: false });
      return true;
    } catch (e) {
      set({ busy: false, error: humanError(e) });
      return false;
    }
  },

  joinRoom: async (code, name) => {
    set({ busy: true, error: null });
    try {
      const uid = await ensureAnonSession();
      set({ myUserId: uid });
      const { data, error } = await supabase.rpc('join_room', {
        p_code: code.trim().toUpperCase(),
        p_display_name: name,
      });
      if (error) throw error;
      const roomId = (data as { room_id: string }).room_id;
      localStorage.setItem('yd_mp_code', (data as { code: string }).code);
      get().subscribeRoom(roomId);
      await get().refetch(roomId);
      set({ busy: false });
      return true;
    } catch (e) {
      set({ busy: false, error: humanError(e) });
      return false;
    }
  },

  startGame: async () => {
    const room = get().room;
    if (!room) return;
    const { error } = await supabase.rpc('start_game', { p_room: room.id });
    if (error) set({ error: humanError(error) });
  },

  rollDice: async () => {
    // 진행 중인 보관 전송이 끝난 뒤 굴림(직전 보관이 빠진 채 굴려지는 순서 경쟁 방지, #82).
    if (!(await heldSync.settle())) return;
    const room = get().room;
    if (!room) return;
    const { error } = await supabase.rpc('roll_dice', { p_room: room.id });
    if (error) set({ error: humanError(error) });
  },

  // 보관 토글: 내가 고른 보관을 바로 보여 주고, 전송은 heldSync 가 순서대로 처리(#82).
  toggleHeld: (i) => {
    const room = get().room;
    if (!room) return;
    set({ room: { ...room, held: heldSync.toggle(room, i) } });
  },

  assignCategory: async (cat) => {
    const room = get().room;
    if (!room) return;
    const { error } = await supabase.rpc('assign_category', { p_room: room.id, p_category: cat });
    if (error) set({ error: humanError(error) });
  },

  leave: async () => {
    const { room, channel } = get();
    if (room) await supabase.rpc('leave_room', { p_room: room.id }).then(undefined, () => {});
    heldSync.reset();
    if (channel) void supabase.removeChannel(channel);
    localStorage.removeItem('yd_mp_code');
    set({
      room: null,
      players: [],
      channel: null,
      error: null,
      selectedSeat: null,
      messages: [],
      mpIncludeThisGame: false,
      mpAvgRecorded: false,
      resultOpen: false,
      result: null,
    });
  },

  // 멀티 정상 종료 시 내 최종 점수를 multi 버킷에 1회 기록(멱등 — MpGameOver 효과에서 호출).
  recordMpResultIfNeeded: () => {
    const s = get();
    const room = s.room;
    if (!room || room.status !== 'finished') return;
    if (!s.mpIncludeThisGame || s.mpAvgRecorded || room.helperAllowed) return; // 순수 = 헬퍼 비허용 방
    const me = s.players.find((p) => p.userId === s.myUserId);
    if (!me) return;
    if (!isGameOver(me.scorecard)) return; // 스코어카드 미완성 — 나중 이벤트에서 재시도
    const rules = RULE_PRESETS[room.rulePreset].config;
    const score = grandTotal(me.scorecard, rules);
    const next = recordCompleted(loadStats(), bucketKey('multi', room.rulePreset), score);
    saveStats(next);
    set({ mpAvgRecorded: true });
  },

  clearError: () => set({ error: null }),

  subscribeRoom: (roomId) => {
    heldSync.reset(); // 이전 방의 보관 선택이 새 방에 섞이지 않게
    const prev = get().channel;
    if (prev) void supabase.removeChannel(prev);
    // 새 방 구독이면 이전 방 채팅과 결과 화면은 비운다.
    set({ messages: [], resultOpen: false, result: null });
    const ch = supabase
      // self:true → 내가 보낸 메시지도 echo 되어 동일 경로로 표시(데스크톱과 형식 동일).
      .channel(`room:${roomId}`, { config: { broadcast: { self: true } } })
      .on('broadcast', { event: 'chat' }, ({ payload }) => {
        set((s) => ({ messages: appendCapped(s.messages, payload as ChatMessage) }));
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            set({ room: null, players: [] });
            return;
          }
          setRoomDetectingStart(get, set, mapRoom(payload.new));
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_players', filter: `room_id=eq.${roomId}` },
        (payload) => {
          const players = get().players.slice();
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string }).id;
            set({ players: players.filter((p) => p.id !== oldId) });
            return;
          }
          const np = mapPlayer(payload.new);
          const idx = players.findIndex((p) => p.id === np.id);
          if (idx >= 0) players[idx] = np;
          else players.push(np);
          players.sort((a, b) => a.seat - b.seat);
          set({ players });
          snapshotResult(get, set); // 마지막 칸 점수가 방 종료보다 늦게 와도 결과에 반영
        },
      )
      .subscribe();
    set({ channel: ch });
  },

  refetch: async (roomId) => {
    const { data: roomData } = await supabase.from('rooms').select('*').eq('id', roomId).maybeSingle();
    const { data: playersData } = await supabase
      .from('room_players')
      .select('*')
      .eq('room_id', roomId)
      .order('seat');
    if (roomData) setRoomDetectingStart(get, set, mapRoom(roomData));
    if (playersData) set({ players: (playersData as unknown[]).map(mapPlayer) });
    snapshotResult(get, set);
  },
}));

/** 방 상태로 보여 줄 멀티 화면(#83). */
// 결과 화면을 보는 동안은 방이 대기실로 돌아가도 게임 화면(결과 오버레이)에 머묾.
// 결과를 닫았으면 끝난 방(되돌리기 요청 중)도 대기실로 보냄.
export function mpScreenFor(room: MpRoom | null, resultOpen: boolean): 'home' | 'lobby' | 'mpgame' {
  if (!room || room.status === 'abandoned') return 'home';
  if (resultOpen || room.status === 'playing') return 'mpgame';
  return 'lobby';
}

/** 파생: 내 좌석 / 활성 플레이어 / 내 차례 여부. */
export function selectMySeat(s: MpState): number | null {
  const me = s.players.find((p) => p.userId === s.myUserId);
  return me ? me.seat : null;
}
export function selectActivePlayer(s: MpState): MpPlayer | null {
  if (!s.room || s.room.currentSeat === null) return null;
  return s.players.find((p) => p.seat === s.room!.currentSeat) ?? null;
}

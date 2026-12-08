// 서버 권위 멀티플레이 상태(읽기 전용 모델 + RPC 래퍼 + Realtime 구독).
// 모든 변경은 Supabase RPC 경유. Postgres Changes 로 방 멤버에게 동기화.

import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, ensureAnonSession } from '../lib/supabase';
import { CATEGORY_IDS, RULE_PRESETS } from '../core/rules';
import type { CategoryId, RulePresetId } from '../core/rules';
import { filledCount, grandTotal, isGameOver } from '../core/gameState';
import type { Scorecard } from '../core/gameState';
import { bucketKey, recordCompleted } from '../core/averageStats';
import { loadStats, saveStats, loadIncludeDefault } from './averageStorage';
import { appendCapped, sanitizeChatText } from '../lib/chat';
import type { ChatMessage } from '../lib/chat';
import { createHeldSync } from '../lib/heldSync';
import { loadNudgeText, sanitizeNudgeText } from '../lib/nudge';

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
  /** 방 옵션: 훈수 허용(#84). */
  kibitzAllowed: boolean;
  /** 방 옵션: 재촉 허용(#85). */
  nudgeAllowed: boolean;
}

/** 훈수 1건(#84): 상대 차례에 고른 칸. 한 사람당 최신 1개. */
export interface KibitzMark {
  userId: string;
  displayName: string;
  seat: number;
  round: number;
  category: CategoryId;
}

/** 고정 훈수 1건(#97): 상대 차례, 지금 굴림에서 남기라고 고른 주사위. 한 사람당 최신 1개. 표시만 하고 실제 보관과 무관. */
export interface KibitzHoldMark {
  userId: string;
  displayName: string;
  held: boolean[];
}

/** 받은 재촉(#85). key 가 바뀔 때마다 화면에 한 번 띄움. */
export interface NudgeShown {
  key: number;
  displayName: string;
  /** 보낸 사람이 정한 문구(#96, 정리됨). 문구가 없는 구버전 재촉은 '빨리!'. */
  text: string;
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
  /** 이번 차례에 온 훈수(#84). 차례가 바뀌면 비움. */
  kibitz: KibitzMark[];
  /** 상대 차례에 칸 훈수 보내기/취소(#84). */
  toggleKibitz: (cat: CategoryId) => void;
  /** 이번 굴림에 온 고정 훈수(#97). 다시 굴리거나 차례가 바뀌면 비움. */
  kibitzHold: KibitzHoldMark[];
  /** 상대 차례에 i 번 주사위 고정 훈수 넣기/빼기(#97). 굴린 뒤, 다시 굴릴 수 있을 때만. */
  toggleKibitzHold: (i: number) => void;
  /** 마지막으로 받은 재촉(#85). */
  lastNudge: NudgeShown | null;
  /** 재촉 보내기(#85). 보냈으면 true(쿨다운 중이거나 보낼 수 없으면 false). */
  sendNudge: () => boolean;
  /** 다음 재촉을 보낼 수 있는 시각(ms). */
  nudgeReadyAt: number;

  selectPlayer: (seat: number | null) => void;
  sendChat: (text: string) => void;
  createRoom: (
    name: string,
    helperAllowed: boolean,
    maxPlayers: number,
    rulePreset: RulePresetId,
    kibitzAllowed?: boolean,
    nudgeAllowed?: boolean,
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
    kibitzAllowed: !!r.kibitz_allowed,
    nudgeAllowed: !!r.nudge_allowed,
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
  // 훈수(#84)는 그 차례에만 유효 → 차례(좌석, 라운드)가 바뀌거나 게임이 끝나면 비움.
  if (get().kibitz.length && (!prev || prev.currentSeat !== next.currentSeat || prev.round !== next.round || next.status !== 'playing')) {
    set({ kibitz: [] });
  }
  // 고정 훈수(#97)는 그 굴림에만 유효 → 다시 굴리거나 차례가 바뀌거나 게임이 끝나면 비움.
  if (
    get().kibitzHold.length &&
    (!prev || prev.currentSeat !== next.currentSeat || prev.round !== next.round || prev.rollsUsed !== next.rollsUsed || next.status !== 'playing')
  ) {
    set({ kibitzHold: [] });
  }
  // 같은 굴림이면 내가 고른 보관이 서버 스냅샷보다 우선(#82).
  const room = heldSync.reconcile(next);
  set({ room });
  snapshotResult(get, set);
}

// 훈수, 재촉 받기(#84, #85). broadcast 는 채널 이름만 알면 누구나 보낼 수 있어서
// 방 멤버가 보낸 것만 받고, 이름은 메시지 대신 방 멤버 목록에서 가져옴.
function memberOf(get: () => MpState, userId: unknown): MpPlayer | undefined {
  return typeof userId === 'string' ? get().players.find((p) => p.userId === userId) : undefined;
}
function receiveKibitz(get: () => MpState, set: (p: Partial<MpState>) => void, payload: unknown) {
  const room = get().room;
  if (!room || !room.kibitzAllowed || room.status !== 'playing' || !payload || typeof payload !== 'object') return;
  const k = payload as { userId?: unknown; seat?: unknown; round?: unknown; category?: unknown };
  // 지금 차례에 대한 훈수만(늦게 온 이전 차례 메시지 무시), 차례인 사람은 훈수 못 함.
  if (k.seat !== room.currentSeat || k.round !== room.round) return;
  const sender = memberOf(get, k.userId);
  if (!sender || sender.seat === room.currentSeat) return;
  const category = k.category === null ? null : (CATEGORY_IDS as readonly unknown[]).includes(k.category) ? (k.category as CategoryId) : undefined;
  if (category === undefined) return;
  const others = get().kibitz.filter((m) => m.userId !== sender.userId);
  const mark = { userId: sender.userId, displayName: sender.displayName, seat: room.currentSeat, round: room.round, category };
  set({ kibitz: category ? [...others, mark as KibitzMark] : others });
}
/** 고정 훈수를 보내고 받을 수 있는 굴림인지(#97): 한 번 이상 굴렸고 다시 굴릴 수 있을 때. */
function kibitzHoldOpen(room: MpRoom): boolean {
  return room.kibitzAllowed && room.status === 'playing' && room.currentSeat !== null && room.dice.length === 5 && room.rollsUsed >= 1 && room.rollsUsed <= 2;
}
function receiveKibitzHold(get: () => MpState, set: (p: Partial<MpState>) => void, payload: unknown) {
  const room = get().room;
  if (!room || !kibitzHoldOpen(room) || !payload || typeof payload !== 'object') return;
  const k = payload as { userId?: unknown; seat?: unknown; round?: unknown; roll?: unknown; held?: unknown };
  // 지금 차례의 지금 굴림에 대한 것만(늦게 온 이전 굴림 메시지 무시), 차례인 사람은 훈수 못 함.
  if (k.seat !== room.currentSeat || k.round !== room.round || k.roll !== room.rollsUsed) return;
  const sender = memberOf(get, k.userId);
  if (!sender || sender.seat === room.currentSeat) return;
  if (!Array.isArray(k.held) || k.held.length !== 5 || !k.held.every((h) => typeof h === 'boolean')) return;
  const held = k.held as boolean[];
  const others = get().kibitzHold.filter((m) => m.userId !== sender.userId);
  set({ kibitzHold: held.some(Boolean) ? [...others, { userId: sender.userId, displayName: sender.displayName, held: [...held] }] : others });
}
// 같은 사람이 쿨다운 안에 또 보낸 재촉은 무시(수정된 클라이언트의 연타 방지). 방을 바꾸면 비움.
const nudgeLastFrom = new Map<string, number>();
function receiveNudge(get: () => MpState, set: (p: Partial<MpState>) => void, payload: unknown) {
  const room = get().room;
  if (!room || !room.nudgeAllowed || room.status !== 'playing' || !payload || typeof payload !== 'object') return;
  const sender = memberOf(get, (payload as { userId?: unknown }).userId);
  if (!sender) return;
  const now = Date.now();
  const last = nudgeLastFrom.get(sender.userId);
  if (last !== undefined && now - last < NUDGE_COOLDOWN_MS) return;
  nudgeLastFrom.set(sender.userId, now);
  // 문구는 받는 쪽에서도 다시 정리(#96). 문구가 없는 구버전 재촉은 '빨리!'
  const text = sanitizeNudgeText((payload as { text?: unknown }).text);
  set({ lastNudge: { key: (get().lastNudge?.key ?? 0) + 1, displayName: sender.displayName, text } });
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
  kibitz: [],
  kibitzHold: [],
  lastNudge: null,
  nudgeReadyAt: 0,

  // 훈수(#84): 상대 차례에 칸을 고르면 그 칸, 같은 칸을 다시 고르면 취소(null). 내 메시지도 self:true 로 되돌아와 표시됨.
  toggleKibitz: (cat) => {
    const { room, channel, myUserId, players, kibitz } = get();
    if (!room || !channel || !myUserId || !room.kibitzAllowed || room.status !== 'playing' || room.currentSeat === null) return;
    const me = players.find((p) => p.userId === myUserId);
    if (!me || me.seat === room.currentSeat) return; // 내 차례엔 훈수 없음
    const mine = kibitz.find((k) => k.userId === myUserId);
    const category = mine?.category === cat ? null : cat;
    const payload = { userId: myUserId, displayName: me.displayName, seat: room.currentSeat, round: room.round, category, ts: Date.now() };
    void channel.send({ type: 'broadcast', event: 'kibitz', payload });
  },

  // 고정 훈수(#97): 내 고정 훈수에서 i 번 주사위를 넣거나 빼서 통째로 보냄(모두 빼면 취소). 실제 보관(set_held)과 무관.
  // 내 메시지도 self:true 로 되돌아와 표시됨.
  toggleKibitzHold: (i) => {
    const { room, channel, myUserId, players, kibitzHold } = get();
    if (!room || !channel || !myUserId || !kibitzHoldOpen(room) || i < 0 || i > 4) return;
    const me = players.find((p) => p.userId === myUserId);
    if (!me || me.seat === room.currentSeat) return; // 내 차례엔 훈수 없음
    const held = [...(kibitzHold.find((k) => k.userId === myUserId)?.held ?? [false, false, false, false, false])];
    held[i] = !held[i];
    const payload = { userId: myUserId, displayName: me.displayName, seat: room.currentSeat, round: room.round, roll: room.rollsUsed, held, ts: Date.now() };
    void channel.send({ type: 'broadcast', event: 'kibitz_hold', payload });
  },

  // 재촉(#85): 상대 차례에만, 보낸 뒤 NUDGE_COOLDOWN_MS 동안은 다시 못 보냄.
  sendNudge: () => {
    const { room, channel, myUserId, players, nudgeReadyAt } = get();
    if (!room || !channel || !myUserId || !room.nudgeAllowed || room.status !== 'playing' || room.currentSeat === null) return false;
    const me = players.find((p) => p.userId === myUserId);
    if (!me || me.seat === room.currentSeat) return false;
    const now = Date.now();
    if (now < nudgeReadyAt) return false;
    set({ nudgeReadyAt: now + NUDGE_COOLDOWN_MS });
    // 내가 정한 문구(#96, 기기에 저장). 정하지 않았으면 '빨리!'
    const payload = { userId: myUserId, displayName: me.displayName, toSeat: room.currentSeat, text: sanitizeNudgeText(loadNudgeText()), ts: now };
    void channel.send({ type: 'broadcast', event: 'nudge', payload });
    return true;
  },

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

  createRoom: async (name, helperAllowed, maxPlayers, rulePreset, kibitzAllowed = true, nudgeAllowed = true) => {
    set({ busy: true, error: null });
    try {
      const uid = await ensureAnonSession();
      set({ myUserId: uid });
      const { data, error } = await supabase.rpc('create_room', {
        p_display_name: name,
        p_helper_allowed: helperAllowed,
        p_max_players: maxPlayers,
        p_rule_preset: rulePreset,
        p_kibitz_allowed: kibitzAllowed, // 훈수 허용(#84)
        p_nudge_allowed: nudgeAllowed, // 재촉 허용(#85)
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
      kibitz: [],
      kibitzHold: [],
      lastNudge: null,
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
    set({ messages: [], resultOpen: false, result: null, kibitz: [], kibitzHold: [], lastNudge: null, nudgeReadyAt: 0 });
    nudgeLastFrom.clear();
    const ch = supabase
      // self:true → 내가 보낸 메시지도 echo 되어 동일 경로로 표시(데스크톱과 형식 동일).
      .channel(`room:${roomId}`, { config: { broadcast: { self: true } } })
      .on('broadcast', { event: 'chat' }, ({ payload }) => {
        set((s) => ({ messages: appendCapped(s.messages, payload as ChatMessage) }));
      })
      // 훈수(#84), 재촉(#85): 채팅과 같은 채널, 트레이와 같은 이벤트 이름과 payload.
      .on('broadcast', { event: 'kibitz' }, ({ payload }) => receiveKibitz(get, set, payload))
      .on('broadcast', { event: 'kibitz_hold' }, ({ payload }) => receiveKibitzHold(get, set, payload)) // 고정 훈수(#97)
      .on('broadcast', { event: 'nudge' }, ({ payload }) => receiveNudge(get, set, payload))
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

/** 재촉 쿨다운(#85): 보내는 쪽, 받는 쪽(같은 사람) 모두. */
export const NUDGE_COOLDOWN_MS = 5000;

/** 칸별 훈수한 사람 이름(#84). */
export function kibitzByCategory(marks: KibitzMark[]): Partial<Record<CategoryId, string[]>> {
  const out: Partial<Record<CategoryId, string[]>> = {};
  for (const m of marks) (out[m.category] ??= []).push(m.displayName);
  return out;
}

/** 주사위별 고정 훈수한 사람 이름(#97). 0~4 번 주사위 순서. */
export function kibitzHoldByDie(marks: KibitzHoldMark[]): string[][] {
  return [0, 1, 2, 3, 4].map((i) => marks.filter((m) => m.held[i]).map((m) => m.displayName));
}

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

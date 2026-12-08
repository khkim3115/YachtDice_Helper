// 모드 무관 보드 어댑터: 솔로(gameStore) / 멀티(multiplayerStore)를 동일한 shape 로 제공.
// 기존 컴포넌트(DiceTray·Scorecard·HelperPanel)는 useGameStore 대신 useBoard 만 본다.

import type { CategoryId, RuleConfig, RulePresetId } from '../core/rules';
import { ROLLS_PER_TURN, RULE_PRESETS } from '../core/rules';
import type { Scorecard } from '../core/gameState';
import { createScorecard, isGameOver } from '../core/gameState';
import { isFiveOfAKind } from '../core/scoring';
import { useAppStore } from './appStore';
import type { TableStatus } from './gameStore';
import { useGameStore } from './gameStore';
import { kibitzByCategory, kibitzHoldByDie, useMultiplayerStore } from './multiplayerStore';

const PLACEHOLDER_DICE = [1, 2, 3, 4, 5];
const PLACEHOLDER_HELD = [false, false, false, false, false];

export interface BoardView {
  card: Scorecard;
  dice: number[];
  held: boolean[];
  rollsUsed: number;
  rules: RuleConfig;
  /** 현재 보드의 룰 프리셋(헬퍼 테이블 일치 확인용). */
  rulePreset: RulePresetId;
  canRoll: boolean;
  canReroll: boolean;
  /** 보드 상호작용 불가(솔로: 게임 종료 / 멀티: 게임 종료). */
  gameOver: boolean;
  /** 내 차례가 아니라 조작 불가(관전). 솔로는 항상 false. */
  readOnly: boolean;
  helperEnabled: boolean;
  showProbabilities: boolean;
  highlightSuggestion: boolean;
  tableStatus: TableStatus;
  /**
   * 요트의 달인 발동 중(추가 룰): 요트(50) 기록 후 또 5개 같은 눈이 나온 상태.
   * 이때 빈 칸 아무 곳이나 클릭하면 그 칸에 보너스 점수를 적는다.
   */
  yachtMasterActive: boolean;
  roll: () => void;
  toggleHold: (i: number) => void;
  assign: (cat: CategoryId) => void;
  /** 되돌리기(솔로 전용). 멀티에서는 null → 버튼 미표시. */
  undo: (() => void) | null;
  /** 되돌리기 가능 여부(멀티는 항상 false). */
  canUndo: boolean;
  /** 칸별 훈수한 사람 이름(#84, 멀티 전용 — 솔로는 빈 객체). */
  kibitz: Partial<Record<CategoryId, string[]>>;
  /** 지금 칸을 눌러 훈수할 수 있는지(훈수 허용 방, 상대 차례). 이때 칸 클릭 = 훈수. */
  kibitzMode: boolean;
  /** 훈수 보내기/취소. 솔로는 null. */
  onKibitz: ((cat: CategoryId) => void) | null;
  /** 주사위별 고정 훈수한 사람 이름(#97, 0~4 번). 솔로는 모두 빈 배열. 표시만 함. */
  kibitzHold: string[][];
  /** 지금 주사위를 눌러 고정 훈수할 수 있는지(훈수 허용 방, 상대 차례, 굴린 뒤 다시 굴릴 수 있을 때). */
  kibitzHoldMode: boolean;
  /** 고정 훈수 넣기/빼기. 솔로는 null. */
  onKibitzHold: ((i: number) => void) | null;
}

const NO_KIBITZ_HOLD: string[][] = [[], [], [], [], []];

export function useBoard(): BoardView {
  const screen = useAppStore((s) => s.screen);

  // 디스플레이 설정은 두 모드 공통으로 솔로 설정을 따른다.
  const settings = useGameStore((s) => s.settings);
  const tables = useGameStore((s) => s.tables); // 프리셋별 헬퍼 테이블(#78), 보드 프리셋 것을 씀

  // 솔로 슬라이스
  const soloCard = useGameStore((s) => s.card);
  const soloDice = useGameStore((s) => s.dice);
  const soloHeld = useGameStore((s) => s.held);
  const soloRollsUsed = useGameStore((s) => s.rollsUsed);
  const soloRules = useGameStore((s) => s.rules);
  const soloRulePreset = useGameStore((s) => s.rulePreset);
  const soloRoll = useGameStore((s) => s.roll);
  const soloToggleHold = useGameStore((s) => s.toggleHold);
  const soloAssign = useGameStore((s) => s.assign);
  const soloUndo = useGameStore((s) => s.undo);
  const soloCanRoll = useGameStore((s) => s.canRoll());
  const soloCanReroll = useGameStore((s) => s.canReroll());
  const soloCanUndo = useGameStore((s) => s.canUndo());
  const soloGameOver = useGameStore((s) => s.gameOver());

  // 멀티 슬라이스
  const mpRoom = useMultiplayerStore((s) => s.room);
  const mpPlayers = useMultiplayerStore((s) => s.players);
  const mpMyUserId = useMultiplayerStore((s) => s.myUserId);
  const mpRoll = useMultiplayerStore((s) => s.rollDice);
  const mpToggleHeld = useMultiplayerStore((s) => s.toggleHeld);
  const mpAssign = useMultiplayerStore((s) => s.assignCategory);
  const mpKibitz = useMultiplayerStore((s) => s.kibitz);
  const mpToggleKibitz = useMultiplayerStore((s) => s.toggleKibitz);
  const mpKibitzHold = useMultiplayerStore((s) => s.kibitzHold);
  const mpToggleKibitzHold = useMultiplayerStore((s) => s.toggleKibitzHold);

  if (screen === 'mpgame' && mpRoom) {
    const me = mpPlayers.find((p) => p.userId === mpMyUserId);
    const mySeat = me ? me.seat : null;
    const active =
      mpRoom.currentSeat === null
        ? null
        : mpPlayers.find((p) => p.seat === mpRoom.currentSeat) ?? null;
    const isMyTurn = mpRoom.status === 'playing' && mpRoom.currentSeat === mySeat && mySeat !== null;
    const finished = mpRoom.status !== 'playing';
    const dice = mpRoom.dice.length === 5 ? mpRoom.dice : PLACEHOLDER_DICE;
    const held = mpRoom.held.length === 5 ? mpRoom.held : PLACEHOLDER_HELD;
    const mpRules = RULE_PRESETS[mpRoom.rulePreset].config;
    const activeCard = active?.scorecard ?? createScorecard();
    // 요트의 달인(내 차례 한정): 활성 카드의 요트가 50 + 최종 주사위가 5개 같은 눈.
    const mpYachtMasterActive =
      mpRules.multiYachtBonus &&
      isMyTurn &&
      mpRoom.rollsUsed > 0 &&
      activeCard.scores.yacht === mpRules.yachtScore &&
      isFiveOfAKind(dice);

    return {
      card: activeCard,
      dice,
      held,
      rollsUsed: mpRoom.rollsUsed,
      rules: mpRules,
      rulePreset: mpRoom.rulePreset,
      canRoll: isMyTurn && mpRoom.rollsUsed < ROLLS_PER_TURN,
      canReroll: isMyTurn && mpRoom.rollsUsed > 0 && mpRoom.rollsUsed < ROLLS_PER_TURN,
      gameOver: finished,
      readOnly: !isMyTurn,
      // 추가 룰 방은 서버가 helper_allowed=false 를 강제하지만, 방어적으로 프리셋도 함께 확인.
      helperEnabled: mpRoom.helperAllowed && isMyTurn && RULE_PRESETS[mpRoom.rulePreset].helperSupported,
      showProbabilities: settings.showProbabilities,
      highlightSuggestion: settings.highlightSuggestion,
      tableStatus: tables[mpRoom.rulePreset].status,
      yachtMasterActive: mpYachtMasterActive,
      roll: () => {
        void mpRoll();
      },
      // 렌더 시점 held 가 아니라 스토어의 현재 보관 기준으로 토글(연타 시 낡은 값 방지, #82).
      toggleHold: (i) => mpToggleHeld(i),
      assign: (cat) => {
        void mpAssign(cat);
      },
      undo: null,
      canUndo: false,
      kibitz: kibitzByCategory(mpKibitz),
      // 훈수 허용 방에서 다른 사람 차례(관전 아님, 방 멤버)일 때만.
      kibitzMode: mpRoom.kibitzAllowed && mpRoom.status === 'playing' && mySeat !== null && !isMyTurn,
      onKibitz: mpToggleKibitz,
      kibitzHold: kibitzHoldByDie(mpKibitzHold),
      kibitzHoldMode:
        mpRoom.kibitzAllowed &&
        mpRoom.status === 'playing' &&
        mySeat !== null &&
        !isMyTurn &&
        mpRoom.dice.length === 5 &&
        mpRoom.rollsUsed >= 1 &&
        mpRoom.rollsUsed < ROLLS_PER_TURN,
      onKibitzHold: mpToggleKibitzHold,
    };
  }

  // 솔로(기본)
  const helperSupported = RULE_PRESETS[soloRulePreset].helperSupported;
  const yachtMasterActive =
    soloRules.multiYachtBonus &&
    soloRollsUsed > 0 &&
    soloCard.scores.yacht === soloRules.yachtScore &&
    isFiveOfAKind(soloDice);

  return {
    card: soloCard,
    dice: soloDice,
    held: soloHeld,
    rollsUsed: soloRollsUsed,
    rules: soloRules,
    rulePreset: soloRulePreset,
    canRoll: soloCanRoll,
    canReroll: soloCanReroll,
    gameOver: soloGameOver || isGameOver(soloCard),
    readOnly: false,
    // 추가 룰(헬퍼 미지원)에서는 헬퍼 UI 전체를 끈다.
    helperEnabled: settings.helperEnabled && helperSupported,
    showProbabilities: settings.showProbabilities,
    highlightSuggestion: settings.highlightSuggestion,
    tableStatus: tables[soloRulePreset].status,
    yachtMasterActive,
    roll: soloRoll,
    toggleHold: soloToggleHold,
    assign: soloAssign,
    undo: soloUndo,
    canUndo: soloCanUndo,
    kibitz: {},
    kibitzMode: false,
    onKibitz: null,
    kibitzHold: NO_KIBITZ_HOLD,
    kibitzHoldMode: false,
    onKibitzHold: null,
  };
}

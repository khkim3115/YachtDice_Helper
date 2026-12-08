import { useMemo } from 'react';
import { ROLLS_PER_TURN } from '../core/rules';
import { isGameOver } from '../core/gameState';
import type { Advice } from '../engine/advisor';
import { useGameStore } from './gameStore';
import { useBoard } from './useBoard';

/** 현재 보드(솔로/멀티)에 대한 헬퍼 조언(메모이즈). 헬퍼 OFF·테이블 미로드·미굴림 시 null. */
export function useAdvice(): Advice | null {
  const board = useBoard();
  const { helperEnabled, tableStatus, rollsUsed, gameOver, card, dice, rulePreset } = board;
  // 보드 프리셋(솔로 규칙 또는 방 규칙)의 테이블만 씀(#78). 다른 프리셋 테이블로 조언할 일이 없음.
  const advisor = useGameStore((s) => s.tables[rulePreset].advisor);

  return useMemo(() => {
    if (!helperEnabled || tableStatus !== 'ready' || !advisor) return null;
    if (rollsUsed === 0 || gameOver || isGameOver(card)) return null;
    return advisor.advise(card, dice, ROLLS_PER_TURN - rollsUsed);
  }, [advisor, tableStatus, helperEnabled, rollsUsed, gameOver, card, dice]);
}

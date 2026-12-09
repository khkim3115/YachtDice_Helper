import { describe, expect, it } from 'vitest';
import { ADDITIONAL_RULES, DEFAULT_RULES } from './rules';
import {
  createScorecard,
  recordScore,
  recordMasterYachtBonus,
  yachtFiftyOf,
  lowerAliveOf,
  yachtMasterReady,
} from './gameState';

const R = ADDITIONAL_RULES;

describe('yachtFiftyOf', () => {
  it('요트 50 기록 시 true', () => {
    expect(yachtFiftyOf(recordScore(createScorecard(), 'yacht', 50), R)).toBe(true);
  });
  it('요트 0 덤프/미기록 시 false', () => {
    expect(yachtFiftyOf(recordScore(createScorecard(), 'yacht', 0), R)).toBe(false);
    expect(yachtFiftyOf(createScorecard(), R)).toBe(false);
  });
});

describe('lowerAliveOf', () => {
  it('빈 카드는 alive', () => {
    expect(lowerAliveOf(createScorecard(), R)).toBe(true);
  });
  it('하단4종 실제(>0)는 alive 유지', () => {
    const c = recordScore(createScorecard(), 'fourKind', 20);
    expect(lowerAliveOf(c, R)).toBe(true);
  });
  it('하단4종 0-덤프는 dead', () => {
    const c = recordScore(createScorecard(), 'smallStraight', 0);
    expect(lowerAliveOf(c, R)).toBe(false);
  });
  it('하단4종 마스터 칸 점유는 dead', () => {
    const c = recordMasterYachtBonus(createScorecard(), 'largeStraight');
    expect(lowerAliveOf(c, R)).toBe(false);
  });
});

// 요트의 달인 발동 조건(#114, 작은 창 모드 멀티 미리보기가 씀)
describe('yachtMasterReady', () => {
  const y50 = recordScore(createScorecard(), 'yacht', 50);
  it('추가 룰 + 요트 50 + 5개 같은 눈이면 true', () => {
    expect(yachtMasterReady(y50, [4, 4, 4, 4, 4], R)).toBe(true);
  });
  it('기본 룰이면 false', () => {
    expect(yachtMasterReady(y50, [4, 4, 4, 4, 4], DEFAULT_RULES)).toBe(false);
  });
  it('요트를 0 으로 버렸거나 아직 안 적었으면 false', () => {
    expect(yachtMasterReady(recordScore(createScorecard(), 'yacht', 0), [4, 4, 4, 4, 4], R)).toBe(false);
    expect(yachtMasterReady(createScorecard(), [4, 4, 4, 4, 4], R)).toBe(false);
  });
  it('5개가 다 같지 않으면 false', () => {
    expect(yachtMasterReady(y50, [4, 4, 4, 4, 5], R)).toBe(false);
  });
});

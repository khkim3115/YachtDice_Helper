// 웹 자동 업데이트 판단(#113): 게임 중이 아닐 때만, 사용자 눈앞에서 갑자기 새로고침하지 않게.
import { describe, expect, it } from 'vitest';
import { enteredSafe, isSafeToReload, resumeScreen, shouldAutoApply, soloInProgress } from './autoUpdate';

const base = { screen: 'home' as const, soloActive: false, inRoom: false, holds: 0 };

describe('soloInProgress', () => {
  const s = { started: true, over: false, resultOpen: false, screen: 'solo' as const };
  it('시작 전이면 아님', () => {
    expect(soloInProgress({ ...s, started: false })).toBe(false);
  });
  it('하는 중이면 어느 화면이든 진행 중', () => {
    expect(soloInProgress(s)).toBe(true);
    expect(soloInProgress({ ...s, screen: 'home' })).toBe(true);
  });
  it('끝났어도 결과 창이 열려 있으면 진행 중(리더보드 등록)', () => {
    expect(soloInProgress({ ...s, over: true, resultOpen: true, screen: 'solo' })).toBe(true);
  });
  it('끝난 점수판을 솔로 화면에서 보고 있으면 진행 중', () => {
    expect(soloInProgress({ ...s, over: true, resultOpen: false, screen: 'solo' })).toBe(true);
  });
  it('끝난 게임을 두고 다른 화면으로 나가면 아님', () => {
    expect(soloInProgress({ ...s, over: true, resultOpen: false, screen: 'home' })).toBe(false);
  });
});

describe('isSafeToReload', () => {
  it('홈, 리더보드는 안전', () => {
    expect(isSafeToReload(base)).toBe(true);
    expect(isSafeToReload({ ...base, screen: 'leaderboard' })).toBe(true);
  });
  it('솔로 화면은 진행 중인 게임이 없을 때만 안전', () => {
    expect(isSafeToReload({ ...base, screen: 'solo' })).toBe(true);
    expect(isSafeToReload({ ...base, screen: 'solo', soloActive: true })).toBe(false);
  });
  it('솔로 게임 진행 중이면 홈, 리더보드에 나가 있어도 안전하지 않음(돌아가 이어 할 수 있음)', () => {
    expect(isSafeToReload({ ...base, soloActive: true })).toBe(false);
    expect(isSafeToReload({ ...base, screen: 'leaderboard', soloActive: true })).toBe(false);
  });
  it('멀티 대기실, 게임은 늘 안전하지 않음', () => {
    expect(isSafeToReload({ ...base, screen: 'lobby' })).toBe(false);
    expect(isSafeToReload({ ...base, screen: 'mpgame' })).toBe(false);
  });
  it('방에 들어가 있으면 홈이어도 안전하지 않음', () => {
    expect(isSafeToReload({ ...base, inRoom: true })).toBe(false);
  });
  it('보류(의견 보내기 입력 중 등)가 있으면 안전하지 않음', () => {
    expect(isSafeToReload({ ...base, holds: 1 })).toBe(false);
  });
});

describe('enteredSafe', () => {
  it('처음 판단(이전 없음)은 들어온 순간이 아님', () => {
    expect(enteredSafe(null, { safe: true, screen: 'home' })).toBe(false);
  });
  it('안전하지 않다가 안전해지면(새 게임, 방 나가기) 들어온 순간', () => {
    expect(enteredSafe({ safe: false, screen: 'solo' }, { safe: true, screen: 'solo' })).toBe(true);
    expect(enteredSafe({ safe: false, screen: 'mpgame' }, { safe: true, screen: 'home' })).toBe(true);
  });
  it('안전한 채로 화면을 옮기면 들어온 순간', () => {
    expect(enteredSafe({ safe: true, screen: 'home' }, { safe: true, screen: 'solo' })).toBe(true);
  });
  it('안전한 채로 같은 화면이면 아님, 안전하지 않으면 아님', () => {
    expect(enteredSafe({ safe: true, screen: 'home' }, { safe: true, screen: 'home' })).toBe(false);
    expect(enteredSafe({ safe: true, screen: 'solo' }, { safe: false, screen: 'solo' })).toBe(false);
  });
});

describe('shouldAutoApply', () => {
  const on = { needRefresh: true, safe: true, hidden: false, entered: false };
  it('새 버전이 없으면 안 함', () => {
    expect(shouldAutoApply({ ...on, needRefresh: false, hidden: true })).toBe(false);
  });
  it('안전하지 않으면 숨겨져 있어도 안 함', () => {
    expect(shouldAutoApply({ ...on, safe: false, hidden: true })).toBe(false);
  });
  it('안전하고 창이 숨겨졌으면 적용', () => {
    expect(shouldAutoApply({ ...on, hidden: true })).toBe(true);
  });
  it('안전한 상태로 막 들어왔으면 적용', () => {
    expect(shouldAutoApply({ ...on, entered: true })).toBe(true);
  });
  it('보이는 채로 가만히 있으면 안 함(버튼만)', () => {
    expect(shouldAutoApply(on)).toBe(false);
  });
});

describe('resumeScreen', () => {
  it('업데이트 전에 있던 안전한 화면으로 돌아감', () => {
    expect(resumeScreen('solo')).toBe('solo');
    expect(resumeScreen('leaderboard')).toBe('leaderboard');
    expect(resumeScreen('home')).toBe('home');
  });
  it('없거나 멀티 화면, 모르는 값이면 null', () => {
    expect(resumeScreen(null)).toBe(null);
    expect(resumeScreen('mpgame')).toBe(null);
    expect(resumeScreen('lobby')).toBe(null);
    expect(resumeScreen('weird')).toBe(null);
  });
});

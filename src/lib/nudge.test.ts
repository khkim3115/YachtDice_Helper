// 재촉 문구 정리 규칙(#96). 트레이 popup.html 의 sanitizeNudgeText 와 같은 규칙.
import { describe, expect, it } from 'vitest';
import { NUDGE_DEFAULT_TEXT, NUDGE_TEXT_MAX, sanitizeNudgeText } from './nudge';

describe('sanitizeNudgeText (#96)', () => {
  it('비었거나 공백만 있거나 문자열이 아니면 기본 문구', () => {
    for (const v of ['', '   ', '\n\t', undefined, null, 3, {}]) expect(sanitizeNudgeText(v)).toBe(NUDGE_DEFAULT_TEXT);
    expect(NUDGE_DEFAULT_TEXT).toBe('빨리!');
  });
  it('앞뒤 공백을 지우고 줄바꿈, 탭, 연속 공백은 공백 하나로', () => {
    expect(sanitizeNudgeText('  빨리\n 좀\t\t해  ')).toBe('빨리 좀 해');
  });
  it(`${NUDGE_TEXT_MAX}자까지만(이모지도 한 글자)`, () => {
    expect(sanitizeNudgeText('가'.repeat(25))).toBe('가'.repeat(NUDGE_TEXT_MAX));
    expect(sanitizeNudgeText('😀'.repeat(25))).toBe('😀'.repeat(NUDGE_TEXT_MAX));
  });
  it('보통 문구는 그대로', () => {
    expect(sanitizeNudgeText('얼른 굴려 🎲')).toBe('얼른 굴려 🎲');
  });
});

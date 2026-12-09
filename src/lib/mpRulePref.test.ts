// 방 만들기 룰 기억(#114): 마지막으로 만든 방의 룰로 시작.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadMpRulePreset, saveMpRulePreset } from './mpRulePref';

describe('방 만들기 룰 기억', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, String(v)),
      removeItem: (k: string) => void mem.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('저장한 적 없으면 기본 룰', () => {
    expect(loadMpRulePreset()).toBe('default');
  });

  it('저장한 룰로 시작(트레이와 같은 키 yd_mp_rule)', () => {
    saveMpRulePreset('additional');
    expect(mem.get('yd_mp_rule')).toBe('additional');
    expect(loadMpRulePreset()).toBe('additional');
    saveMpRulePreset('default');
    expect(loadMpRulePreset()).toBe('default');
  });

  it('모르는 값이면 기본 룰', () => {
    mem.set('yd_mp_rule', 'weird');
    expect(loadMpRulePreset()).toBe('default');
  });

  it('localStorage 를 못 쓰면 기본 룰, 저장은 조용히 넘어감', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(loadMpRulePreset()).toBe('default');
    expect(() => saveMpRulePreset('additional')).not.toThrow();
  });
});

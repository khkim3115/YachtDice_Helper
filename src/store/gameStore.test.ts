import { beforeEach, describe, expect, it, vi } from 'vitest';

// 헬퍼 테이블 로드(#78): 테이블은 규칙 프리셋별로 따로 보관. 솔로 규칙과 다른 방 규칙 테이블도 받을 수 있어야 함.
// 브라우저 전역(localStorage, document)은 가짜로, 테이블 다운로드는 테스트가 끝낼 때까지 대기하는 가짜로 바꿈.
const h = vi.hoisted(() => {
  const mem = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  g.localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  };
  g.document = { documentElement: { dataset: {} } };
  mem.set('yd_rule_preset', 'additional'); // 솔로 규칙을 '추가 룰'로 둔 사용자
  const loads: { url: string; resolve: (v: Float32Array) => void }[] = [];
  return { loads };
});

vi.mock('../engine/valueTable', () => ({
  loadValueTable: (url: string) => new Promise<Float32Array>((resolve) => h.loads.push({ url, resolve })),
}));
vi.mock('../engine/advisor', () => ({
  createAdvisor: (V: Float32Array, rules: unknown) => ({ V, rules, advise: () => null }),
}));

import { RULE_PRESETS } from '../core/rules';
import type { RulePresetId } from '../core/rules';
import { useGameStore } from './gameStore';

const s = () => useGameStore.getState();
const flush = () => new Promise((r) => setTimeout(r, 0));
const presetOf = (url: string): RulePresetId => (url.endsWith('V.additional.bin') ? 'additional' : 'default');
const pending = () => h.loads.map((l) => presetOf(l.url));
/** 대기 중인 다운로드 하나를 끝냄. */
async function finish(preset: RulePresetId) {
  const i = h.loads.findIndex((l) => presetOf(l.url) === preset);
  const [l] = h.loads.splice(i, 1);
  l.resolve(new Float32Array(1));
  await flush();
}
/** 테이블을 만든 규칙(가짜 advisor 가 받은 rules). */
const rulesOf = (preset: RulePresetId) => (s().tables[preset].advisor as unknown as { rules: unknown } | null)?.rules;

beforeEach(() => {
  h.loads.length = 0;
  useGameStore.setState({
    rulePreset: 'additional',
    rules: RULE_PRESETS.additional.config,
    settings: { helperEnabled: false, showProbabilities: true, highlightSuggestion: true },
    tables: { default: { status: 'idle', advisor: null }, additional: { status: 'idle', advisor: null } },
  });
});

describe('헬퍼 테이블 프리셋별 로드 (#78)', () => {
  it('솔로 규칙이 추가 룰이어도 방 규칙(기본 룰) 테이블을 기본 룰로 만듦', async () => {
    void s().loadTable('default');
    expect(pending()).toEqual(['default']);
    await finish('default');
    expect(s().tables.default.status).toBe('ready');
    expect(rulesOf('default')).toBe(RULE_PRESETS.default.config);
    expect(s().tables.additional.status).toBe('idle');
  });

  it('기본 룰 테이블이 준비돼 있어도 솔로(추가 룰) 테이블은 따로 받음', async () => {
    void s().loadTable('default');
    await finish('default');
    void s().loadTable(); // 솔로 화면(App)은 프리셋 없이 부름 → 솔로 규칙
    expect(pending()).toEqual(['additional']);
    await finish('additional');
    expect(rulesOf('additional')).toBe(RULE_PRESETS.additional.config);
    expect(rulesOf('default')).toBe(RULE_PRESETS.default.config);
  });

  it('규칙을 바꿨다가 돌아와도 받은 테이블은 다시 받지 않음', async () => {
    s().setRulePreset('default');
    void s().loadTable();
    await finish('default');
    s().setRulePreset('additional');
    s().setRulePreset('default');
    void s().loadTable();
    expect(pending()).toEqual([]);
    expect(s().tables.default.status).toBe('ready');
  });

  it('받는 중 규칙을 바꿔도 늦게 끝난 테이블이 다른 규칙 자리에 들어가지 않음', async () => {
    void s().loadTable(); // 추가 룰 받는 중
    s().setRulePreset('default');
    void s().loadTable();
    await finish('default');
    await finish('additional'); // 이전 규칙 테이블이 늦게 끝남
    expect(s().rulePreset).toBe('default');
    expect(rulesOf('default')).toBe(RULE_PRESETS.default.config);
    expect(rulesOf('additional')).toBe(RULE_PRESETS.additional.config);
  });

  it('같은 규칙 테이블을 받는 중이면 다시 받지 않음', () => {
    void s().loadTable('default');
    void s().loadTable('default');
    expect(pending()).toEqual(['default']);
  });

  it('헬퍼를 켜면 지금 규칙 테이블이 없을 때만 받음', async () => {
    void s().loadTable('default'); // 다른 규칙(방) 테이블이 받는 중이어도
    s().setSettings({ helperEnabled: true });
    expect(pending()).toEqual(['default', 'additional']);
  });
});

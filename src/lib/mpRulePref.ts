// 방 만들기 룰 기억(#114). 마지막으로 만든 방의 룰을 기기에 저장해 다음 방 만들기의 초기값으로 씀.
// 트레이 popup.html 도 같은 키(yd_mp_rule)와 규칙을 씀.
import type { RulePresetId } from '../core/rules';

const KEY = 'yd_mp_rule';

/** 저장한 룰. 없거나 모르는 값, 저장소를 못 쓰면 기본 룰. */
export function loadMpRulePreset(): RulePresetId {
  try {
    return localStorage.getItem(KEY) === 'additional' ? 'additional' : 'default';
  } catch {
    return 'default';
  }
}

/** 방을 만들 때 고른 룰 저장. 저장소를 못 쓰면 조용히 넘어감. */
export function saveMpRulePreset(preset: RulePresetId): void {
  try {
    localStorage.setItem(KEY, preset);
  } catch {
    // 저장 실패는 무시(다음에 기본 룰로 시작할 뿐).
  }
}

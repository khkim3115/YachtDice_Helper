// 방 룰 표시 칩(#114). 멀티 게임 중, 결과 화면에서 어떤 룰인지 늘 보이게 함. 설명은 title 로.
import { RULE_PRESETS } from '../core/rules';
import type { RulePresetId } from '../core/rules';

export function RuleTag({ preset }: { preset: RulePresetId }) {
  const p = RULE_PRESETS[preset];
  return (
    <span className={`rule-tag ${preset}`} title={p.desc}>
      {p.ko}
    </span>
  );
}

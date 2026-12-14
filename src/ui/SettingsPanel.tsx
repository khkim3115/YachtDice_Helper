import { RULE_PRESETS } from '../core/rules';
import type { RulePresetId } from '../core/rules';
import { averageOf, bucketKey, formatAverage } from '../core/averageStats';
import { useGameStore } from '../store/gameStore';
import { useUpdateStore } from '../store/updateStore';
import { LATEST_VERSION } from '../data/changelog';
import type { ReactNode } from 'react';
import { AvgItems } from './AvgItems';

const PRESET_ORDER: RulePresetId[] = ['default', 'additional'];

function Switch({
  on,
  onClick,
  disabled = false,
}: {
  on: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      className={`switch ${on ? 'on' : ''}`}
      onClick={disabled ? undefined : onClick}
      role="switch"
      aria-checked={on}
      aria-disabled={disabled}
      disabled={disabled}
    />
  );
}

// 버전과 새 버전 상태(#113). 상태는 PwaStatus 가 updateStore 에 채움.
function VersionRow() {
  const swActive = useUpdateStore((s) => s.swActive);
  const needRefresh = useUpdateStore((s) => s.needRefresh);
  const checking = useUpdateStore((s) => s.checking);
  const apply = useUpdateStore((s) => s.apply);
  const check = useUpdateStore((s) => s.check);
  let status: ReactNode;
  if (import.meta.env.DEV) status = <span>개발 모드(새 버전 확인 안 함)</span>;
  else if (!('serviceWorker' in navigator)) status = <span>이 브라우저는 자동 업데이트를 쓸 수 없어요</span>;
  else if (needRefresh)
    status = (
      <>
        <span className="ver-new">새 버전이 있어요</span>
        <button className="ghost-btn ver-btn" onClick={() => apply(false)}>
          업데이트
        </button>
      </>
    );
  else if (!swActive) status = <span>준비 중…</span>;
  else
    status = (
      <>
        <span>{checking ? '확인 중…' : '최신 버전'}</span>
        <button className="ghost-btn ver-btn" onClick={check} disabled={checking}>
          확인
        </button>
      </>
    );
  return (
    <div className="settings-version">
      <span className="ver-num" title={`빌드 ${__BUILD_ID__}`}>
        버전 v{LATEST_VERSION} <small>({__BUILD_ID__})</small>
      </span>
      <span className="ver-status">{status}</span>
    </div>
  );
}

const STATUS_TEXT: Record<string, string> = {
  idle: '대기',
  loading: '로딩 중…',
  ready: '준비됨',
  error: '오류 (V.bin 확인)',
};

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const settings = useGameStore((s) => s.settings);
  const setSettings = useGameStore((s) => s.setSettings);
  const tableStatus = useGameStore((s) => s.tables[s.rulePreset].status);
  const rulePreset = useGameStore((s) => s.rulePreset);
  const setRulePreset = useGameStore((s) => s.setRulePreset);
  const helperSupported = RULE_PRESETS[rulePreset].helperSupported;
  const includeInAverage = useGameStore((s) => s.includeInAverage);
  const setIncludeInAverage = useGameStore((s) => s.setIncludeInAverage);
  const avgStats = useGameStore((s) => s.avgStats);
  const resetAvgBucket = useGameStore((s) => s.resetAvgBucket);
  const bucket = avgStats[bucketKey('solo', rulePreset)];
  const avg = averageOf(bucket);

  return (
    <div className="settings" onClick={onClose}>
      <div className="settings-card" onClick={(e) => e.stopPropagation()}>
        <h3>설정</h3>

        <div className="setting-group">
          <div className="t-name">규칙</div>
          <div className="preset-seg" role="radiogroup" aria-label="규칙 선택">
            {PRESET_ORDER.map((id) => {
              const p = RULE_PRESETS[id];
              return (
                <button
                  key={id}
                  className={`preset-opt ${rulePreset === id ? 'active' : ''}`}
                  role="radio"
                  aria-checked={rulePreset === id}
                  onClick={() => setRulePreset(id)}
                >
                  {p.ko}
                </button>
              );
            })}
          </div>
          <div className="t-desc preset-desc">{RULE_PRESETS[rulePreset].desc}</div>
          {rulePreset !== 'default' && (
            <div className="preset-warn">⚠️ 규칙을 바꾸면 새 게임으로 시작합니다.</div>
          )}
        </div>

        <div className="toggle">
          <div className="tinfo">
            <div className="t-name">헬퍼 사용</div>
            <div className="t-desc">
              {helperSupported ? '최적의 수와 점수 확률을 표시' : '추가 룰에서는 헬퍼를 지원하지 않습니다'}
            </div>
          </div>
          <Switch
            on={settings.helperEnabled && helperSupported}
            disabled={!helperSupported}
            onClick={() => setSettings({ helperEnabled: !settings.helperEnabled })}
          />
        </div>

        <div className="toggle">
          <div className="tinfo">
            <div className="t-name">콤보 확률 표시</div>
            <div className="t-desc">요트·스트레이트 등 달성 확률</div>
          </div>
          <Switch
            on={settings.showProbabilities}
            onClick={() => setSettings({ showProbabilities: !settings.showProbabilities })}
          />
        </div>

        <div className="toggle">
          <div className="tinfo">
            <div className="t-name">추천 하이라이트</div>
            <div className="t-desc">추천 주사위·칸을 색으로 강조</div>
          </div>
          <Switch
            on={settings.highlightSuggestion}
            onClick={() => setSettings({ highlightSuggestion: !settings.highlightSuggestion })}
          />
        </div>

        <div className="toggle">
          <div className="tinfo">
            <div className="t-name">평균에 포함</div>
            <div className="t-desc">시작 시점 기준 적용 · 변경은 다음 게임부터</div>
          </div>
          <Switch on={includeInAverage} onClick={() => setIncludeInAverage(!includeInAverage)} />
        </div>

        <div className="setting-group avg-summary">
          <div className="t-name">내 평균 ({RULE_PRESETS[rulePreset].ko})</div>
          <div className="avg-line">
            {avg === null ? (
              '기록 없음'
            ) : (
              <AvgItems
                items={[
                  `평균 ${formatAverage(avg)}`,
                  `${bucket.count}판${bucket.partialCount ? ` (미완료 ${bucket.partialCount})` : ''}`,
                  `최고 ${bucket.best}`,
                ]}
              />
            )}
          </div>
          <button
            className="ghost-btn"
            disabled={bucket.count === 0}
            onClick={() => {
              if (window.confirm(`'${RULE_PRESETS[rulePreset].ko}' 평균 기록을 초기화할까요?`)) {
                resetAvgBucket('solo', rulePreset);
              }
            }}
          >
            통계 초기화
          </button>
        </div>

        {settings.helperEnabled && helperSupported && (
          <div className="settings-status">헬퍼 데이터: {STATUS_TEXT[tableStatus]}</div>
        )}

        <VersionRow />

        <button className="settings-close" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}

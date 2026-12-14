import { useState } from 'react';
import { RULE_PRESETS } from '../core/rules';
import type { RulePresetId } from '../core/rules';
import { isSupabaseConfigured } from '../lib/supabase';
import { loadMpRulePreset, saveMpRulePreset } from '../lib/mpRulePref';
import { averageOf, bucketKey, formatAverage } from '../core/averageStats';
import { useAppStore } from '../store/appStore';
import { useGameStore } from '../store/gameStore';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { DownloadCards } from './DownloadCards';
import { AvgItems } from './AvgItems';
import { Header } from './Header';

const MAX_OPTIONS = [2, 3, 4];
const PRESET_OPTIONS: RulePresetId[] = ['default', 'additional'];

export function Home() {
  const setScreen = useAppStore((s) => s.setScreen);
  const createRoom = useMultiplayerStore((s) => s.createRoom);
  const joinRoom = useMultiplayerStore((s) => s.joinRoom);
  const busy = useMultiplayerStore((s) => s.busy);
  const error = useMultiplayerStore((s) => s.error);
  const clearError = useMultiplayerStore((s) => s.clearError);
  const avgStats = useGameStore((s) => s.avgStats);
  const soloPreset = useGameStore((s) => s.rulePreset);
  const soloBucket = avgStats[bucketKey('solo', soloPreset)];
  const soloAvg = averageOf(soloBucket);

  const [name, setName] = useState(() => localStorage.getItem('yd_mp_name') ?? '');
  const [helperAllowed, setHelperAllowed] = useState(false);
  // 훈수(#84), 재촉(#85) 허용 — 기본 허용(리더보드, 평균에는 영향 없음).
  const [kibitzAllowed, setKibitzAllowed] = useState(true);
  const [nudgeAllowed, setNudgeAllowed] = useState(true);
  const [maxPlayers, setMaxPlayers] = useState(4);
  // 지난번에 만든 방의 룰로 시작(#114, 트레이와 같은 키)
  const [rulePreset, setRulePreset] = useState<RulePresetId>(loadMpRulePreset);
  const [code, setCode] = useState('');

  // 멀티 추가 룰 방은 서버가 helper_allowed=false 를 강제(별도 이슈) → 토글은 기본 룰에서만.
  const mpHelperSelectable = rulePreset === 'default';
  const helperOn = helperAllowed && mpHelperSelectable;

  const nameOk = name.trim().length > 0;

  function rememberName() {
    localStorage.setItem('yd_mp_name', name.trim());
  }

  async function onCreate() {
    if (!nameOk || busy) return;
    rememberName();
    const ok = await createRoom(name.trim(), helperOn, maxPlayers, rulePreset, kibitzAllowed, nudgeAllowed);
    if (ok) {
      saveMpRulePreset(rulePreset);
      setScreen('lobby');
    }
  }

  async function onJoin() {
    if (!nameOk || !code.trim() || busy) return;
    rememberName();
    const ok = await joinRoom(code, name.trim());
    if (ok) setScreen('lobby');
  }

  return (
    <div className="app">
      <Header title="YACHT DICE" subtitle="요트다이스" />

      <div className="home">
        <button className="home-solo" onClick={() => setScreen('solo')}>
          <span className="hs-icon">🎲</span>
          <span className="hs-text">
            <b>혼자 하기</b>
            <small>
              {soloAvg === null ? (
                '최적 EV 헬퍼와 함께 점수 도전'
              ) : (
                <AvgItems
                  items={[`내 평균 ${formatAverage(soloAvg)}`, `${soloBucket.count}판`, `최고 ${soloBucket.best}`]}
                />
              )}
            </small>
          </span>
        </button>

        <button
          className="home-solo home-leaderboard"
          onClick={() => setScreen('leaderboard')}
        >
          <span className="hs-icon">🏆</span>
          <span className="hs-text">
            <b>리더보드</b>
            <small>헬퍼 없이 달성한 Top 10 점수</small>
          </span>
        </button>

        <div className="home-mp">
          <h2>온라인 멀티플레이</h2>

          {!isSupabaseConfigured ? (
            <div className="mp-disabled">
              멀티플레이 서버가 설정되지 않았습니다. (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
            </div>
          ) : (
            <>
              <label className="field">
                <span>닉네임</span>
                <input
                  value={name}
                  maxLength={24}
                  placeholder="표시할 이름"
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) clearError();
                  }}
                />
              </label>

              <div className="mp-cards">
                <div className="mp-card">
                  <h3>방 만들기</h3>
                  <div className="mp-row">
                    <span>규칙</span>
                    <div className="seg">
                      {PRESET_OPTIONS.map((id) => (
                        <button
                          key={id}
                          className={rulePreset === id ? 'on' : ''}
                          onClick={() => setRulePreset(id)}
                        >
                          {RULE_PRESETS[id].ko}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mp-row">
                    <span>인원</span>
                    <div className="seg">
                      {MAX_OPTIONS.map((n) => (
                        <button
                          key={n}
                          className={maxPlayers === n ? 'on' : ''}
                          onClick={() => setMaxPlayers(n)}
                        >
                          {n}명
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mp-row">
                    <span>헬퍼 허용</span>
                    <button
                      className={`switch ${helperOn ? 'on' : ''}`}
                      role="switch"
                      aria-checked={helperOn}
                      aria-disabled={!mpHelperSelectable}
                      disabled={!mpHelperSelectable}
                      onClick={() => mpHelperSelectable && setHelperAllowed((v) => !v)}
                    />
                  </div>
                  {!mpHelperSelectable && (
                    <div className="mp-note">멀티 추가 룰 방에서는 헬퍼를 사용할 수 없습니다.</div>
                  )}
                  <div className="mp-row">
                    <span title="상대 차례에 칸을 눌러 훈수 (리더보드, 평균에는 영향 없음)">훈수 허용</span>
                    <button
                      className={`switch ${kibitzAllowed ? 'on' : ''}`}
                      role="switch"
                      aria-checked={kibitzAllowed}
                      aria-label="훈수 허용"
                      onClick={() => setKibitzAllowed((v) => !v)}
                    />
                  </div>
                  <div className="mp-row">
                    <span title="상대 차례에 '빨리!' 재촉 보내기">재촉 허용</span>
                    <button
                      className={`switch ${nudgeAllowed ? 'on' : ''}`}
                      role="switch"
                      aria-checked={nudgeAllowed}
                      aria-label="재촉 허용"
                      onClick={() => setNudgeAllowed((v) => !v)}
                    />
                  </div>
                  <button className="mp-primary" disabled={!nameOk || busy} onClick={onCreate}>
                    방 만들기
                  </button>
                </div>

                <div className="mp-card">
                  <h3>방 참여</h3>
                  <label className="field">
                    <span>초대 코드</span>
                    <input
                      value={code}
                      maxLength={6}
                      placeholder="예: K8XCRY"
                      style={{ textTransform: 'uppercase', letterSpacing: '2px' }}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase());
                        if (error) clearError();
                      }}
                    />
                  </label>
                  <button
                    className="mp-primary"
                    disabled={!nameOk || !code.trim() || busy}
                    onClick={onJoin}
                  >
                    참여하기
                  </button>
                </div>
              </div>

              {error && <div className="mp-error">{error}</div>}
            </>
          )}
        </div>

        <DownloadCards />
      </div>
    </div>
  );
}

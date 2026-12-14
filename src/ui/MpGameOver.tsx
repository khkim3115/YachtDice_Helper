import { useEffect, useState } from 'react';
import { RULE_PRESETS } from '../core/rules';
import { grandTotal } from '../core/gameState';
import { averageOf, bucketKey, formatAverage } from '../core/averageStats';
import { useAppStore } from '../store/appStore';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { loadStats } from '../store/averageStorage';
import { SubmitScoreModal } from './SubmitScoreModal';
import { RuleTag } from './RuleTag';
import { AvgItems } from './AvgItems';

export function MpGameOver() {
  const setScreen = useAppStore((s) => s.setScreen);
  // 결과는 스냅샷으로 표시(#83): 다른 사람이 먼저 대기실로 되돌려 방이 초기화돼도 내가 닫을 때까지 이번 판 결과 유지.
  const result = useMultiplayerStore((s) => s.result);
  const myUserId = useMultiplayerStore((s) => s.myUserId);
  const leave = useMultiplayerStore((s) => s.leave);
  const returnToLobby = useMultiplayerStore((s) => s.returnToLobby);
  const recordMpResultIfNeeded = useMultiplayerStore((s) => s.recordMpResultIfNeeded);
  const [submitOpen, setSubmitOpen] = useState(false);
  // 이번 게임 점수를 이미 등록했는지(재등록 방지). MpGameOver 는 결과를 닫을 때까지 유지되므로 local state 로 충분.
  const [submitted, setSubmitted] = useState(false);
  const [myAvg, setMyAvg] = useState<{ avg: number | null; count: number; best: number } | null>(null);

  useEffect(() => {
    if (!result) return;
    recordMpResultIfNeeded();
    const b = loadStats()[bucketKey('multi', result.room.rulePreset)];
    setMyAvg({ avg: averageOf(b), count: b.count, best: b.best });
  }, [result, recordMpResultIfNeeded]);

  if (!result) return null;
  const { room, players } = result;

  const rules = RULE_PRESETS[room.rulePreset].config;
  const ranked = players
    .map((p) => ({ p, total: grandTotal(p.scorecard, rules) }))
    .sort((a, b) => b.total - a.total);

  // 헬퍼 비허용 방에서만 내 점수를 리더보드에 등록(규칙별 보드로 분리 — PR3).
  const me = ranked.find((r) => r.p.userId === myUserId);
  const canRegister = !room.helperAllowed && !!me;

  async function onLeave() {
    await leave();
    setScreen('home');
  }

  return (
    <div className="gameover">
      <div className="gameover-card">
        <h2>게임 종료</h2>
        <RuleTag preset={room.rulePreset} />
        <div className="final-score">{ranked[0]?.total ?? 0}</div>
        <div className="compare">
          {room.isTie ? '무승부!' : `🏆 ${ranked[0]?.p.displayName ?? ''} 승리`}
        </div>

        <div className="mp-ranking">
          {ranked.map((r, i) => (
            <div
              key={r.p.id}
              className={`mpr-row ${i === 0 && !room.isTie ? 'win' : ''} ${
                r.p.userId === myUserId ? 'me' : ''
              }`}
            >
              <span className="mpr-rank">{i + 1}</span>
              <span className="mpr-name">
                {r.p.displayName}
                {r.p.userId === myUserId && ' (나)'}
              </span>
              <b className="mpr-total">{r.total}</b>
            </div>
          ))}
        </div>

        {myAvg && myAvg.avg !== null && (
          <div className="go-myavg">
            <span className="go-avg-val">
              <AvgItems items={[`내 멀티 평균 ${formatAverage(myAvg.avg)}`, `${myAvg.count}판`, `최고 ${myAvg.best}`]} />
            </span>
          </div>
        )}

        {canRegister &&
          (submitted ? (
            <div className="lb-registered">✓ 리더보드 등록 완료</div>
          ) : (
            <button className="lb-register-btn" onClick={() => setSubmitOpen(true)}>
              🏆 리더보드 등록 (내 점수 {me!.total})
            </button>
          ))}

        <div className="go-actions">
          <button className="ghost-btn" onClick={() => void onLeave()}>
            방 나가기
          </button>
          {/* 같은 방, 같은 멤버로 대기실(채팅 유지). 화면 전환은 MultiplayerGame 이 mpScreenFor 로 처리. */}
          <button className="again-btn" onClick={() => void returnToLobby()}>
            대기실로
          </button>
        </div>
      </div>

      {submitOpen && me && (
        <SubmitScoreModal
          score={me.total}
          mode="multi"
          rulePreset={room.rulePreset}
          defaultName={me.p.displayName}
          onClose={() => setSubmitOpen(false)}
          onSubmitted={() => setSubmitted(true)}
        />
      )}
    </div>
  );
}

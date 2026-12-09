import { useEffect, useState } from 'react';
import { selectActivePlayer, selectMySeat, useMultiplayerStore } from '../store/multiplayerStore';
import { RuleTag } from './RuleTag';

export function TurnBanner() {
  const room = useMultiplayerStore((s) => s.room);
  const active = useMultiplayerStore(selectActivePlayer);
  const mySeat = useMultiplayerStore(selectMySeat);
  const sendNudge = useMultiplayerStore((s) => s.sendNudge);
  const nudgeReadyAt = useMultiplayerStore((s) => s.nudgeReadyAt);
  // 재촉 쿨다운이 끝나는 순간 버튼을 다시 켜기 위한 현재 시각(#85).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const wait = nudgeReadyAt - Date.now();
    if (wait <= 0) return;
    const t = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(t);
  }, [nudgeReadyAt]);
  if (!room) return null;

  const isMyTurn = active != null && active.seat === mySeat;
  const roundNum = Math.min(room.round + 1, 12);
  const otherTurn = room.status === 'playing' && mySeat !== null && !isMyTurn;
  const canNudge = otherTurn && room.nudgeAllowed;
  const cooling = nudgeReadyAt > now;

  return (
    <div className={`turn-banner ${isMyTurn ? 'mine' : ''}`}>
      <span className="tb-round">
        라운드 {roundNum} / 12
        {/* 방 룰 늘 표시(#114) */}
        <RuleTag preset={room.rulePreset} />
      </span>
      <span className="tb-turn">
        {isMyTurn ? '🎯 당신의 차례!' : `${active?.displayName ?? '상대'} 님의 차례`}
        {otherTurn && room.kibitzAllowed && (
          <span className="tb-hint">
            {/* 굴린 뒤 다시 굴릴 수 있으면 주사위 고정 훈수도(#97) */}
            {room.dice.length === 5 && room.rollsUsed >= 1 && room.rollsUsed < 3 ? '칸이나 주사위를 눌러 훈수' : '칸을 눌러 훈수'}
          </span>
        )}
      </span>
      {canNudge && (
        <button
          className="tb-nudge"
          disabled={cooling}
          title="빨리 하라고 재촉 (5초에 한 번)"
          onClick={() => {
            sendNudge();
            setNow(Date.now());
          }}
        >
          ⏰ 재촉
        </button>
      )}
    </div>
  );
}

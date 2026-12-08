import { useEffect, useState } from 'react';
import type { NudgeShown } from '../store/multiplayerStore';
import { useMultiplayerStore } from '../store/multiplayerStore';

/** 받은 재촉(#85)을 잠깐 '뿅' 띄움. 같은 재촉은 key 로 한 번만. */
export function NudgeToast() {
  const last = useMultiplayerStore((s) => s.lastNudge);
  const [shown, setShown] = useState<NudgeShown | null>(null);
  useEffect(() => {
    if (!last) return;
    setShown(last);
    const t = setTimeout(() => setShown(null), 1800);
    return () => clearTimeout(t);
  }, [last]);
  if (!shown) return null;
  return (
    <div className="nudge-toast" role="status" key={shown.key}>
      ⏰ {shown.displayName}: {shown.text}
    </div>
  );
}

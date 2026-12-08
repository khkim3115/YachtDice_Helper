// 주사위 패널(솔로, 멀티 공용). 좁은 화면(820px 이하)에서는 CSS 로 화면 아래에 고정하고(#98),
// 패널 높이를 --tray-h 로 알려 본문 아래 여백, 채팅 버튼, 알림이 그만큼 비켜 가게 함(마지막 칸이 가리지 않게).
import { useLayoutEffect, useRef } from 'react';
import type { Advice } from '../engine/advisor';
import { DiceTray } from './DiceTray';

export function TrayPanel({ advice }: { advice: Advice | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty('--tray-h', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--tray-h');
    };
  }, []);
  return (
    <div className="panel tray-panel" ref={ref}>
      <DiceTray advice={advice} />
    </div>
  );
}

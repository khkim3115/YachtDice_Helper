import { useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { filledCount, isGameOver } from '../core/gameState';
import { LATEST_VERSION } from '../data/changelog';
import { enteredSafe, isSafeToReload, shouldAutoApply, soloInProgress, type SafeMark } from '../lib/autoUpdate';
import { useAppStore } from '../store/appStore';
import { useGameStore } from '../store/gameStore';
import { useMultiplayerStore } from '../store/multiplayerStore';
import { useUpdateStore } from '../store/updateStore';

// 새 버전 확인 간격(#113): 30분마다, 창이 다시 보이면 마지막 확인에서 5분이 지났을 때.
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
const VISIBLE_RECHECK_MS = 5 * 60 * 1000;
// 새로고침 뒤 돌아갈 화면, 자동 적용 안내(main.tsx 가 화면을 되돌림)
export const RESUME_KEY = 'yd_resume_screen';
const UPDATED_KEY = 'yd_updated';

/**
 * 서비스 워커를 등록(앱 전체에서 한 번, main.tsx 최상위)하고 새 버전을 관리한다(#113).
 * - offlineReady: 오프라인 캐싱 완료 → 인터넷 없이 플레이 가능(잠시 후 자동 닫힘).
 * - needRefresh: 새 버전 받음 → 안전할 때(게임 중 아님) 창이 숨겨지거나 화면을 옮기는 순간 자동 적용,
 *   그 전에는 토스트와 설정 패널의 '업데이트' 버튼으로 바로 적용.
 */
export function PwaStatus() {
  const regRef = useRef<{ swUrl: string; r: ServiceWorkerRegistration } | null>(null);
  const lastCheckRef = useRef(0);
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(swUrl, r) {
      if (!r) return;
      regRef.current = { swUrl, r };
      lastCheckRef.current = Date.now();
      useUpdateStore.setState({ swActive: true });
      setInterval(() => void checkNow(), CHECK_INTERVAL_MS);
    },
  });
  // 자동 적용 뒤 새로고침되면 한 번 안내
  const [updated, setUpdated] = useState(() => {
    try {
      const v = sessionStorage.getItem(UPDATED_KEY) === '1';
      sessionStorage.removeItem(UPDATED_KEY);
      return v;
    } catch {
      return false;
    }
  });

  // 새 버전 확인(vite-plugin-pwa 주기 확인 예: 설치 중이거나 오프라인이면 건너뛰고, sw 파일을 캐시 없이 받아 본 뒤 update)
  async function checkNow() {
    const reg = regRef.current;
    if (!reg || reg.r.installing || !navigator.onLine) return;
    lastCheckRef.current = Date.now();
    useUpdateStore.setState({ checking: true });
    try {
      const resp = await fetch(reg.swUrl, { cache: 'no-store', headers: { 'cache-control': 'no-cache' } });
      if (resp.status === 200) await reg.r.update();
    } catch {
      // 오프라인 등은 조용히 넘어감(다음 확인 때 다시)
    } finally {
      useUpdateStore.setState({ checking: false });
    }
  }

  function apply(auto: boolean) {
    try {
      sessionStorage.setItem(RESUME_KEY, useAppStore.getState().screen);
      if (auto) sessionStorage.setItem(UPDATED_KEY, '1');
    } catch {
      // 저장 못 하면 새로고침 뒤 홈으로(잃는 것 없음)
    }
    // workbox-window 는 처음 등록할 때 이미 서비스 워커가 페이지를 맡고 있던 경우에만 새로고침함.
    // 첫 방문 세션에서도 새 버전이 켜지면 새로고침되게 직접 들음(두 번 불려도 이동은 한 번).
    navigator.serviceWorker?.addEventListener('controllerchange', () => window.location.reload(), { once: true });
    void updateServiceWorker(true);
  }

  // 설정 패널 등에서 쓰도록 상태와 동작을 스토어에 연결(동작은 ref 로 최신 것을 부름)
  const applyRef = useRef(apply);
  applyRef.current = apply;
  useEffect(() => {
    useUpdateStore.setState({ apply: (auto) => applyRef.current(auto), check: () => void checkNow() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    useUpdateStore.setState({ needRefresh });
  }, [needRefresh]);
  // 토스트 ✕ 는 안내만 닫음(새 버전 대기, 자동 적용은 그대로). 새 버전이 또 오면 다시 보임.
  const [toastClosed, setToastClosed] = useState(false);
  useEffect(() => {
    if (needRefresh) setToastClosed(false);
  }, [needRefresh]);

  // 자동 적용: 안전할 때만, 창이 숨겨졌거나 안전한 상태로 막 들어온 순간
  const screen = useAppStore((s) => s.screen);
  // 솔로 진행 중(soloInProgress): 하는 중, 결과 창이 열려 있음, 솔로 화면에서 끝난 점수판을 보는 중
  const soloActive = useGameStore((s) =>
    soloInProgress({
      started: filledCount(s.card) > 0 || s.rollsUsed > 0,
      over: isGameOver(s.card),
      resultOpen: s.resultOpen,
      screen,
    }),
  );
  const inRoom = useMultiplayerStore((s) => s.room !== null);
  const holds = useUpdateStore((s) => s.holds);
  const safe = isSafeToReload({ screen, soloActive, inRoom, holds });
  const prevRef = useRef<SafeMark | null>(null);
  const liveRef = useRef({ safe, needRefresh });
  liveRef.current = { safe, needRefresh };
  useEffect(() => {
    const next = { safe, screen };
    const entered = enteredSafe(prevRef.current, next);
    prevRef.current = next;
    const hidden = document.visibilityState === 'hidden';
    if (shouldAutoApply({ needRefresh, safe, hidden, entered })) apply(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safe, screen, needRefresh]);
  useEffect(() => {
    const onVisibility = () => {
      const { safe: s, needRefresh: n } = liveRef.current;
      if (document.visibilityState === 'hidden') {
        if (shouldAutoApply({ needRefresh: n, safe: s, hidden: true, entered: false })) apply(true);
      } else if (Date.now() - lastCheckRef.current > VISIBLE_RECHECK_MS) {
        void checkNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 오프라인 준비, 업데이트 완료 안내는 잠시 보여준 뒤 자동으로 닫는다.
  useEffect(() => {
    if (!offlineReady) return;
    const t = window.setTimeout(() => setOfflineReady(false), 6000);
    return () => window.clearTimeout(t);
  }, [offlineReady, setOfflineReady]);
  useEffect(() => {
    if (!updated) return;
    const t = window.setTimeout(() => setUpdated(false), 6000);
    return () => window.clearTimeout(t);
  }, [updated]);

  if (needRefresh && !toastClosed) {
    return (
      <div className="pwa-toast" role="status">
        <span>새 버전이 준비됐어요.</span>
        <button className="pwa-toast-btn" onClick={() => apply(false)}>
          업데이트
        </button>
        <button className="pwa-toast-close" onClick={() => setToastClosed(true)} aria-label="닫기">
          ✕
        </button>
      </div>
    );
  }
  if (updated) {
    return (
      <div className="pwa-toast" role="status">
        <span>새 버전(v{LATEST_VERSION})으로 업데이트했어요.</span>
        <button className="pwa-toast-close" onClick={() => setUpdated(false)} aria-label="닫기">
          ✕
        </button>
      </div>
    );
  }
  if (offlineReady) {
    return (
      <div className="pwa-toast" role="status">
        <span>오프라인 플레이 준비 완료 — 작업표시줄에서 인터넷 없이 즐기세요.</span>
        <button className="pwa-toast-close" onClick={() => setOfflineReady(false)} aria-label="닫기">
          ✕
        </button>
      </div>
    );
  }
  return null;
}

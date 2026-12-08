// 앱 설치 프롬프트(beforeinstallprompt) 공유 상태(#98). 이벤트는 페이지 로드 때 한 번만 오므로 모듈을 불러올 때부터
// 잡아 두고, 헤더의 '앱 설치' 버튼과 모바일 더보기 메뉴가 같은 상태를 씀.
import { useSyncExternalStore } from 'react';

// 'beforeinstallprompt' 는 표준 lib.dom 에 아직 없어 직접 선언.
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // iOS Safari
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

let promptEvent: BeforeInstallPromptEvent | null = null;
let installed = isStandalone();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // 기본 미니 인포바를 막고, 우리 버튼에서 직접 띄운다.
  promptEvent = e as BeforeInstallPromptEvent;
  notify();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  promptEvent = null;
  notify();
});

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
const canInstallNow = () => !installed && promptEvent !== null;

async function install() {
  const ev = promptEvent;
  if (!ev) return;
  await ev.prompt();
  const { outcome } = await ev.userChoice;
  // 프롬프트는 1회용 — 결과와 무관하게 정리한다.
  if (outcome === 'accepted') installed = true;
  promptEvent = null;
  notify();
}

/** 설치 가능(브라우저가 프롬프트를 줬고 아직 설치 안 됨) 여부와 설치 실행. */
export function useInstallPrompt(): { canInstall: boolean; install: () => Promise<void> } {
  const canInstall = useSyncExternalStore(subscribe, canInstallNow);
  return { canInstall, install };
}

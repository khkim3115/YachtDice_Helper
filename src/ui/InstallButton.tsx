import { useInstallPrompt } from './installPrompt';

/**
 * 설치 가능 시(브라우저가 beforeinstallprompt 발화) 토바에 "앱 설치" 버튼을 노출한다.
 * 이미 설치되어 독립 창으로 실행 중이거나, 설치 프롬프트가 없으면 아무것도 렌더링하지 않는다.
 * 설치 상태는 installPrompt.ts 에서 모바일 더보기 메뉴와 함께 씀(#98).
 */
export function InstallButton() {
  const { canInstall, install } = useInstallPrompt();
  if (!canInstall) return null;
  return (
    <button className="install-btn" onClick={() => void install()} aria-label="앱 설치">
      ⬇ 앱 설치
    </button>
  );
}

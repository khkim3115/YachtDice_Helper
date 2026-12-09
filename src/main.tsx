import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App';
import { Home } from './ui/Home';
import { Lobby } from './ui/Lobby';
import { MultiplayerGame } from './ui/MultiplayerGame';
import { Leaderboard } from './ui/Leaderboard';
import { useAppStore } from './store/appStore';
import { PwaStatus, RESUME_KEY } from './ui/PwaStatus';
import { resumeScreen } from './lib/autoUpdate';
import './index.css';

// 새 버전 적용으로 새로고침했으면 그 전 화면으로(#113). 안전한 화면(홈, 솔로, 리더보드)만.
try {
  const resume = resumeScreen(sessionStorage.getItem(RESUME_KEY));
  sessionStorage.removeItem(RESUME_KEY);
  if (resume) useAppStore.setState({ screen: resume });
} catch {
  // sessionStorage 를 못 쓰면 홈에서 시작
}

function Screen() {
  const screen = useAppStore((s) => s.screen);
  switch (screen) {
    case 'solo':
      return <App />;
    case 'lobby':
      return <Lobby />;
    case 'mpgame':
      return <MultiplayerGame />;
    case 'leaderboard':
      return <Leaderboard />;
    default:
      return <Home />;
  }
}

// 서비스 워커와 새 버전 안내는 모든 화면에서 한 번만(#113, 전에는 솔로 화면에만 있었음)
function Root() {
  return (
    <>
      <Screen />
      <PwaStatus />
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

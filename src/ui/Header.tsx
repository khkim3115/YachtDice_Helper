// 모든 화면 공통 상단 바: 브랜드 + (홈/화면별 추가요소) + 테마전환·도움말·설치·설정.
// 설정/도움말 모달 상태는 헤더 로컬 보유(화면 전환 시 언마운트되므로 스토어 불필요).
import { useEffect, useState, type ReactNode } from 'react';
import { useAppStore } from '../store/appStore';
import { useGameStore } from '../store/gameStore';
import { LATEST_VERSION } from '../data/changelog';
import { HUB_URL } from '../data/links';
import { SettingsPanel } from './SettingsPanel';
import { HelpPanel } from './HelpPanel';
import { PatchNotesModal } from './PatchNotesModal';
import { FeedbackModal } from './FeedbackModal';
import { InstallButton } from './InstallButton';
import { MiniLauncherButton } from './MiniLauncherButton';
import { HeaderMoreMenu } from './HeaderMoreMenu';

// 패치노트 자동 노출은 페이지 로드당 1회만 평가(화면 전환에 따른 Header 재마운트에도 중복 방지).
let patchNotesAutoChecked = false;

interface HeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** 🏠 메뉴(홈) 버튼 표시. */
  showHome?: boolean;
  /** 최초 방문 시 도움말 자동 표시(솔로 화면만 사용). */
  autoHelp?: boolean;
  /** 공통 버튼 앞에 끼워 넣을 화면별 요소(점수칩·결과·나가기 등). */
  children?: ReactNode;
}

export function Header({ title, subtitle, showHome, autoHelp, children }: HeaderProps) {
  const setScreen = useAppStore((s) => s.setScreen);
  const theme = useGameStore((s) => s.theme);
  const toggleTheme = useGameStore((s) => s.toggleTheme);
  const patchNotesOpen = useAppStore((s) => s.patchNotesOpen);
  const openPatchNotes = useAppStore((s) => s.openPatchNotes);
  const closePatchNotes = useAppStore((s) => s.closePatchNotes);
  const seenVersion = useAppStore((s) => s.seenVersion);
  const hasUnseen = seenVersion !== LATEST_VERSION;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // 처음 방문한 사용자에게는 도움말을 한 번 자동으로 띄운다(솔로 화면 한정).
  useEffect(() => {
    if (!autoHelp) return;
    try {
      if (!localStorage.getItem('yd_seen_guide')) setHelpOpen(true);
    } catch {
      // localStorage 사용 불가(사파리 사생활 모드 등) — 자동 표시만 생략.
    }
  }, [autoHelp]);

  // 새 버전이 나오면(이전에 확인한 적 있는 사용자 한정) 최초 1회 패치노트를 자동으로 띄운다.
  // - 최초 방문(seenVersion '')에는 자동 노출하지 않음(헤더 NEW 점으로만 안내).
  // - 솔로 첫 방문은 도움말이 우선이라 양보.
  useEffect(() => {
    if (patchNotesAutoChecked) return;
    patchNotesAutoChecked = true;
    if (autoHelp) {
      try {
        if (!localStorage.getItem('yd_seen_guide')) return;
      } catch {
        return;
      }
    }
    if (seenVersion !== '' && seenVersion !== LATEST_VERSION) openPatchNotes();
  }, [autoHelp, seenVersion, openPatchNotes]);

  const handleHelpClose = () => {
    setHelpOpen(false);
    try {
      localStorage.setItem('yd_seen_guide', '1');
    } catch {
      // 저장 실패는 무시(다음 방문에 다시 떠도 무방).
    }
  };

  return (
    <>
      {/* 보드게임 모음으로 돌아가기(#81). 상단 바 위 한 줄이라 좁은 화면에서도 상단 바 폭을 늘리지 않음.
          설치형 PWA 창에서는 CSS 로 숨김(앱 밖 주소라 브라우저로 열림). */}
      <a className="hub-link" href={HUB_URL} title="보드게임 모음으로 돌아가기">
        ← 보드게임 모음
      </a>
      <div className="topbar">
        <div className="brand">
          <h1>{title}</h1>
          {subtitle && <span className="sub">{subtitle}</span>}
        </div>
        <div className="topbar-right">
          {showHome && (
            <button className="theme-btn" onClick={() => setScreen('home')} aria-label="메뉴" title="메뉴로">
              🏠
            </button>
          )}
          {/* 화면별 요소. 데스크톱은 그대로 한 줄, 좁은 화면(640px 이하)은 둘째 줄(#98) */}
          {children && <div className="topbar-children">{children}</div>}
          <button
            className="theme-btn"
            onClick={toggleTheme}
            aria-label="테마 전환"
            title={theme === 'dark' ? '라이트 모드로' : '다크 모드로'}
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          {/* 좁은 화면에서는 숨기고 '⋯' 더보기 메뉴로(#98) */}
          <div className="hdr-extra">
            <button className="help-btn" onClick={() => setHelpOpen(true)} aria-label="도움말">
              ❓
            </button>
            <button
              className="help-btn pn-btn"
              onClick={openPatchNotes}
              aria-label={hasUnseen ? '패치노트 (새 소식)' : '패치노트'}
              title="패치노트"
            >
              📋
              {hasUnseen && <span className="pn-dot" aria-hidden="true" />}
            </button>
            <button
              className="help-btn"
              onClick={() => setFeedbackOpen(true)}
              aria-label="피드백 보내기"
              title="피드백 보내기"
            >
              💬
            </button>
            <MiniLauncherButton />
            <InstallButton />
          </div>
          <HeaderMoreMenu
            hasUnseen={hasUnseen}
            onHelp={() => setHelpOpen(true)}
            onPatchNotes={openPatchNotes}
            onFeedback={() => setFeedbackOpen(true)}
          />
          <button className="gear" onClick={() => setSettingsOpen(true)} aria-label="설정">
            ⚙️
          </button>
        </div>
      </div>

      {helpOpen && <HelpPanel onClose={handleHelpClose} />}
      {patchNotesOpen && <PatchNotesModal onClose={closePatchNotes} />}
      {feedbackOpen && <FeedbackModal onClose={() => setFeedbackOpen(false)} />}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
    </>
  );
}

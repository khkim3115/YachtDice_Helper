// 좁은 화면(640px 이하) 헤더의 '⋯' 더보기 메뉴(#98). 도움말, 패치노트, 피드백, 앱 설치를 모음.
// 데스크톱 폭에서는 CSS 로 숨기고 같은 기능을 헤더 버튼(.hdr-extra)으로 보여 줌.
import { useEffect, useRef, useState } from 'react';
import { useInstallPrompt } from './installPrompt';

interface Props {
  hasUnseen: boolean;
  onHelp: () => void;
  onPatchNotes: () => void;
  onFeedback: () => void;
}

export function HeaderMoreMenu({ hasUnseen, onHelp, onPatchNotes, onFeedback }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { canInstall, install } = useInstallPrompt();

  // 메뉴 밖을 누르거나 Esc 면 닫음
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div className="hdr-more" ref={ref}>
      <button
        className="theme-btn hdr-more-btn"
        onClick={() => setOpen((o) => !o)}
        aria-label={hasUnseen ? '더보기 (새 소식)' : '더보기'}
        aria-haspopup="menu"
        aria-expanded={open}
        title="더보기"
      >
        ⋯
        {hasUnseen && <span className="pn-dot" aria-hidden="true" />}
      </button>
      {open && (
        <div className="hdr-menu" role="menu">
          <button role="menuitem" onClick={pick(onHelp)}>
            <span aria-hidden="true">❓</span> 도움말
          </button>
          <button role="menuitem" onClick={pick(onPatchNotes)}>
            <span aria-hidden="true">📋</span> 패치노트
            {hasUnseen && <span className="hdr-menu-new">NEW</span>}
          </button>
          <button role="menuitem" onClick={pick(onFeedback)}>
            <span aria-hidden="true">💬</span> 피드백 보내기
          </button>
          {canInstall && (
            <button role="menuitem" onClick={pick(() => void install())}>
              <span aria-hidden="true">⬇</span> 앱 설치
            </button>
          )}
        </div>
      )}
    </div>
  );
}

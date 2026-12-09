// 웹 자동 업데이트 판단(#113). 순수 함수만 둠(화면 연결은 src/ui/PwaStatus.tsx).
// 원칙: 진행 중인 게임이나 입력 중인 글을 잃지 않게 안전할 때만, 그리고 사용자 눈앞에서 갑자기
// 새로고침하지 않게 창이 숨겨졌거나 화면을 옮기는 순간에만 적용함.
import type { Screen } from '../store/appStore';

export interface ReloadContext {
  screen: Screen;
  /**
   * 솔로 게임 진행 중인가(시작했고 아직 안 끝남, 또는 결과 창이 열려 있음). 홈에 나가 있어도
   * 메모리에 남아 돌아가 이어 할 수 있으므로 화면과 상관없이 봄.
   */
  soloActive: boolean;
  /** 멀티 방에 들어가 있는가. 새로고침하면 방 화면에서 빠짐. */
  inRoom: boolean;
  /** 자동 적용 보류 수(의견 보내기 입력 중 등). */
  holds: number;
}

/**
 * 솔로 게임 진행 중인가. 시작했고 아직 안 끝났으면 어느 화면이든(홈에 나가도 메모리에 남아 이어 함).
 * 끝났어도 결과 창이 열려 있거나(리더보드 등록) 솔로 화면에서 끝난 점수판을 보고 있으면 진행 중으로 봄.
 */
export function soloInProgress(s: { started: boolean; over: boolean; resultOpen: boolean; screen: Screen }): boolean {
  if (!s.started) return false;
  return !s.over || s.resultOpen || s.screen === 'solo';
}

/** 지금 새로고침해도 잃는 것이 없는가. */
export function isSafeToReload(c: ReloadContext): boolean {
  if (c.inRoom || c.holds > 0 || c.soloActive) return false;
  return c.screen === 'home' || c.screen === 'leaderboard' || c.screen === 'solo'; // 멀티 대기실, 게임은 아님
}

export interface SafeMark {
  safe: boolean;
  screen: Screen;
}

/** 안전한 상태로 막 들어왔는가(새 게임, 방 나가기, 안전한 채로 화면 이동). 처음 판단은 아님. */
export function enteredSafe(prev: SafeMark | null, next: SafeMark): boolean {
  if (!prev || !next.safe) return false;
  return !prev.safe || prev.screen !== next.screen;
}

export interface AutoApplyInput {
  /** 새 버전이 받아져 대기 중. */
  needRefresh: boolean;
  safe: boolean;
  /** 창이 숨겨짐(다른 탭, 최소화). */
  hidden: boolean;
  /** 안전한 상태로 막 들어옴. */
  entered: boolean;
}

/** 지금 자동으로 새 버전을 적용할까. 보이는 채로 가만히 있을 때는 버튼만 보여 줌. */
export function shouldAutoApply(i: AutoApplyInput): boolean {
  return i.needRefresh && i.safe && (i.hidden || i.entered);
}

const RESUMABLE: readonly Screen[] = ['home', 'solo', 'leaderboard'];

/** 업데이트로 새로고침한 뒤 돌아갈 화면. 안전한 화면만, 아니면 null. */
export function resumeScreen(saved: string | null): Screen | null {
  return saved !== null && (RESUMABLE as readonly string[]).includes(saved) ? (saved as Screen) : null;
}

// 재촉 문구(#96). 보내는 사람이 정한 문구를 재촉 payload 의 text 로 보냄(기기에 저장, localStorage yd_nudge_text).
// 웹 multiplayerStore 와 트레이 popup.html 이 같은 정리 규칙을 씀: 보내는 쪽, 받는 쪽 모두 정리(수정된 클라이언트 대비).

/** 문구를 안 정했거나 비었을 때, 그리고 문구가 없는 구버전 재촉을 받았을 때 보여 줄 문구. */
export const NUDGE_DEFAULT_TEXT = '빨리!';
/** 문구 최대 글자 수(이모지도 한 글자). */
export const NUDGE_TEXT_MAX = 20;
export const NUDGE_TEXT_KEY = 'yd_nudge_text';

/** 제어 문자, 줄바꿈, 연속 공백을 공백 하나로 정리하고 앞뒤 공백 제거, 최대 글자 수로 자름. 비면 기본 문구. */
export function sanitizeNudgeText(raw: unknown): string {
  if (typeof raw !== 'string') return NUDGE_DEFAULT_TEXT;
  // eslint-disable-next-line no-control-regex
  const s = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return NUDGE_DEFAULT_TEXT;
  return Array.from(s).slice(0, NUDGE_TEXT_MAX).join('').trim();
}

/** 기기에 저장한 내 재촉 문구(입력한 그대로, 없으면 빈 문자열). */
export function loadNudgeText(): string {
  try {
    return localStorage.getItem(NUDGE_TEXT_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveNudgeText(text: string): void {
  try {
    localStorage.setItem(NUDGE_TEXT_KEY, text);
  } catch {
    // 저장 불가(사파리 사생활 모드 등). 이번 실행에서만 못 씀
  }
}

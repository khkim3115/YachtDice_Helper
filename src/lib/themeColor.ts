// 브라우저 상단, 설치형 PWA 상태바 색(theme-color, #98). 테마 배경(--bg-1)과 같은 값.
// index.html 첫 페인트 스크립트에도 같은 값이 있음(mobile.test.ts 가 세 곳이 같은지 확인).
export const THEME_COLORS = { dark: '#0c1020', light: '#f4f6fc' } as const;

/** 지금 테마에 맞게 theme-color 메타 태그를 바꿈. */
export function applyThemeColor(mode: keyof typeof THEME_COLORS): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[mode]);
}

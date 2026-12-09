// 렌더러에서 창을 '닫지' 않고 '숨기기'만 요청하도록 안전한 API 노출.
// (window.close() 는 창을 파괴해 다시 열 때 상태가 초기화되므로 사용하지 않는다.)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('yd', {
  hide: () => ipcRenderer.send('yd-hide'),
  // 트레이 메뉴(싱글/멀티)가 보낸 모드를 렌더러가 구독 — 'solo' | 'mp'.
  onMode: (cb) => ipcRenderer.on('yd-mode', (_e, mode) => cb(mode)),
  // 멀티 게임에서 백틱으로 상대 점수 패널을 펼치면 창 폭을 넓혀달라고 요청.
  setSide: (show) => ipcRenderer.send('yd-side', !!show),
  // 테마: 메인이 보낸 초기/변경 테마를 렌더러가 구독.
  onTheme: (cb) => ipcRenderer.on('yd-theme', (_e, mode) => cb(mode)),
  // 렌더러의 ☀️/🌙 토글을 메인에 전달(settings.json 영속화).
  setTheme: (mode) => ipcRenderer.send('yd-set-theme', mode === 'light' ? 'light' : 'dark'),
  // 투명도: 메인이 보낸 초기/저장값을 렌더러가 구독(슬라이더 복원). 값은 30~100 정수.
  onOpacity: (cb) => ipcRenderer.on('yd-opacity', (_e, value) => cb(value)),
  // 슬라이더 조작을 메인에 전달. 드래그 중(persist=false)엔 실시간 적용만, 끝(persist=true)에만 저장.
  setOpacity: (value, persist) => ipcRenderer.send('yd-set-opacity', { value, persist: !!persist }),
  // 버전, 업데이트 표시 상태(#113): 메인이 로드 때와 상태가 바뀔 때 보냄(update-info.cjs updateView 모양).
  onUpdate: (cb) => ipcRenderer.on('yd-update', (_e, view) => cb(view)),
  // 팝업의 업데이트 버튼: Windows 는 설치하고 다시 시작, macOS 는 dmg 받기(메인이 상태를 다시 확인).
  installUpdate: () => ipcRenderer.send('yd-install-update'),
});

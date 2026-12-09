// 트레이 헬퍼(#69) 렌더러 테스트 — 실제 popup.html 을 트레이와 같은 webPreferences·창 크기의 '숨은' 창에 띄우고
// 페이지 안에서 scripts/test-helper.page.js 의 단계(solo·governance·mp)를 실행한다. 화면엔 아무것도 뜨지 않는다.
// 실행: npm run test:helper (엔진 번들을 먼저 만든다). 결과: 콘솔 요약 + JSON(YD_TEST_OUT 또는 OS 임시폴더) + 종료코드.
// npm run test:helper 는 scripts/run-test-helper.cjs 를 거쳐 배율마다 이 파일을 따로 실행함(YD_SCALE, YD_TEST_PROFILE 지정, #72).
// 직접 실행(electron scripts/test-helper.cjs)하면 기본 배율, 새 임시 프로필로 돌고 프로필은 다음 npm run test:helper 때 정리됨.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, ipcMain } = require('electron');

const DESKTOP = path.join(__dirname, '..');
const OUT = process.env.YD_TEST_OUT || path.join(os.tmpdir(), 'yd-test-helper.json');
const SCALE = process.env.YD_SCALE || ''; // 화면 배율(1, 2, 3 등). 비면 OS 배율 그대로
let dprSeen = null; // 창에서 실제로 읽은 devicePixelRatio(요약 줄 표시용)
const SOLO = [270, 358]; // main.js SOLO_W/SOLO_H
const MP = [270, 380]; // main.js MP_W/MP_H
const PHASES = [['solo', SOLO], ['governance', SOLO], ['mp', MP], ['handoff', MP], ['mphold', MP], ['mplobby', MP], ['keys', SOLO], ['keysmp', MP], ['nudgetext', MP], ['mprule', MP], ['mplong', MP], ['polish', MP], ['chatside', MP], ['social', MP], ['mpreentry', MP], ['kibitzhold', MP], ['leaderboard', SOLO], ['update', SOLO]];

let done = false;
function finish(report) {
  if (done) return;
  done = true;
  try { fs.writeFileSync(OUT, JSON.stringify(report, null, 2)); } catch (_) { /* 무시 */ }
  const results = report.results || [];
  const failed = results.filter((r) => !r.ok);
  const tag = `[test-helper] x${SCALE || dprSeen || '?'}`;
  console.log(report.error ? `${tag} ERROR ${report.error}` : `${tag} ${results.length - failed.length}/${results.length} 통과 → ${OUT}`);
  for (const r of failed) console.log(`  ✗ [${r.phase}] ${r.name}${r.detail !== undefined ? ' — ' + r.detail : ''}`);
  app.exit(report.error || failed.length ? 1 : 0);
}
// 오류는 모달 대화상자 대신 결과 파일로(무인 실행 보장).
process.on('uncaughtException', (e) => finish({ error: String((e && e.stack) || e) }));
process.on('unhandledRejection', (e) => finish({ error: String((e && e.stack) || e) }));
setTimeout(() => finish({ error: 'timeout(120s)' }), 120000).unref(); // CI 러너(특히 macOS)는 로컬보다 느림

// 실사용 설정·localStorage 와 격리된 임시 프로필.
app.setPath('userData', process.env.YD_TEST_PROFILE || fs.mkdtempSync(path.join(os.tmpdir(), 'yd-test-helper-')));
// 화면 배율 고정. app ready 전에 걸어야 적용됨
if (SCALE) app.commandLine.appendSwitch('force-device-scale-factor', SCALE);

app.whenReady().then(async () => {
  if (!fs.existsSync(path.join(DESKTOP, 'vendor', 'yd-engine.js'))) throw new Error('vendor/yd-engine.js 없음 — npm run build:engine 먼저');
  const win = new BrowserWindow({
    width: SOLO[0], height: SOLO[1], show: false, frame: false, resizable: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, preload: path.join(DESKTOP, 'preload.js') },
  });
  // main.js 의 yd-side 처럼 사이드바(상대 점수, 채팅)를 열고 닫을 때 창 폭만 바꾼다(270 ↔ 410, main.js MP_W/MP_W_WIDE).
  // 숨은 창은 줄인 폭이 페이지에 늦게 반영돼서, 마지막 요청값도 페이지(window.__ydSideReq)에 남겨 검사에 씀.
  ipcMain.on('yd-side', (_e, show) => {
    if (win.isDestroyed()) return;
    win.setSize(show ? 410 : 270, win.getSize()[1]);
    win.webContents.executeJavaScript('window.__ydSideReq = ' + (show ? 'true' : 'false')).catch(() => {});
  });
  // 팝업의 업데이트 버튼(#113): main.js 대신 요청 수만 페이지(window.__ydInstallReq)에 남김
  ipcMain.on('yd-install-update', () => {
    if (win.isDestroyed()) return;
    win.webContents.executeJavaScript('window.__ydInstallReq = (window.__ydInstallReq || 0) + 1').catch(() => {});
  });
  await win.loadFile(path.join(DESKTOP, 'popup.html'));
  // main.js 처럼 로드 뒤 버전, 업데이트 상태를 보냄(update 단계가 preload onUpdate 연결을 확인)
  win.webContents.send('yd-update', { current: '9.9.9', status: 'latest', newVersion: null, action: null });
  // 마지막 식이 함수라 결과 직렬화가 실패하지 않도록 끝에 true 를 붙인다.
  await win.webContents.executeJavaScript(fs.readFileSync(path.join(__dirname, 'test-helper.page.js'), 'utf8') + '\n;true');
  const results = [];
  dprSeen = await win.webContents.executeJavaScript('window.devicePixelRatio');
  // (전제) 배율 플래그가 실제로 먹었는지. 안 먹으면 OS 배율로 돌면서 통과한 것처럼 보이므로 실패로 둠
  if (SCALE) {
    const ok = Math.abs(dprSeen - Number(SCALE)) < 0.01;
    results.push(ok ? { phase: 'setup', name: `(전제) 화면 배율 ${SCALE}배`, ok } : { phase: 'setup', name: `(전제) 화면 배율 ${SCALE}배`, ok, detail: 'devicePixelRatio=' + dprSeen });
  }
  for (const [phase, [w, h]] of PHASES) {
    if (!(await win.webContents.executeJavaScript(`typeof window.__ydTest.${phase} === 'function'`))) continue;
    win.setSize(w, h);
    await new Promise((r) => setTimeout(r, 150)); // 리사이즈 반영 대기
    const rs = await win.webContents.executeJavaScript(`window.__ydTest.${phase}()`);
    for (const r of rs) results.push({ phase, ...r });
  }
  finish({ results });
});

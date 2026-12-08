// 헬퍼 렌더러 테스트(test-helper.cjs)를 화면 배율별로 따로 실행함(#72).
// 배율마다 새 Electron 프로세스와 새 임시 프로필을 쓰고(배율, 창 폭 잔상이 다음 실행에 남지 않음), 끝나면 프로필을 지움.
// 실행: npm run test:helper (기본 1, 2, 3배). 배율 지정: YD_SCALES=1.5 npm run test:helper, OS 배율 그대로: YD_SCALES=os
// macOS 는 기본이 os 하나임. Chromium 이 macOS 에서 force-device-scale-factor 를 무시함(2026-12-08 CI 러너에서 2, 3배 지정에도 dpr 1).
// 결과: 배율마다 콘솔 요약 + JSON(YD_TEST_OUT 이름 뒤에 -x<배율>, 기본은 OS 임시폴더) + 하나라도 실패하면 종료코드 1.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const electron = require('electron'); // Node 에서 require 하면 실행 파일 경로

const PREFIX = 'yd-test-helper-'; // test-helper.cjs 를 직접 실행할 때 쓰는 이름과 같음
const STALE_MS = 10 * 60 * 1000; // 이보다 오래된 프로필만 정리(동시에 도는 다른 실행은 건드리지 않음)
const RUN_TIMEOUT_MS = 180000; // test-helper.cjs 자체 타임아웃(120초)이 안 먹을 때의 안전장치
const OUT = process.env.YD_TEST_OUT || path.join(os.tmpdir(), 'yd-test-helper.json');

const DEFAULT_SCALES = process.platform === 'darwin' ? 'os' : '1,2,3';
const scales = (process.env.YD_SCALES || DEFAULT_SCALES).split(',').map((s) => s.trim()).filter(Boolean);
if (!scales.length || scales.some((s) => s !== 'os' && !(Number(s) > 0))) {
  console.log(`[test-helper] YD_SCALES 값이 잘못됨: "${process.env.YD_SCALES}" (예: 1,2,3 또는 os)`);
  process.exit(1);
}

function removeDir(p) {
  // Windows 에선 종료 직후 Chromium 하위 프로세스가 파일을 잠깐 더 잡고 있어 재시도함
  try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); return true; } catch (_) { return false; }
}

// 이전 실행(직접 실행, 강제 종료, 삭제 실패)이 남긴 프로필 정리. 결과 JSON 같은 파일은 그대로 둠.
function sweepStale() {
  const tmp = os.tmpdir();
  let names = [];
  try { names = fs.readdirSync(tmp); } catch (_) { return; }
  for (const name of names) {
    if (!name.startsWith(PREFIX)) continue;
    const p = path.join(tmp, name);
    try {
      const st = fs.statSync(p);
      if (st.isDirectory() && Date.now() - st.mtimeMs > STALE_MS) removeDir(p);
    } catch (_) { /* 무시 */ }
  }
}

const outFor = (scale) => OUT.replace(/\.json$/i, '') + '-x' + scale + '.json';

sweepStale();
const failed = [];
for (const scale of scales) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  const r = spawnSync(electron, [path.join(__dirname, 'test-helper.cjs')], {
    stdio: 'inherit',
    timeout: RUN_TIMEOUT_MS,
    env: { ...process.env, YD_SCALE: scale === 'os' ? '' : scale, YD_TEST_PROFILE: profile, YD_TEST_OUT: outFor(scale) },
  });
  if (r.error) console.log(`[test-helper] x${scale} 실행 실패: ${r.error.message}`);
  if (r.status !== 0) failed.push(scale);
  if (!removeDir(profile)) console.log(`[test-helper] 임시 프로필 삭제 실패(다음 실행 때 정리): ${profile}`);
}
const label = (s) => (s === 'os' ? 'OS 배율' : 'x' + s);
console.log(failed.length ? `[test-helper] 실패한 배율: ${failed.map(label).join(', ')}` : `[test-helper] ${scales.map(label).join(', ')} 모두 통과`);
process.exit(failed.length ? 1 : 0);

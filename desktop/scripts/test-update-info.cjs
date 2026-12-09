// 트레이 업데이트 표시 로직(#113, update-info.cjs) 테스트. electron 없이 node 로 돎.
// 실행: node scripts/test-update-info.cjs (npm run test:helper 가 먼저 실행함)
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');

let failed = 0;
let passed = 0;
function t(name, fn) {
  try { fn(); passed++; } catch (e) { failed++; console.log(`  ✗ ${name}: ${e.message}`); }
}

const info = require(path.join(__dirname, '..', 'update-info.cjs'));

t('버전 해석: 태그, v 접두, 숫자', () => {
  assert.deepEqual(info.parseVersion('tray-v0.15.0'), [0, 15, 0]);
  assert.deepEqual(info.parseVersion('v1.2.3'), [1, 2, 3]);
  assert.deepEqual(info.parseVersion('0.14.0'), [0, 14, 0]);
  assert.equal(info.parseVersion('web-v0.12.0'), null); // 웹 태그는 트레이 버전 아님
  assert.equal(info.parseVersion('weird'), null);
  assert.equal(info.parseVersion(undefined), null);
});

t('새 버전 비교(자릿수별 숫자 비교)', () => {
  assert.equal(info.isNewer('0.15.0', '0.14.0'), true);
  assert.equal(info.isNewer('0.14.10', '0.14.9'), true);
  assert.equal(info.isNewer('1.0.0', '0.99.99'), true);
  assert.equal(info.isNewer('0.14.0', '0.14.0'), false);
  assert.equal(info.isNewer('0.13.9', '0.14.0'), false);
  assert.equal(info.isNewer(null, '0.14.0'), false);
});

t('릴리스 JSON 에서 트레이 버전', () => {
  assert.equal(info.releaseVersion({ tag_name: 'tray-v0.15.0' }), '0.15.0');
  assert.equal(info.releaseVersion({ tag_name: 'web-v0.12.0' }), null);
  assert.equal(info.releaseVersion(null), null);
});

t('메뉴 머리 글자', () => {
  assert.equal(info.trayLabel('0.14.0'), 'Yacht Dice v0.14.0');
});

const base = { current: '0.14.0', packaged: true, platform: 'win32', state: 'idle', ready: false, readyVersion: null, macLatest: null };
t('개발 실행은 dev', () => {
  const v = info.updateView({ ...base, packaged: false });
  assert.equal(v.status, 'dev');
  assert.equal(v.action, null);
  assert.equal(v.current, '0.14.0');
});
t('Windows: 받아 두면 설치', () => {
  const v = info.updateView({ ...base, ready: true, readyVersion: '0.15.0', state: 'checking' });
  assert.deepEqual([v.status, v.newVersion, v.action], ['ready', '0.15.0', 'install']);
});
t('Windows: 확인 중, 받는 중, 최신', () => {
  assert.equal(info.updateView({ ...base, state: 'checking' }).status, 'checking');
  assert.equal(info.updateView({ ...base, state: 'downloading' }).status, 'downloading');
  const v = info.updateView(base);
  assert.deepEqual([v.status, v.action], ['latest', null]);
});
const mac = { ...base, platform: 'darwin' };
t('macOS: 새 릴리스가 있으면 받기', () => {
  const v = info.updateView({ ...mac, macLatest: '0.15.0' });
  assert.deepEqual([v.status, v.newVersion, v.action], ['available', '0.15.0', 'download']);
});
t('macOS: 같거나 낮으면 최신, 확인 못 했으면 unknown', () => {
  assert.equal(info.updateView({ ...mac, macLatest: '0.14.0' }).status, 'latest');
  assert.equal(info.updateView({ ...mac, macLatest: null }).status, 'unknown');
});
t('macOS dmg 받기 주소는 latest 릴리스', () => {
  assert.match(info.MAC_DMG_URL, /^https:\/\/github\.com\/khkim3115\/YachtDice_Helper\/releases\/latest\/download\/YachtDice-Tray\.dmg$/);
  assert.match(info.LATEST_RELEASE_API, /^https:\/\/api\.github\.com\/repos\/khkim3115\/YachtDice_Helper\/releases\/latest$/);
});

console.log(`[test-update-info] ${passed}/${passed + failed} 통과`);
process.exit(failed ? 1 : 0);

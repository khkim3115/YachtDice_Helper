// 트레이 버전, 업데이트 표시 로직(#113). electron 없이 쓰는 순수 함수만 둠(main.js 가 씀, scripts/test-update-info.cjs 가 검사).
'use strict';

const REPO = 'khkim3115/YachtDice_Helper';
// macOS 는 서명이 없어 자동 업데이트를 못 써서 최신 릴리스 정보로 새 버전만 알리고 dmg 를 받게 함.
const LATEST_RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;
const MAC_DMG_URL = `https://github.com/${REPO}/releases/latest/download/YachtDice-Tray.dmg`;

/** 'tray-v0.15.0', 'v0.15.0', '0.15.0' 을 [주, 부, 수] 로. 웹 태그(web-v)나 모르는 값은 null. */
function parseVersion(v) {
  const m = /^(?:tray-v|v)?(\d+)\.(\d+)\.(\d+)$/.exec(String(v == null ? '' : v).trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** a 가 b 보다 새 버전인가. 해석 못 하면 false. */
function isNewer(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** GitHub 최신 릴리스 JSON 의 트레이 버전('0.15.0'). 트레이 태그가 아니면 null. */
function releaseVersion(json) {
  const p = parseVersion(json && json.tag_name);
  return p ? p.join('.') : null;
}

/** 트레이 메뉴 머리, 툴팁 글자. */
function trayLabel(current) {
  return `Yacht Dice v${current}`;
}

/**
 * 팝업에 보낼 업데이트 표시 상태.
 * status: dev(개발 실행) | latest | checking | downloading | ready(Windows 받아 둠) | available(macOS 새 릴리스) | unknown(macOS 확인 못 함)
 * action: install(Windows 설치하고 다시 시작) | download(macOS dmg 받기) | null
 */
function updateView({ current, packaged, platform, state, ready, readyVersion, macLatest }) {
  const v = { current, status: 'latest', newVersion: null, action: null };
  if (!packaged) return { ...v, status: 'dev' };
  if (platform === 'win32') {
    if (ready) return { ...v, status: 'ready', newVersion: readyVersion || null, action: 'install' };
    if (state === 'checking' || state === 'downloading') return { ...v, status: state };
    return v;
  }
  if (!macLatest) return { ...v, status: 'unknown' };
  if (isNewer(macLatest, current)) return { ...v, status: 'available', newVersion: macLatest, action: 'download' };
  return v;
}

module.exports = { LATEST_RELEASE_API, MAC_DMG_URL, parseVersion, isNewer, releaseVersion, trayLabel, updateView };

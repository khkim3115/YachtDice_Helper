// electron-builder beforePack 훅(#72). 어떤 경로로 electron-builder 를 실행해도(npm run dist, npx electron-builder --dir 등)
// 패키지에 넣기 전에 엔진 번들과 가치 테이블을 보장함. 예외를 던지면 electron-builder 가 빌드를 멈춤.
//   1) build-engine.cjs 를 새 프로세스로 실행: vendor/yd-engine.js 를 지금 소스로 다시 만들고 테이블 크기, 메타, KNOWN 을 점검
//      (require 로 부르면 모듈 캐시 때문에 아키텍처별 두 번째 호출에서 다시 돌지 않음)
//   2) build.files, extraResources 에 적힌 소스가 모두 있는지 확인. electron-builder 는 없는 소스를 경고 없이 건너뜀
//      (2026-12-08 확인: 엔진 번들이나 V.bin 이 없어도 종료코드 0 으로 패키지가 만들어짐)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const DESKTOP = path.join(__dirname, '..');
const isPlain = (p) => typeof p === 'string' && !/[*?!{}[\]]/.test(p); // 글롭이 아닌 경로만 존재 확인

// 항목은 문자열 경로이거나 { from, filter } 모양. electron-builder 가 넘기는 설정에선 files 가 [{ filter: [...] }] 로
// 정리돼 있음(from 이 없으면 앱 폴더). extraResources 는 from 이 꼭 있음
function missingIn(entries, defaultFrom, missing) {
  const exists = (p) => fs.existsSync(path.join(DESKTOP, p));
  for (const e of entries || []) {
    if (typeof e === 'string') { if (isPlain(e) && !exists(e)) missing.push(e); continue; }
    if (!e || typeof e !== 'object') continue;
    const from = e.from === undefined ? defaultFrom : e.from;
    if (!isPlain(from)) continue;
    if (!exists(from)) { missing.push(from); continue; }
    for (const name of [].concat(e.filter || [])) if (isPlain(name) && !exists(path.join(from, name))) missing.push(path.posix.join(from, name));
  }
}

function missingSources(config) {
  const missing = [];
  missingIn(config.files, '.', missing);
  missingIn(config.extraResources, undefined, missing);
  return missing;
}

exports.default = async function beforePack(context) {
  execFileSync(process.execPath, [path.join(__dirname, 'build-engine.cjs')], { stdio: 'inherit' });
  // 명령줄 -c 로 바뀐 설정까지 반영된 값을 우선 씀
  const config = (context && context.packager && context.packager.config) || require(path.join(DESKTOP, 'package.json')).build;
  const missing = missingSources(config);
  if (missing.length) throw new Error('[before-pack] 패키지에 넣을 파일이 없음(electron-builder 는 경고 없이 건너뜀): ' + missing.join(', '));
  console.log('[before-pack] 엔진 번들, 가치 테이블, 패키지 소스 확인 OK');
};

exports.missingSources = missingSources;

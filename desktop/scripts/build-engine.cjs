// 웹 헬퍼 엔진(src/engine + src/core)을 트레이 렌더러(popup.html)용 단일 클래식 스크립트로 번들한다(#69).
// 출력: vendor/yd-engine.js — IIFE, 전역 `YDEngine` 하나만 노출(popup.html 의 공유 전역 스코프와 충돌 방지).
// gitignore 대상이며 npm start, npm run test:helper, electron-builder beforePack 훅(scripts/before-pack.cjs, npm run dist 포함)이
// 매번 새로 만듦. 그래서 웹 엔진과 항상 같은 소스임(#72).
// 가치 테이블(../public/V*.bin)은 electron-builder extraResources 로 동봉된다. 여기서 막는 것(실패 시 빌드 중단, #72):
//   테이블 크기, 테이블이 지금 소스로 만든 것인지(scripts/table-meta.cjs 메타 대조: 테이블을 만드는 소스만 바뀌었거나
//   테이블만 바뀌면 실패), 알려진 값(KNOWN) 재현, 엔진 번들에 npm 패키지가 섞이지 않았는지.
// 못 막는 것: 소스와 테이블을 함께 잘못 바꾼 경우는 KNOWN 값과 웹 쪽 테스트(solver.test.ts 등)에 맡김.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..', '..'); // 저장소 루트
const OUT = path.join(__dirname, '..', 'vendor', 'yd-engine.js');
const fail = (msg) => { throw new Error('[build-engine] ' + msg); };

// 1) 가치 테이블 존재, 크기. electron-builder 는 없는 extraResources 소스를 경고 없이 건너뛰므로 여기서 막음.
const TABLES = { default: ['V.bin', 1048576], additional: ['V.additional.bin', 4194304] };
const V = {};
for (const [preset, [file, bytes]] of Object.entries(TABLES)) {
  const p = path.join(ROOT, 'public', file);
  if (!fs.existsSync(p)) fail(`가치 테이블 없음: ${p}`);
  const buf = fs.readFileSync(p);
  if (buf.length !== bytes) fail(`${file} 크기 불일치: ${buf.length} B (기대 ${bytes} B)`);
  V[preset] = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
}

// 1-2) 테이블이 지금 소스로 만든 것인지(#72). 룰, 상태 인덱스, 주사위 조합, precompute 를 바꾸고 테이블을 다시 안 만들면 실패
const tableMeta = require(path.join(ROOT, 'scripts', 'table-meta.cjs'));
for (const preset of Object.keys(TABLES)) {
  const problems = tableMeta.check(ROOT, preset);
  if (problems.length) fail(`가치 테이블이 지금 소스와 맞지 않음(${preset}):\n  - ${problems.join('\n  - ')}`);
}

// 1-3) 알려진 값(단일 출처, #72). 룰을 일부러 바꿔 테이블을 다시 만들었으면 여기만 고침.
//      번들에 TABLE_SANITY 로 넣어 popup.html(테이블 로드 점검)과 main.js(YD_SMOKE)가 같은 값을 씀.
//      index: 빈 카드 상태 번호, value: 그 상태의 최적 기대 평균, probe: 추천 1건(번들 엔진이 웹 엔진과 같은 답인지)
const KNOWN = {
  default: {
    index: 0, value: 191.7609,
    probe: { card: { scores: {}, masterCells: [] }, dice: [1, 2, 3, 4, 6], rerolls: 2, efs: 188.9306, hold: 'true,true,true,true,false', best: 'smallStraight' },
  },
  // 추가 룰: 요트의 달인 칸(sixes)은 masterCells 에만. 트레이 어댑터와 같은 카드 모양
  additional: {
    index: 1, value: 227.2057,
    probe: { card: { scores: { yacht: 50, fourKind: 24 }, masterCells: ['sixes'] }, dice: [2, 3, 4, 5, 5], rerolls: 1, efs: 357.106 },
  },
};
const near = (a, b) => Math.abs(a - b) < 0.01;
const TABLE_SANITY = {}; // value 는 테이블의 실제 값(런타임은 읽은 테이블이 이 값과 같은지 봄)
for (const [preset, k] of Object.entries(KNOWN)) {
  const v = V[preset][k.index];
  if (!near(v, k.value)) fail(`${TABLES[preset][0]}[${k.index}]=${v} (기대 ≈${k.value}). 룰을 일부러 바꿨으면 KNOWN 을 고칠 것`);
  TABLE_SANITY[preset] = { index: k.index, value: v, probe: { card: k.probe.card, dice: k.probe.dice, rerolls: k.probe.rerolls, efs: k.probe.efs } };
}

// 2) 번들 — 순수 계산 모듈만 re-export. loadValueTable 은 fetch 를 쓰므로 제외(테이블 로드는 popup.html 이 직접).
const built = esbuild.buildSync({
  stdin: {
    contents: [
      "export { createAdvisor } from './engine/advisor';",
      "export { CATEGORY_IDS, DEFAULT_RULES, ADDITIONAL_RULES } from './core/rules';",
      "export { STATE_COUNT, STATE_COUNT_ADDITIONAL } from './core/stateIndex';",
      `export const TABLE_SANITY = ${JSON.stringify(TABLE_SANITY)};`,
    ].join('\n'),
    resolveDir: path.join(ROOT, 'src'),
    sourcefile: 'yd-engine-entry.ts',
    loader: 'ts',
  },
  bundle: true,
  format: 'iife',
  globalName: 'YDEngine',
  platform: 'browser',
  target: 'chrome130', // Electron 33 렌더러
  minify: true,
  legalComments: 'none',
  outfile: OUT,
  logLevel: 'warning',
  metafile: true,
});
// src/core, src/engine 은 npm 패키지 import 금지. 로컬은 루트 node_modules 로 빌드되지만 데스크톱 CI 엔 없어 그곳만 깨짐
const pkgInputs = Object.keys(built.metafile.inputs).filter((p) => p.includes('node_modules'));
if (pkgInputs.length) fail('엔진 번들에 npm 패키지가 섞임(src/core, src/engine 은 npm 패키지 import 금지): ' + pkgInputs.join(', '));

// 3) 자체 점검 — 빈 V8 영역(vm)에서 번들을 실행해 웹 엔진(TS 원본)과 같은 추천값이 나오는지 확인.
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(OUT, 'utf8'), ctx, { filename: 'yd-engine.js' });
const E = ctx.YDEngine;
if (!E || typeof E.createAdvisor !== 'function') fail('번들에 YDEngine.createAdvisor 가 없음');
if (E.STATE_COUNT !== V.default.length) fail(`STATE_COUNT(${E.STATE_COUNT}) ≠ V.bin 길이(${V.default.length})`);
if (E.STATE_COUNT_ADDITIONAL !== V.additional.length) fail(`STATE_COUNT_ADDITIONAL(${E.STATE_COUNT_ADDITIONAL}) ≠ V.additional.bin 길이(${V.additional.length})`);
if (JSON.stringify(E.TABLE_SANITY) !== JSON.stringify(TABLE_SANITY)) fail('번들의 TABLE_SANITY 가 넣은 값과 다름');
const kd = KNOWN.default.probe;
const a1 = E.createAdvisor(V.default, E.DEFAULT_RULES).advise(kd.card, kd.dice, kd.rerolls);
if (a1.holdMask.join() !== kd.hold || a1.bestCategory !== kd.best || !near(a1.expectedFinalScore, kd.efs)) {
  fail('기본 룰 점검 실패: ' + JSON.stringify({ hold: a1.holdMask, best: a1.bestCategory, efs: a1.expectedFinalScore }));
}
const ka = KNOWN.additional.probe;
const a2 = E.createAdvisor(V.additional, E.ADDITIONAL_RULES).advise(ka.card, ka.dice, ka.rerolls);
if (!near(a2.expectedFinalScore, ka.efs)) fail('추가 룰 점검 실패: efs=' + a2.expectedFinalScore);

console.log(`[build-engine] vendor/yd-engine.js ${fs.statSync(OUT).size} B · 자체 점검 OK`);

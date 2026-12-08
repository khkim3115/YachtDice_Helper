// 가치 테이블(public/V*.bin) 메타 기록과 점검(#72).
// 테이블을 만든 소스(precompute 진입점에서 상대 import 를 따라간 파일 전부)의 해시와 테이블 파일 해시를
// public/V.meta.json 에 테이블별로 남김. 트레이 build-engine 이 check 로 '소스를 바꾸고 테이블을 다시 안 만든' 상태를 잡음
// (트레이는 커밋된 테이블을 그대로 동봉하므로). 웹 배포는 prebuild 가 테이블을 늘 다시 만듦.
// 소스는 줄바꿈을 LF 로 맞춰 해시함(Windows 작업 사본 CRLF, CI LF 에서 같은 값). 시각 같은 값은 넣지 않아 다시 만들어도 같은 내용.
// CLI: node scripts/table-meta.cjs write default|additional   (npm run build:table, build:table:additional 이 부름)
//      node scripts/table-meta.cjs check [default|additional]  (점검만, 문제 있으면 종료코드 1)
// Node 내장 모듈만 씀. 데스크톱 CI 에는 루트 node_modules 가 없음.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const ENTRY = 'src/precompute/buildValueTable.ts';
const META = 'public/V.meta.json';
const TABLES = {
  default: { file: 'V.bin', bytes: 1048576, build: 'npm run build:table' },
  additional: { file: 'V.additional.bin', bytes: 4194304, build: 'npm run build:table:additional' },
};

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const rel = (root, abs) => path.relative(root, abs).split(path.sep).join('/');
const readText = (abs) => fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');

// 상대 import 경로를 실제 파일로. 못 찾으면 예외(새 import 형태를 조용히 빼먹지 않게)
function resolveImport(fromAbs, spec) {
  const base = path.resolve(path.dirname(fromAbs), spec);
  const cands = [base, base + '.ts', base + '.tsx', path.join(base, 'index.ts')];
  if (/\.js$/.test(base)) cands.push(base.replace(/\.js$/, '.ts'));
  for (const c of cands) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  throw new Error(`[table-meta] import 경로를 못 찾음: '${spec}' (${fromAbs})`);
}

// 진입점에서 상대 import 를 따라간 소스 목록(루트 기준 경로, 정렬). node: 같은 비상대 import 는 건너뜀
function collectInputs(root) {
  const seen = new Set();
  const stack = [path.join(root, ENTRY)];
  while (stack.length) {
    const abs = stack.pop();
    if (seen.has(abs)) continue;
    seen.add(abs);
    // 주석 안의 from '...' 은 무시
    const code = readText(abs).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const re = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;
    for (let m; (m = re.exec(code)); ) if (m[1].startsWith('.')) stack.push(resolveImport(abs, m[1]));
  }
  return [...seen].map((abs) => rel(root, abs)).sort();
}

function inputHashes(root) {
  const out = {};
  for (const f of collectInputs(root)) out[f] = sha256(readText(path.join(root, f)));
  return out;
}

function readMeta(root) {
  const p = path.join(root, META);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function write(root, preset) {
  const t = TABLES[preset];
  if (!t) throw new Error(`[table-meta] 프리셋 이름 오류: ${preset}`);
  const buf = fs.readFileSync(path.join(root, 'public', t.file));
  if (buf.length !== t.bytes) throw new Error(`[table-meta] ${t.file} 크기 ${buf.length} B (기대 ${t.bytes} B)`);
  const meta = readMeta(root) || {};
  const tables = Object.assign({}, meta.tables);
  tables[preset] = { file: t.file, bytes: buf.length, sha256: sha256(buf), inputs: inputHashes(root) };
  const sorted = {};
  for (const k of Object.keys(TABLES)) if (tables[k]) sorted[k] = tables[k];
  const next = { note: 'scripts/table-meta.cjs 가 npm run build:table(:additional) 때 기록함. 직접 고치지 않음', tables: sorted };
  const text = JSON.stringify(next, null, 2) + '\n';
  const metaPath = path.join(root, META);
  // 내용이 같으면 다시 쓰지 않음(Windows 작업 사본은 CRLF 라 LF 로 다시 쓰면 git status 에 빈 수정이 뜸)
  const cur = fs.existsSync(metaPath) ? fs.readFileSync(metaPath, 'utf8').replace(/\r\n/g, '\n') : null;
  if (cur !== text) fs.writeFileSync(metaPath, text);
  return next.tables[preset];
}

// 문제 목록(빈 배열이면 통과)
function check(root, preset) {
  const t = TABLES[preset];
  if (!t) return [`프리셋 이름 오류: ${preset}`];
  const fix = `루트에서 ${t.build} 로 다시 만들고 함께 커밋할 것: public/${t.file}, ${META}`;
  let meta;
  try { meta = readMeta(root); } catch (e) { return [`${META} 를 읽지 못함(${e.message}). ${fix}`]; }
  const m = meta && meta.tables && meta.tables[preset];
  if (!m) return [`${META} 에 ${preset} 기록 없음. ${fix}`];
  const problems = [];
  const tablePath = path.join(root, 'public', t.file);
  if (!fs.existsSync(tablePath)) return [`public/${t.file} 없음. ${fix}`];
  if (sha256(fs.readFileSync(tablePath)) !== m.sha256) problems.push(`public/${t.file} 이 메타에 기록된 테이블과 다름(테이블만 바뀌었거나 메타를 다시 안 씀)`);
  const now = inputHashes(root);
  const was = m.inputs || {};
  for (const f of Object.keys(now)) {
    if (!(f in was)) problems.push(`테이블을 만든 뒤 새로 쓰이는 소스: ${f}`);
    else if (was[f] !== now[f]) problems.push(`테이블을 만든 뒤 바뀐 소스: ${f}`);
  }
  for (const f of Object.keys(was)) if (!(f in now)) problems.push(`테이블을 만든 뒤 빠진 소스: ${f}`);
  if (problems.length) problems.push(fix);
  return problems;
}

module.exports = { ENTRY, META, TABLES, collectInputs, inputHashes, write, check };

if (require.main === module) {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'write' && args.length === 1) {
    const m = write(ROOT, args[0]);
    console.log(`[table-meta] ${META} 의 ${args[0]} 기록: ${m.file} sha256 ${m.sha256.slice(0, 12)}…, 소스 ${Object.keys(m.inputs).length}개`);
  } else if (cmd === 'check') {
    let bad = 0;
    for (const preset of args.length ? args : Object.keys(TABLES)) {
      const problems = check(ROOT, preset);
      console.log(problems.length ? `[table-meta] ${preset}: 불일치\n  - ${problems.join('\n  - ')}` : `[table-meta] ${preset}: 소스와 일치`);
      if (problems.length) bad++;
    }
    process.exit(bad ? 1 : 0);
  } else {
    console.log('사용법: node scripts/table-meta.cjs write default|additional / check [default|additional]');
    process.exit(1);
  }
}

// 트레이 헬퍼(#69) 페이지 내부 테스트 — scripts/test-helper.cjs 가 popup.html 에 주입해 단계별로 실행한다.
// popup.html 의 전역(state·render·helper*·mp* 등)을 직접 다룬다. 공용 도우미는 전역 이름 충돌을 피하려
// window.__ydT 하나에, 단계는 window.__ydTest.<단계> 에 둔다. 각 단계는 [{ name, ok, detail }] 를 돌려준다.
window.__ydT = (() => {
  const $ = (s) => document.querySelector(s);
  function collector() {
    const list = [];
    function check(name, cond, detail) {
      list.push(cond ? { name, ok: true } : { name, ok: false, detail: detail === undefined ? undefined : String(detail) });
    }
    return { list, check };
  }
  // 헬퍼 요약 줄 읽기.
  function line(id) {
    const el = $(id);
    return { hidden: el.classList.contains('hidden'), muted: el.classList.contains('muted'), act: el.querySelector('.act').textContent, exp: el.querySelector('.exp').textContent };
  }
  // 창(문서)이 스크롤되지 않는지 — 프레임 없는 고정 크기 창이라 넘치면 스크롤이 생긴다.
  function fits() { const se = document.scrollingElement; return se.scrollHeight <= se.clientHeight && window.scrollY === 0; }
  function sizeOf() { const se = document.scrollingElement; return se.scrollHeight + '/' + se.clientHeight; }
  function key(code, k, extra) {
    document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ code, key: k, bubbles: true, cancelable: true }, extra || {})));
  }
  function setHelper(on) { if (helperOn !== on) toggleHelper(); }
  // 솔로 상태 주입(지정 필드만 덮어씀) 후 다시 그리기.
  function soloState(o) {
    state = Object.assign({ dice: [1, 1, 1, 1, 1], held: [false, false, false, false, false], rolls: 3, rolled: false, filled: {}, master: [], turn: 0 }, o);
    render();
  }
  function marks(sel) { return [...document.querySelectorAll(sel)].map((d) => d.classList.contains('rec')).join(); }
  // fetch 를 가로채 URL 에 needle 이 든 호출 수를 센다(리더보드 등록 2차 방어 검증 — 네트워크 없이).
  function stubFetch(needle) {
    const real = window.fetch;
    const s = { calls: 0, restore() { window.fetch = real; } };
    window.fetch = (url, opts) => {
      if (String(url).includes(needle)) { s.calls++; return Promise.resolve(new Response('{}', { status: 200 })); }
      return real(url, opts);
    };
    return s;
  }
  // 요소가 창 안에 다 보이는지(가로, 세로)
  function inView(el) {
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
  }
  // 결과 화면 평균 줄 검사: 줄별 문구, 항목(.avg-seg)이 두 줄로 끊기지 않음, 한 줄 안 항목이 같은 높이, 창 안
  function avgLineChecks(check, sel, want) {
    const rows = [...$(sel).children];
    const got = rows.map((r) => r.textContent);
    check(sel + ' 줄 문구', got.join('|') === want.join('|'), got.join(' / '));
    const segs = [...$(sel).querySelectorAll('.avg-seg')];
    check(sel + ' 항목 안 줄바꿈 없음', segs.length > 0 && segs.every((s) => s.getClientRects().length === 1),
      segs.map((s) => s.textContent + ':' + s.getClientRects().length).join(', '));
    check(sel + ' 줄마다 한 줄', rows.every((r) => {
      const tops = [...r.querySelectorAll('.avg-seg')].map((s) => Math.round(s.getBoundingClientRect().top));
      return tops.every((t) => t === tops[0]);
    }), rows.map((r) => r.getBoundingClientRect().height).join(','));
    check(sel + ' 창 안', segs.every(inView), segs.map((s) => JSON.stringify(s.getBoundingClientRect())).join(' '));
  }
  return { $, collector, line, fits, sizeOf, key, setHelper, soloState, marks, stubFetch, inView, avgLineChecks };
})();
window.__ydTest = window.__ydTest || {};

// ── 단계 solo: 표시·값·표시자·레이아웃·H 키·비정상 입력·로드 실패 (270×358) ──
window.__ydTest.solo = async () => {
  const { $, collector, line, fits, sizeOf, key, setHelper, soloState, marks } = window.__ydT;
  const { list, check } = collector();
  showScreen('solo');
  document.documentElement.dataset.theme = 'dark';

  // 0) 엔진 번들 + 카테고리 순서(V.bin 비트 인덱스) 일치
  check('엔진 번들 로드', typeof window.YDEngine === 'object' && typeof YDEngine.createAdvisor === 'function');
  check('ENGINE_IDS = CATEGORY_IDS', !!window.YDEngine && YDEngine.CATEGORY_IDS.join() === ENGINE_IDS.join());

  // 1) 기본 OFF — 줄 숨김, 버튼 ◇
  setSoloPreset('default');
  setHelper(false);
  check('OFF: 헬퍼 줄 숨김', line('#helper-line').hidden);
  check('OFF: 버튼 ◇ · aria-pressed=false', $('#helper-solo').textContent.includes('◇') && $('#helper-solo').getAttribute('aria-pressed') === 'false');

  // 2) ON — 저장 + (첫 로드 중) 로딩 문구 → 로드 완료 후 굴리기 전 안내
  setHelper(true);
  check('ON: yd_helper=1 저장', localStorage.getItem('yd_helper') === '1');
  check('ON: 버튼 ◆ · on', $('#helper-solo').textContent.includes('◆') && $('#helper-solo').classList.contains('on'));
  check('ON 직후: 로딩 문구', line('#helper-line').act === '헬퍼 데이터 로딩 중…', line('#helper-line').act);
  await helperLoad('default');
  check('기본 테이블 ready', helperTables.default.status === 'ready', helperTables.default.status);
  let L = line('#helper-line');
  check('굴리기 전: 안내 문구(흐림)', !L.hidden && L.muted && L.act === '주사위를 굴리면 최적의 수를 추천해 드려요.', L.act);

  // 3) 리롤 추천 — 기본 룰 빈 카드 [1,2,3,4,6], 굴림 2회 남음(엔진: 1·2·3·4 보관, +3.9192, 188.9306)
  soloState({ dice: [1, 2, 3, 4, 6], rolls: 2, rolled: true });
  L = line('#helper-line');
  check('리롤 문구', L.act === '1, 2, 3, 4 보관하고 다시 굴리기 · +3.9', L.act);
  check('예상 189', L.exp === '예상 189', L.exp);
  check('추천 보관 밑줄 1~4번', marks('#dice .die') === 'true,true,true,true,false', marks('#dice .die'));
  check('리롤 추천 땐 칸 표시 없음', document.querySelectorAll('#cats .cat.rec').length === 0);

  // 4) 다중집합 표시 — [1,1,2,3,4] 는 1을 하나만 보관(엔진 hold 10111). 두 번째 1을 이미 고정했으면 그쪽을 표시.
  soloState({ dice: [1, 1, 2, 3, 4], held: [false, true, false, false, false], rolls: 2, rolled: true });
  check('이미 고정한 같은 눈 우선 표시', marks('#dice .die') === 'false,true,true,true,true', marks('#dice .die'));

  // 5) 지금 기록 — [6,6,6,6,6], 굴림 0회 남음 → 요트 50(엔진 225.3394)
  soloState({ dice: [6, 6, 6, 6, 6], rolls: 0, rolled: true });
  L = line('#helper-line');
  check('지금 기록 문구', L.act === '지금 요트에 기록 · 50점', L.act);
  check('예상 225', L.exp === '예상 225', L.exp);
  check('요트 칸만 테두리', document.querySelectorAll('#cats .cat')[11].classList.contains('rec') && document.querySelectorAll('#cats .cat.rec').length === 1);
  check('지금 기록 땐 주사위 표시 없음', document.querySelectorAll('#dice .die.rec').length === 0);

  // 6) 추가 룰 — 요트의 달인 칸은 masterCells 에만(엔진 357.106; 순진 변환이면 492)
  setSoloPreset('additional');
  await helperLoad('additional');
  check('추가 테이블 ready', helperTables.additional.status === 'ready', helperTables.additional.status);
  soloState({ dice: [2, 3, 4, 5, 5], rolls: 1, rolled: true, filled: { yacht: 50, sixes: 100, fourkind: 24 }, master: ['sixes'], turn: 3 });
  check('어댑터: 달인 칸 분리', JSON.stringify(soloEngineCard()) === JSON.stringify({ scores: { fourKind: 24, yacht: 50 }, masterCells: ['sixes'] }), JSON.stringify(soloEngineCard()));
  L = line('#helper-line');
  check('추가 룰 문구', L.act === '2, 3, 4, 5 보관하고 다시 굴리기 · +7.3', L.act);
  check('추가 룰 예상 357', L.exp === '예상 357', L.exp);

  // 7) 요트의 달인 윈드폴 — 요트 50 기록 + 5개 같은 눈 → 원 칸에 +100(엔진 360.5238)
  soloState({ dice: [3, 3, 3, 3, 3], rolls: 2, rolled: true, filled: { yacht: 50 }, turn: 1 });
  L = line('#helper-line');
  check('윈드폴 문구', L.act === '요트의 달인! 원 칸에 기록 · +100', L.act);
  check('윈드폴 예상 361', L.exp === '예상 361', L.exp);
  check('윈드폴 칸 테두리(원)', document.querySelectorAll('#cats .cat')[0].classList.contains('rec'));

  // 8) 레이아웃 — 두 테마 × 최악 상태들(추가 룰 힌트 + 헬퍼 줄)
  const layoutStates = [
    ['추가 룰 4/4 ✓ +50 + 헬퍼', 'additional', { dice: [2, 3, 4, 5, 5], rolls: 1, rolled: true, filled: { fourkind: 24, fullhouse: 25, small: 15, large: 30 }, turn: 4 }],
    ['추가 룰 달인 안내 + 헬퍼', 'additional', { dice: [3, 3, 3, 3, 3], rolls: 2, rolled: true, filled: { yacht: 50 }, turn: 1 }],
    ['기본 룰 리롤 + 헬퍼', 'default', { dice: [1, 2, 3, 4, 6], rolls: 2, rolled: true }],
  ];
  for (const theme of ['dark', 'light']) {
    document.documentElement.dataset.theme = theme;
    for (const [name, preset, st] of layoutStates) {
      if (soloPreset !== preset) setSoloPreset(preset);
      await helperLoad(preset);
      soloState(st);
      check(`레이아웃 ${theme} · ${name}: 스크롤 없음`, fits() && !line('#helper-line').hidden, sizeOf());
    }
  }
  document.documentElement.dataset.theme = 'dark';

  // 9) H 키 — 토글, Ctrl+H 무시, 한글 IME('ㅗ'·Process 조합)도 동작, 물리 H 가 'y' 를 내면(비QWERTY) 식스 단축키 우선
  setSoloPreset('default');
  setHelper(false);
  key('KeyH', 'h');
  check('H → ON', helperOn === true);
  key('KeyH', 'h', { ctrlKey: true });
  check('Ctrl+H 무시', helperOn === true);
  key('KeyH', 'ㅗ');
  check('IME ㅗ(KeyH) → OFF', helperOn === false);
  key('KeyH', 'Process', { isComposing: true });
  check('IME 조합 중(Process) → ON', helperOn === true);
  setHelper(false);
  soloState({ dice: [6, 6, 6, 1, 2], rolls: 2, rolled: true });
  key('KeyH', 'y');
  check("물리 H 가 'y' → 식스 기록(토글 안 함)", state.filled.sixes === 18 && helperOn === false, JSON.stringify(state.filled));
  $('#over').classList.remove('hidden');
  key('KeyH', 'h');
  check('게임오버 오버레이 중 H 무시', helperOn === false);
  $('#over').classList.add('hidden');

  // 10) 비정상 엔진 입력 — 조언 null, 예외 없음
  await helperLoad('default');
  let threw = false, r1, r2, r3;
  try {
    r1 = helperAdvise('default', { scores: {}, masterCells: [] }, [0, 0, 0, 0, 0], 2);
    r2 = helperAdvise('default', { scores: {}, masterCells: [] }, [], 2);
    r3 = helperAdvise('default', { scores: {}, masterCells: [] }, [1, 2, 3, 4, 5], 3);
  } catch (_) { threw = true; }
  check('비정상 입력: null · 예외 없음', !threw && r1 === null && r2 === null && r3 === null, JSON.stringify([threw, r1, r2, r3]));

  // 11) 로드 실패 — 테이블이 없으면 오류 문구, 게임은 계속
  const savedUrl = HELPER_TABLE.additional.url;
  HELPER_TABLE.additional.url = '../public/__missing__.bin';
  helperTables.additional = { status: 'idle', advisor: null, promise: null };
  setHelper(true);
  setSoloPreset('additional');
  await helperLoad('additional');
  L = line('#helper-line');
  check('로드 실패: 오류 문구(흐림)', helperTables.additional.status === 'error' && L.act === '헬퍼 데이터를 불러오지 못했습니다' && L.muted, L.act);
  soloState({ dice: [1, 2, 3, 4, 5], rolls: 2, rolled: true });
  check('로드 실패여도 12칸 기록 가능', document.querySelectorAll('#cats .cat.able').length === 12);
  HELPER_TABLE.additional.url = savedUrl;
  helperTables.additional = { status: 'idle', advisor: null, promise: null };

  // 12) 테이블 점검 값(#72): 번들의 TABLE_SANITY 하나만 쓰고, 읽은 테이블과 안 맞으면 오류
  const TS = window.YDEngine && YDEngine.TABLE_SANITY;
  check('번들 TABLE_SANITY: 프리셋 2개 기준값, 추천 1건', !!TS && ['default', 'additional'].every((p) => TS[p] && Number.isInteger(TS[p].index) && typeof TS[p].value === 'number' && TS[p].probe && Array.isArray(TS[p].probe.dice) && typeof TS[p].probe.efs === 'number'), JSON.stringify(TS));
  check('popup 에 기준값 따로 없음', !('sanity' in HELPER_TABLE.default) && !('sanity' in HELPER_TABLE.additional));
  if (TS) {
    const savedValue = TS.additional.value;
    TS.additional.value = savedValue + 1;
    helperTables.additional = { status: 'idle', advisor: null, promise: null };
    await helperLoad('additional');
    check('기준값과 다른 테이블이면 error', helperTables.additional.status === 'error', helperTables.additional.status);
    TS.additional.value = savedValue;
    helperTables.additional = { status: 'idle', advisor: null, promise: null };
    await helperLoad('additional');
    check('기준값을 되돌리면 ready', helperTables.additional.status === 'ready', helperTables.additional.status);
    // 추천 1건이 번들 기대값과 같음(main.js YD_SMOKE 와 같은 계산)
    for (const p of ['default', 'additional']) {
      await helperLoad(p);
      const pr = TS[p].probe;
      const a = helperTables[p].advisor;
      const efs = a ? a.advise(pr.card, pr.dice, pr.rerolls).expectedFinalScore : null;
      check(`${p} 추천 1건 기대값 = TABLE_SANITY.probe.efs`, efs !== null && Math.abs(efs - pr.efs) < 0.01, efs);
    }
  }

  // 정리
  setHelper(false);
  setSoloPreset('default');
  return list;
};

// ── 단계 governance: 실격 시점·유지·해제, 게임오버·평균·등록 2차 방어 (270×358) ──
window.__ydTest.governance = async () => {
  const { $, collector, key, setHelper, soloState, stubFetch, inView, avgLineChecks } = window.__ydT;
  const { list, check } = collector();
  showScreen('solo');
  setSoloPreset('default');
  setHelper(false);
  await helperLoad('default');
  const ELEVEN = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, choice: 20, fourkind: 20, fullhouse: 20, small: 15, large: 30 };
  const bucket = () => JSON.stringify(avgStats['solo:default']);

  // a) 굴리기 전 ON→OFF 는 실격 아님(조언이 표시된 적 없음)
  reset();
  setHelper(true);
  setHelper(false);
  key('Space', ' ');
  check('굴리기 전 켰다 끄면 실격 아님', helperUsed === false && state.rolled === true);
  // b) 굴린 상태에서 ON → 조언이 표시되는 순간 실격
  setHelper(true);
  check('조언 표시 → helperUsed', helperUsed === true);
  // c) OFF 해도 유지
  setHelper(false);
  check('OFF 후에도 유지', helperUsed === true);
  // d) 되돌리기로 안 풀림
  pick(CATS[6]);
  undo();
  check('되돌리기 후에도 유지', helperUsed === true && undoUsed === true);
  // e) 새 게임·룰 전환(reset)으로만 해제
  $('#new').click();
  check('새 게임 → 해제', helperUsed === false && undoUsed === false);
  soloState({ dice: [1, 2, 3, 4, 6], rolls: 2, rolled: true });
  setHelper(true);
  check('(룰 전환 전) 실격', helperUsed === true);
  setSoloPreset('additional');
  check('룰 전환 → 해제', helperUsed === false);
  setSoloPreset('default');
  setHelper(false);

  // f) 게임오버 — 헬퍼 사용 게임: 등록 UI 숨김 + 사유, 평균 미집계 + 배지, submitScore 2차 방어
  reset();
  avgIncludeThisGame = true;
  soloState({ dice: [6, 6, 6, 6, 6], rolls: 2, rolled: true, filled: { ...ELEVEN }, turn: 11 });
  setHelper(true); // 조언 표시 → 실격
  check('(게임오버 전) 실격', helperUsed === true);
  let before = bucket();
  pick(CATS[11]); // 요트 → 12칸 → gameOver
  check('게임오버 표시', !$('#over').classList.contains('hidden'));
  check('등록 UI 숨김', $('#lb-name').style.display === 'none' && $('#lb-submit').style.display === 'none');
  check('사유: 헬퍼 사용', $('#lb-msg').textContent === '헬퍼 사용 — 리더보드 등록 제외', $('#lb-msg').textContent);
  check('평균 미집계', avgCounted === false && bucket() === before, bucket());
  check('평균 배지: 헬퍼', $('#avg-line').textContent.endsWith('평균 미반영(헬퍼)'), $('#avg-line').textContent);
  const net = stubFetch('submit_score');
  $('#lb-name').value = 'tester';
  await submitScore();
  check('submitScore 2차 방어(네트워크 호출 0)', net.calls === 0, net.calls);
  net.restore();
  // g) 헬퍼 + 되돌리기 사유
  undo(); // 게임오버에서 되돌리기 → 12번째 턴 복귀(undoUsed)
  pick(CATS[11]);
  check('사유: 헬퍼·되돌리기', $('#lb-msg').textContent === '헬퍼·되돌리기 사용 — 리더보드 등록 제외', $('#lb-msg').textContent);
  check('평균 배지: 헬퍼·되돌리기', $('#avg-line').textContent.endsWith('평균 미반영(헬퍼·되돌리기)'), $('#avg-line').textContent);
  // h) 부분 반영(중도 '새로')도 제외 — 3칸 이상 진행 + 포함 ON 이어도
  reset();
  avgIncludeThisGame = true;
  soloState({ dice: [1, 1, 2, 3, 4], rolls: 2, rolled: true, filled: { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15 }, turn: 5 });
  check('(부분 반영 전) 실격', helperUsed === true);
  before = bucket();
  $('#new').click(); // avgCommitOutgoing → 헬퍼 게임이라 건너뜀
  check('부분 반영 제외', bucket() === before, bucket());
  // i) 대조군 — 헬퍼 미사용 게임은 정상(등록 UI 노출 + 평균 반영)
  setHelper(false);
  reset();
  avgIncludeThisGame = true;
  soloState({ dice: [6, 6, 6, 6, 6], rolls: 2, rolled: true, filled: { ...ELEVEN }, turn: 11 });
  before = bucket();
  pick(CATS[11]);
  check('대조: 등록 UI 노출', $('#lb-name').style.display === '' && $('#lb-msg').textContent === '');
  check('대조: 평균 반영', avgCounted === true && bucket() !== before, bucket());
  check('대조: 배지 반영됨', $('#avg-line').textContent.endsWith('평균 반영됨'), $('#avg-line').textContent);
  // j) 평균 줄: 소수 2자리, 줄 나눔, 항목 안 줄바꿈 없음, 창 안에 들어옴
  const savedSolo = avgStats['solo:default'];
  avgStats['solo:default'] = { count: 3252, sum: 700383, best: 524, partialCount: 3 }; // 215.3699...
  renderAvg();
  avgLineChecks(check, '#avg-line', ['내 평균 215.37', '3252판 (미완료 3)\u00a0· 최고 524', '평균 반영됨']);
  check('평균 줄: 결과 카드 창 안', inView($('#over .overcard')), JSON.stringify($('#over .overcard').getBoundingClientRect()));
  avgStats['solo:default'] = { count: 4, sum: 860, best: 300, partialCount: 0 };
  renderAvg();
  avgLineChecks(check, '#avg-line', ['내 평균 215.00', '4판\u00a0· 최고 300', '평균 반영됨']);
  avgStats['solo:default'] = avgEmptyBucket();
  renderAvg();
  avgLineChecks(check, '#avg-line', ['기록 없음', '평균 반영됨']);
  avgStats['solo:default'] = savedSolo;
  renderAvg();

  // 정리
  reset();
  setHelper(false);
  return list;
};

// ── 단계 mp: 표시 조건·값·메모·H 키·레이아웃·로비 줄·방 만들기·게임오버 게이트 (270×380) ──
window.__ydTest.mp = async () => {
  const { $, collector, line, fits, sizeOf, key, setHelper, marks, stubFetch, inView, avgLineChecks } = window.__ydT;
  const { list, check } = collector();
  setHelper(true);
  await helperLoad('default');
  helperUsed = false; // 멀티가 솔로 실격 플래그를 건드리지 않는지 확인용
  // 서버 응답 모양 그대로 상태 주입(네트워크 없음)
  mpUserId = 'u-me';
  mpPlayers = [
    { id: 'p0', userId: 'u-me', seat: 0, displayName: '나', isHost: true, connected: true, scorecard: { scores: { ones: 3, twos: 6, choice: 22 } } },
    { id: 'p1', userId: 'u-op', seat: 1, displayName: '상대', isHost: false, connected: true, scorecard: { scores: {} } },
  ];
  recomputeMySeat();
  const baseRoom = { id: 'r1', code: 'ABC123', status: 'playing', helperAllowed: true, rulePreset: 'default', maxPlayers: 4, hostId: 'u-me', currentSeat: 0, round: 3, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rollsUsed: 1, winnerSeat: null, isTie: false };
  mpRoom = { ...baseRoom };
  showScreen('mp-game');
  renderMpGame();

  // 1) 허용 방 + 내 차례 + ON → 조언(엔진: 3·3 보관, +10.484, 166.7858)
  let L = line('#mp-helper-line');
  check('멀티 조언 문구', !L.hidden && L.act === '3, 3 보관하고 다시 굴리기 · +10.5', L.act);
  check('멀티 예상 167', L.exp === '예상 167', L.exp);
  check('멀티 추천 보관 밑줄', marks('#mp-dice .die') === 'false,true,true,false,false', marks('#mp-dice .die'));
  check('멀티는 솔로 helperUsed 안 건드림', helperUsed === false);
  // 2) 메모 유지 — Realtime 리페치처럼 같은 값의 새 객체면 재계산 없음
  const advBefore = helperMemo.adv;
  mpRoom = JSON.parse(JSON.stringify(mpRoom));
  mpPlayers = JSON.parse(JSON.stringify(mpPlayers));
  renderMpGame();
  check('메모 유지(같은 값 → 같은 조언 객체)', helperMemo.adv === advBefore && line('#mp-helper-line').act === '3, 3 보관하고 다시 굴리기 · +10.5');
  // 3) OFF → 흐린 안내, 표시자 없음
  setHelper(false);
  L = line('#mp-helper-line');
  check('OFF 안내', !L.hidden && L.muted && L.act === '헬퍼 허용 방 · H 로 켜기', L.act);
  check('OFF 면 표시자 없음', document.querySelectorAll('#mp-dice .die.rec, #mp-cats .cat.rec').length === 0);
  // 4) H 키(멀티 핸들러) — 토글, 입력란 포커스 중엔 무시
  key('KeyH', 'h');
  check('멀티 H → ON', helperOn === true);
  const tmp = document.createElement('input');
  $('#mp-game').appendChild(tmp);
  tmp.focus();
  key('KeyH', 'h');
  check('입력란 포커스 중 H 무시', helperOn === true);
  tmp.remove();
  // 4b) 물리 H 가 'y' 를 내면(비QWERTY) 멀티에서도 식스 기록 단축키 우선(헬퍼 토글 안 함) — 기록 RPC 는 스텁
  const realPick = mpPick;
  let picked = null;
  mpPick = (cat) => { picked = cat.id; };
  key('KeyH', 'y');
  mpPick = realPick;
  check("멀티 물리 H 가 'y' → 식스 기록(토글 안 함)", picked === 'sixes' && helperOn === true, String(picked));
  // 5) 표시 조건 — 상대 차례·비허용 방·굴리기 전
  mpRoom = { ...baseRoom, currentSeat: 1 }; renderMpGame();
  check('상대 차례 숨김', line('#mp-helper-line').hidden);
  mpRoom = { ...baseRoom, helperAllowed: false }; renderMpGame();
  check('비허용 방 숨김', line('#mp-helper-line').hidden);
  mpRoom = { ...baseRoom, rollsUsed: 0, dice: [] }; renderMpGame();
  check('굴리기 전 안내', line('#mp-helper-line').act === '주사위를 굴리면 최적의 수를 추천해 드려요.', line('#mp-helper-line').act);
  // 6) 레이아웃 — 내 차례 + 헬퍼 줄 + 매우 긴 원시 오류(3줄 제한), 두 테마
  mpRoom = { ...baseRoom }; renderMpGame();
  setGameMsg('upstream connect error or disconnect/reset before headers. retried and the latest reset reason: connection termination. '.repeat(4));
  for (const theme of ['dark', 'light']) {
    document.documentElement.dataset.theme = theme;
    check(`멀티 레이아웃 ${theme}: 스크롤 없음`, fits() && !line('#mp-helper-line').hidden, sizeOf());
  }
  document.documentElement.dataset.theme = 'dark';
  setGameMsg('');
  // 7) 대기실 규칙 줄(모든 방에 헬퍼 허용 여부)
  showScreen('mp-lobby');
  mpRoom = { ...baseRoom, status: 'lobby' }; renderLobby();
  check('대기실: 기본 룰 · 헬퍼 허용', $('#mp-rule-line').textContent === '기본 룰 · 헬퍼 허용', $('#mp-rule-line').textContent);
  mpRoom = { ...baseRoom, status: 'lobby', helperAllowed: false }; renderLobby();
  check('대기실: 기본 룰 · 헬퍼 비허용', $('#mp-rule-line').textContent === '기본 룰 · 헬퍼 비허용', $('#mp-rule-line').textContent);
  mpRoom = { ...baseRoom, status: 'lobby', helperAllowed: false, rulePreset: 'additional' }; renderLobby();
  check('대기실: 추가 룰 · 헬퍼 비허용', $('#mp-rule-line').textContent === '추가 룰 · 헬퍼 비허용', $('#mp-rule-line').textContent);
  // 8) 방 만들기 칩 + create_room 파라미터(네트워크 없이 함수 스텁)
  mpRoom = null; renderLobby();
  const chip = $('#mp-helper-toggle');
  check('칩 기본: 헬퍼 비허용', chip.textContent === '헬퍼 비허용' && !chip.disabled, chip.textContent);
  chip.click();
  check('칩 클릭: 헬퍼 허용', chip.textContent === '헬퍼 허용' && mpCreateHelper === true, chip.textContent);
  $('#mp-rule-toggle').click(); // → 추가 룰
  check('추가 룰: 칩 비활성·비허용', chip.disabled && chip.textContent === '헬퍼 비허용 (추가 룰)' && mpCreateHelper === false, chip.textContent);
  $('#mp-rule-toggle').click(); // → 기본 룰
  check('기본 룰 복귀: 칩 활성·비허용', !chip.disabled && chip.textContent === '헬퍼 비허용', chip.textContent);
  const saved = { ensureAnon, rpc, enterRoom };
  let call = null;
  ensureAnon = async () => 'u-me';
  rpc = async (name, p) => { call = { name, p }; return { room_id: 'r9', code: 'ZZZ999' }; };
  enterRoom = async () => {};
  $('#mp-name').value = '테스터';
  chip.click(); // 허용
  await mpCreate();
  check('create_room: 허용 전달', !!call && call.name === 'create_room' && call.p.p_helper_allowed === true && call.p.p_rule_preset === 'default', JSON.stringify(call));
  $('#mp-rule-toggle').click(); // 추가 룰 → 칩 강제 비허용
  await mpCreate();
  check('create_room: 추가 룰은 false', !!call && call.p.p_helper_allowed === false && call.p.p_rule_preset === 'additional', JSON.stringify(call));
  $('#mp-rule-toggle').click(); // 기본 룰로 원복
  ensureAnon = saved.ensureAnon; rpc = saved.rpc; enterRoom = saved.enterRoom;
  try { localStorage.removeItem('yd_mp_code'); } catch (_) {}
  // 9) 게임오버 — 허용 방은 등록 차단 + 2차 방어, 비허용 방은 정상
  mpRoom = { ...baseRoom, status: 'finished', winnerSeat: 0 };
  showScreen('mp-over'); initMpOver(); renderMpOver();
  check('멀티 등록 UI 숨김', $('#mp-lb-name').style.display === 'none' && $('#mp-lb-submit').style.display === 'none');
  check('멀티 사유 문구', $('#mp-lb-msg').textContent === '헬퍼 허용 방 — 리더보드 등록 제외', $('#mp-lb-msg').textContent);
  const net = stubFetch('submit_score');
  $('#mp-lb-name').value = 'tester';
  await mpSubmitScore();
  check('mpSubmitScore 2차 방어(네트워크 호출 0)', net.calls === 0, net.calls);
  net.restore();
  mpRoom = { ...baseRoom, status: 'finished', winnerSeat: 0, helperAllowed: false };
  initMpOver();
  check('비허용 방: 등록 UI 노출', $('#mp-lb-name').style.display === '' && $('#mp-lb-submit').style.display === '' && $('#mp-lb-msg').textContent === '');
  // 평균 줄(멀티): 소수 2자리, 줄 나눔, 미완료 표시 없음
  const savedMulti = avgStats['multi:default'], savedMpCounted = avgMpCounted;
  avgStats['multi:default'] = { count: 37, sum: 7966, best: 351, partialCount: 0 }; // 215.2973...
  avgMpCounted = true;
  renderMpOver();
  avgLineChecks(check, '#mp-avg-line', ['내 평균 215.30', '37판\u00a0· 최고 351', '평균 반영됨']);
  check('멀티 평균 줄: 결과 카드 창 안', inView($('#mp-over .overcard')), JSON.stringify($('#mp-over .overcard').getBoundingClientRect()));
  avgStats['multi:default'] = savedMulti; avgMpCounted = savedMpCounted;

  // 정리 — 솔로로 복귀
  mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null;
  showScreen('solo');
  setHelper(false);
  return list;
};

// ── 단계 handoff: 솔로↔멀티 화면 전환 — 숨은 솔로 보드 실격 방지 가드, 복귀 시 다시 그리기, 멀티 H 의 범위 ──
// (최종 리뷰 GOV-1·UX-1·MP-1) 트레이 메뉴 '싱글플레이' 복귀 경로는 yd.onMode → enterSolo().
window.__ydTest.handoff = async () => {
  const { $, collector, line, key, setHelper, soloState, marks } = window.__ydT;
  const { list, check } = collector();
  check('enterSolo 정의됨(트레이 솔로 복귀 경로)', typeof enterSolo === 'function');
  if (typeof enterSolo !== 'function') return list;
  const ROLLED = { dice: [1, 2, 3, 4, 6], rolls: 2, rolled: true };
  mpUserId = 'u-me';
  mpPlayers = [
    { id: 'p0', userId: 'u-me', seat: 0, displayName: '나', isHost: true, connected: true, scorecard: { scores: { ones: 3, twos: 6, choice: 22 } } },
    { id: 'p1', userId: 'u-op', seat: 1, displayName: '상대', isHost: false, connected: true, scorecard: { scores: {} } },
  ];
  recomputeMySeat();
  const baseRoom = { id: 'r1', code: 'ABC123', status: 'playing', helperAllowed: true, rulePreset: 'default', maxPlayers: 4, hostId: 'u-me', currentSeat: 0, round: 3, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rollsUsed: 1, winnerSeat: null, isTie: false };
  const goMp = (room) => { mpRoom = { ...baseRoom, ...room }; showScreen('mp-game'); renderMpGame(); };
  showScreen('solo');
  setSoloPreset('default');
  setHelper(false);
  await helperLoad('default');

  // 1) 멀티에서 H 로 켜도, 숨어 있는 솔로 보드에는 조언이 그려지지 않는다(= 실격 아님). 솔로로 돌아와 실제로 보일 때 실격.
  reset();
  soloState(ROLLED);
  goMp({});
  key('KeyH', 'h'); // 허용 방 · 내 차례 → ON
  check('(전제) 멀티 허용 방 내 차례 H → ON', helperOn === true && !line('#mp-helper-line').hidden);
  check('숨은 솔로 보드: 실격 안 됨', helperUsed === false);
  check('숨은 솔로 보드: 조언 안 그림', line('#helper-line').hidden && marks('#dice .die') === 'false,false,false,false,false', marks('#dice .die'));
  enterSolo();
  let L = line('#helper-line');
  check('솔로 복귀: ◆ 와 일치하게 조언 표시', !L.hidden && L.act === '1, 2, 3, 4 보관하고 다시 굴리기 · +3.9' && $('#helper-solo').textContent.includes('◆'), L.act);
  check('솔로 복귀: 실제 표시 시점에 실격', helperUsed === true);

  // 2) 멀티에서 H 로 끄면, 솔로 복귀 시 이전 조언 줄·밑줄이 남지 않는다(◇ 와 일치).
  reset();
  soloState(ROLLED); // 헬퍼 ON 상태로 조언 표시
  check('(전제) 솔로 조언 표시 중', !line('#helper-line').hidden && marks('#dice .die') === 'true,true,true,true,false');
  goMp({});
  key('KeyH', 'h'); // → OFF
  enterSolo();
  check('솔로 복귀: OFF 면 줄·밑줄 없음', helperOn === false && line('#helper-line').hidden && marks('#dice .die') === 'false,false,false,false,false' && $('#helper-solo').textContent.includes('◇'), marks('#dice .die'));

  // 3) 멀티 H 는 '헬퍼 허용 방의 내 차례'에만 — 비허용 방·상대 차례에선 저장 설정을 몰래 바꾸지 않는다.
  reset();
  soloState(ROLLED);
  goMp({ helperAllowed: false });
  key('KeyH', 'h');
  check('비허용 방 H 무시(설정·저장 불변)', helperOn === false && localStorage.getItem('yd_helper') === '0');
  setHelper(false); // 위 검사 결과와 무관하게 다음 검사를 독립적으로
  goMp({ currentSeat: 1 });
  key('KeyH', 'h');
  check('상대 차례 H 무시(설정·저장 불변)', helperOn === false && localStorage.getItem('yd_helper') === '0');
  setHelper(false);
  enterSolo();
  check('솔로 게임 실격 안 됨(멀티 H 무시됨)', helperUsed === false && line('#helper-line').hidden);

  // 4) 테이블 로드가 멀티 화면에 있는 동안 끝나도 숨은 솔로 보드는 실격되지 않는다(보이는 화면만 재렌더).
  setHelper(false);
  helperTables.default = { status: 'idle', advisor: null, promise: null };
  reset();
  soloState(ROLLED);
  const realFetch = window.fetch;
  let release;
  const gate = new Promise((r) => { release = r; });
  window.fetch = (url, opts) => (String(url).includes('V.bin') ? gate.then(() => realFetch(url, opts)) : realFetch(url, opts));
  setHelper(true); // 솔로에서 켬 → 로드 시작(대기 중)
  check('(전제) 로딩 중 · 아직 실격 아님', helperTables.default.status === 'loading' && helperUsed === false, helperTables.default.status);
  mpRoom = null;
  showScreen('mp-lobby');
  release();
  await helperTables.default.promise;
  window.fetch = realFetch;
  check('로드가 멀티 로비에서 끝나도 숨은 솔로 보드 실격 안 됨', helperTables.default.status === 'ready' && helperUsed === false, helperTables.default.status);
  enterSolo();
  check('솔로 복귀 시 조언 표시 → 실격', !line('#helper-line').hidden && helperUsed === true);

  // 정리
  mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null;
  reset();
  setHelper(false);
  return list;
};

// ── 단계 mphold: 보관 연타·굴리기 순서·실패 복구·늦은 조회 응답 (#82, 270×380) ──
// rpc 와 mpc.from 을 큐 기반 가짜 서버로 바꿔 커밋·조회 응답 순서를 테스트가 정한다(네트워크 없음).
// Realtime 이벤트는 실제 채널 콜백과 같은 refetchRoom() 호출로 흉내 낸다.
window.__ydTest.mphold = async () => {
  const { $, collector, key } = window.__ydT;
  const { list, check } = collector();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const str = (a) => (a || []).map((x) => (x ? 'H' : '.')).join('');
  const shown = () => str([...document.querySelectorAll('#mp-dice .die')].map((d) => d.classList.contains('held')));
  const saved = { rpc, from: mpc.from };
  let srv = null;
  rpc = (name, p) => new Promise((resolve, reject) => srv.rpcs.push({ name, p, resolve, reject }));
  mpc.from = (table) => {
    const q = {};
    q.select = () => q;
    q.eq = () => q;
    // 조회 시작 시점의 스냅샷을 잡아 두고, 테스트가 응답 시점을 정한다.
    const run = () => new Promise((resolve) => srv.reads.push({ snap: table === 'rooms' ? clone(srv.room) : clone(srv.players), resolve }));
    q.maybeSingle = run;
    q.order = run;
    return q;
  };
  // 서버 행과 같은 모양(rooms / room_players 전체 컬럼).
  function setup(round) {
    handleRoomGone(); // 이전 시나리오의 방 상태를 비움(방 나가기와 같은 경로)
    srv = {
      room: {
        id: 'r' + round, code: 'ABC123', status: 'playing', helper_allowed: false, rule_preset_id: 'default', max_players: 4,
        host_id: 'u-me', current_seat: 0, round, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rolls_used: 1,
        winner_seat: null, is_tie: false, turn_started_at: '2026-12-07T00:00:00Z', created_at: '2026-12-07T00:00:00Z', updated_at: '2026-12-07T00:00:00Z',
      },
      players: [
        { id: 'p0', room_id: 'r' + round, user_id: 'u-me', seat: 0, display_name: '나', is_host: true, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } },
        { id: 'p1', room_id: 'r' + round, user_id: 'u-op', seat: 1, display_name: '상대', is_host: false, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } },
      ],
      rpcs: [], reads: [], failNext: null,
    };
    mpUserId = 'u-me';
    mpRoom = mapRoom(clone(srv.room));
    mpPlayers = srv.players.map((p) => mapPlayer(clone(p)));
    recomputeMySeat();
    showScreen('mp-game');
    setGameMsg('');
    renderMpGame();
  }
  // 큐의 RPC 하나를 커밋(이름을 주면 그 RPC 가 큐에 있을 때 먼저 — 서버가 나중 요청을 먼저 처리하는 경우).
  async function commit(prefer) {
    await tick();
    const i = prefer ? Math.max(0, srv.rpcs.findIndex((r) => r.name === prefer)) : 0;
    const [r] = srv.rpcs.splice(i, 1);
    const room = srv.room;
    if (srv.failNext) { const m = srv.failNext; srv.failNext = null; r.reject(new Error(m)); await tick(); return; }
    if (r.name === 'set_held') room.held = r.p.p_held.slice();
    else if (r.name === 'roll_dice') { room.dice = room.dice.map((v, k) => (room.held[k] ? v : 1)); room.rolls_used += 1; }
    r.resolve(null);
    await tick();
  }
  async function drain(prefer) { for (let n = 0; n < 20; n++) { await tick(); if (!srv.rpcs.length) return; await commit(prefer); } }
  const event = () => { refetchRoom(); }; // Realtime 이벤트 1건(조회 2건: rooms, room_players)
  async function respond(which) {
    const pair = which === 'newest' ? srv.reads.splice(-2, 2) : srv.reads.splice(0, 2);
    for (const r of pair) r.resolve({ data: r.snap, error: null });
    await tick();
  }

  // 1) 늦게 온 옛 조회 응답이 최신 보관을 덮지 않고, 이어지는 토글도 보관을 잃지 않음
  setup(3);
  key('Digit1', '1'); await commit();       // H.... 커밋
  event();                                  // 조회 R1(H....) — 응답 늦음
  key('Digit2', '2'); await commit();       // HH... 커밋
  event();                                  // 조회 R2(HH...)
  await respond('newest'); await respond('oldest'); // R2 먼저, R1 나중
  check('늦은 옛 조회 응답 뒤에도 화면 HH...', shown() === 'HH...', shown());
  key('Digit3', '3'); await drain();
  check('이어서 3 보관 → 서버 HHH..', str(srv.room.held) === 'HHH..', str(srv.room.held));

  // 2) 앞 커밋의 스냅샷이 뒤 토글 전송 중에 도착해도 방금 누른 보관 유지
  setup(4);
  key('Digit1', '1'); await commit();
  event();                                  // 조회(H....)
  key('Digit2', '2');                       // HH... 전송 중(미커밋)
  await respond('oldest');
  check('전송 중 앞 스냅샷이 와도 화면 HH...', shown() === 'HH...', shown());
  key('Digit3', '3'); await drain();
  check('서버 최종 HHH..', str(srv.room.held) === 'HHH..', str(srv.room.held));

  // 3) 보관 직후 Space: 서버가 굴리기를 먼저 처리할 틈이 없어 방금 보관한 5번(6) 유지
  setup(5);
  key('Digit5', '5');
  key('Space', ' ');
  await drain('roll_dice');
  check('보관 직후 굴려도 5번 유지(1,1,1,1,6)', srv.room.dice.join(',') === '1,1,1,1,6', srv.room.dice.join(','));

  // 4) 보관 전송 실패 → 오류 표시 + 서버 보관 상태로 되돌림
  setup(6);
  srv.failNext = 'no rerolls left';
  key('Digit1', '1'); await commit();
  while (srv.reads.length) await respond('oldest');
  check('실패 시 오류 문구', $('#mp-game-msg').textContent === 'no rerolls left', $('#mp-game-msg').textContent);
  check('실패 시 화면 보관 되돌림', shown() === '.....', shown());

  // 5) 굴리기 전에 시작한 조회가 굴리기 뒤 조회보다 늦게 오면 버림(옛 주사위로 되돌아가지 않음)
  setup(7);
  event();                                  // R1: 굴리기 전(23356, 1회)
  key('Space', ' '); await drain();         // 굴림 → 11111, 2회
  event();                                  // R2: 굴린 뒤
  await respond('newest'); await respond('oldest');
  check('늦은 옛 조회가 굴린 결과를 덮지 않음', mpRoom.rollsUsed === 2 && mpRoom.dice.join('') === '11111', mpRoom.rollsUsed + ' ' + mpRoom.dice.join(''));

  // 6) 방을 나간 뒤 도착한 조회 응답이 방을 되살리지 않음
  setup(8);
  event();
  const leaving = mpLeave(); await commit(); await leaving; // leave_room 커밋 → 로비
  await respond('oldest');
  check('나간 뒤 늦은 조회 응답 무시', mpRoom === null && currentScreenName() === 'mp-lobby', String(mpRoom && mpRoom.id) + ' ' + currentScreenName());

  // 정리
  rpc = saved.rpc; mpc.from = saved.from;
  handleRoomGone(); setLobbyMsg('');
  mpUserId = null;
  return list;
};

// ── 단계 mplobby: 판이 끝난 뒤 대기실로 (#83, 270×380) ──
// 결과 화면은 각자 닫을 때까지 유지, 누구든 '대기실로' 누르면 방이 대기실이 됨(서버 return_to_lobby).
window.__ydTest.mplobby = async () => {
  const { $, collector, key } = window.__ydT;
  const { list, check } = collector();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const hidden = (sel) => $(sel).classList.contains('hidden');
  const saved = { rpc, from: mpc.from, fetch: window.fetch };
  let srv = null;
  rpc = (name, p) => new Promise((resolve, reject) => srv.rpcs.push({ name, p, resolve, reject }));
  mpc.from = (table) => {
    const q = {};
    q.select = () => q;
    q.eq = () => q;
    const run = () => new Promise((resolve) => srv.reads.push({ snap: table === 'rooms' ? clone(srv.room) : clone(srv.players), resolve }));
    q.maybeSingle = run;
    q.order = run;
    return q;
  };
  function setup(round) {
    handleRoomGone();
    srv = {
      room: {
        id: 'L' + round, code: 'LOB' + round, status: 'playing', helper_allowed: false, rule_preset_id: 'default', max_players: 4,
        host_id: 'u-me', current_seat: 0, round: 11, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rolls_used: 1,
        winner_seat: null, is_tie: false, turn_started_at: '2026-12-07T00:00:00Z', created_at: '2026-12-07T00:00:00Z', updated_at: '2026-12-07T00:00:00Z',
      },
      players: [
        { id: 'p0', room_id: 'L' + round, user_id: 'u-me', seat: 0, display_name: '나', is_host: true, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } },
        { id: 'p1', room_id: 'L' + round, user_id: 'u-op', seat: 1, display_name: '상대', is_host: false, connected: true, last_seen_at: '2026-12-07T00:00:00Z', scorecard: { scores: {} } },
      ],
      rpcs: [], reads: [],
    };
    mpUserId = 'u-me';
    mpRoom = mapRoom(clone(srv.room));
    mpPlayers = srv.players.map((p) => mapPlayer(clone(p)));
    recomputeMySeat();
    routeMpScreen();
    renderMp();
  }
  // 서버 변화(다른 사람 동작 포함) 뒤 Realtime 이벤트 1건 → 조회 응답까지.
  async function event() {
    refetchRoom();
    await tick();
    for (const r of srv.reads.splice(0)) r.resolve({ data: r.snap, error: null });
    await tick();
  }
  function serverFinish() {
    srv.players[0].scorecard = { scores: { ones: 3 } };
    srv.players[1].scorecard = { scores: { ones: 4 } };
    Object.assign(srv.room, { status: 'finished', round: 12, current_seat: null, winner_seat: 1, dice: [], held: [], rolls_used: 0 });
  }
  function serverReturnToLobby() {
    for (const p of srv.players) p.scorecard = { scores: {} };
    Object.assign(srv.room, { status: 'lobby', round: 0, current_seat: null, winner_seat: null, is_tie: false, turn_started_at: null });
  }
  async function commit() {
    await tick();
    const r = srv.rpcs.shift();
    if (r.name === 'return_to_lobby') serverReturnToLobby();
    else if (r.name === 'start_game') Object.assign(srv.room, { status: 'playing', current_seat: 0, round: 0 });
    r.resolve(null);
    await tick();
  }

  // 1) 끝나면 결과 화면
  setup(1);
  serverFinish(); await event();
  check('끝나면 결과 화면', currentScreenName() === 'mp-over', currentScreenName());
  check('결과: 내 점수 3, 상대 승', $('#mp-final').textContent === '3' && $('#mp-result').textContent.includes('상대 승'), $('#mp-final').textContent + ' / ' + $('#mp-result').textContent);
  check('결과 화면(버튼 2개 + 등록) 스크롤 없음', window.__ydT.fits(), window.__ydT.sizeOf());

  // 2) 다른 사람이 먼저 대기실로 되돌려도 내 결과 화면 유지
  serverReturnToLobby(); await event();
  check('다른 사람이 되돌려도 결과 화면 유지', currentScreenName() === 'mp-over', currentScreenName());
  check('결과 점수, 승자 그대로', $('#mp-final').textContent === '3' && $('#mp-result').textContent.includes('상대 승'), $('#mp-final').textContent + ' / ' + $('#mp-result').textContent);
  // 2-1) 결과 스냅샷으로 리더보드 등록(라이브 점수판은 이미 비었음)
  let sentScore = null;
  window.fetch = (url, opts) => {
    if (String(url).includes('submit_score')) { sentScore = JSON.parse(opts.body).p_score; return Promise.resolve(new Response('{}', { status: 200 })); }
    return saved.fetch(url, opts);
  };
  $('#mp-lb-name').value = 'tester';
  await mpSubmitScore();
  window.fetch = saved.fetch;
  check('되돌린 뒤에도 이번 판 점수로 리더보드 등록', sentScore === 3, sentScore);
  // 3) 이미 대기실이면 '대기실로' 는 서버 호출 없이 대기실 화면
  $('#mp-again').click(); await tick();
  check('이미 대기실이면 서버 호출 없음', srv.rpcs.length === 0, srv.rpcs.map((r) => r.name));
  check('대기실 화면(방 보기)', currentScreenName() === 'mp-lobby' && !hidden('#mp-room') && hidden('#mp-entry'), currentScreenName());

  // 4) 내가 먼저 '대기실로' → return_to_lobby, 되돌리는 동안 시작 버튼 잠김, 이후 대기실 유지
  setup(2);
  serverFinish(); await event();
  $('#mp-again').click(); await tick();
  check('대기실로 → return_to_lobby 전송', srv.rpcs.length === 1 && srv.rpcs[0].name === 'return_to_lobby' && srv.rpcs[0].p.p_room === 'L2', srv.rpcs.map((r) => r.name));
  check('바로 대기실 화면', currentScreenName() === 'mp-lobby' && !hidden('#mp-room'), currentScreenName());
  check('되돌리는 중엔 시작 버튼 잠김', $('#mp-start').disabled === true);
  await commit(); await event();
  check('되돌린 뒤에도 대기실 유지(결과로 안 돌아감)', currentScreenName() === 'mp-lobby', currentScreenName());
  check('되돌린 뒤 방장은 시작 가능', $('#mp-start').disabled === false && !hidden('#mp-start'));

  // 5) 결과 화면에서 Enter = 대기실로
  setup(3);
  serverFinish(); await event();
  key('Enter', 'Enter'); await tick();
  check('Enter → return_to_lobby', srv.rpcs.length === 1 && srv.rpcs[0].name === 'return_to_lobby', srv.rpcs.map((r) => r.name));
  await commit(); await event();

  // 6) 결과를 보는 중 방장이 새 게임 시작 → 게임 화면
  setup(4);
  serverFinish(); await event();
  serverReturnToLobby(); await event();
  Object.assign(srv.room, { status: 'playing', current_seat: 0, round: 0 }); await event();
  check('결과 보는 중 새 게임 시작 → 게임 화면', currentScreenName() === 'mp-game', currentScreenName());

  // 7) 결과 화면 '방 나가기' → leave_room 후 첫 로비(닉네임, 코드 입력)
  setup(5);
  serverFinish(); await event();
  const leaveBtn = $('#mp-over-leave');
  check('결과 화면에 방 나가기 버튼', !!leaveBtn);
  if (leaveBtn) {
    leaveBtn.click(); await tick();
    check('방 나가기 → leave_room', srv.rpcs.length === 1 && srv.rpcs[0].name === 'leave_room', srv.rpcs.map((r) => r.name));
    await commit();
    check('방 나가기 → 첫 로비', currentScreenName() === 'mp-lobby' && !hidden('#mp-entry') && mpRoom === null, currentScreenName());
  }

  // 정리
  rpc = saved.rpc; mpc.from = saved.from; window.fetch = saved.fetch;
  handleRoomGone(); setLobbyMsg('');
  mpUserId = null;
  return list;
};

// ── 단계 keys: 단축키 도움말 — 솔로 (#88, 270×358) ──
window.__ydTest.keys = async () => {
  const { $, collector, key, fits, sizeOf, soloState } = window.__ydT;
  const { list, check } = collector();
  const open = () => !!$('#keys-help') && !$('#keys-help').classList.contains('hidden');
  const rows = () => [...document.querySelectorAll('#keys-help .krow')].map((r) => r.querySelector('.kk').textContent + ' ' + r.querySelector('.kd').textContent);
  enterSolo();
  soloState({ dice: [2, 3, 3, 5, 6], rolls: 2, rolled: true });

  key('Slash', '?');
  check('솔로: ? 로 열림', open());
  const solo = rows();
  for (const k of ['Space', '1 ~ 5', 'Q ~ ]', 'H', 'Backspace', 'Enter', 'Esc', '?']) {
    check('솔로 목록에 ' + k, solo.some((r) => r.startsWith(k + ' ')), solo.join(' | '));
  }
  check('솔로: 열린 창 스크롤 없음', fits(), sizeOf());
  const rollsBefore = state.rolls;
  key('Space', ' ');
  check('열려 있는 동안 다른 단축키(Space) 막힘', state.rolls === rollsBefore, state.rolls);
  key('Slash', '?');
  check('? 로 닫힘', !open());
  key('Slash', '?');
  key('Escape', 'Escape');
  check('Esc 로 닫힘', !open());
  check('Esc 는 도움말만 닫고 솔로 화면 유지', !$('#app').classList.contains('hidden'));
  const hint = $('#keys-hint-solo');
  check('솔로 하단 ? 힌트 있음', !!hint);
  if (hint) {
    hint.click();
    check('솔로 하단 ? 클릭으로 열림', open());
    key('Escape', 'Escape');
  }
  check('솔로 하단(힌트 포함) 스크롤 없음', fits(), sizeOf());
  return list;
};

// ── 단계 keysmp: 단축키 도움말 — 멀티 (#88, 270×380) ──
window.__ydTest.keysmp = async () => {
  const { $, collector, key, fits, sizeOf } = window.__ydT;
  const { list, check } = collector();
  const open = () => !!$('#keys-help') && !$('#keys-help').classList.contains('hidden');
  const rows = () => [...document.querySelectorAll('#keys-help .krow')].map((r) => r.querySelector('.kk').textContent + ' ' + r.querySelector('.kd').textContent);
  const savedRpc = rpc;
  rpc = async () => null; // 네트워크 없음
  mpUserId = 'u-me';
  mpPlayers = [
    { id: 'p0', userId: 'u-me', seat: 0, displayName: '나', isHost: true, connected: true, scorecard: { scores: {} } },
    { id: 'p1', userId: 'u-op', seat: 1, displayName: '상대', isHost: false, connected: true, scorecard: { scores: {} } },
  ];
  recomputeMySeat();
  mpRoom = { id: 'k1', code: 'KEY123', status: 'playing', helperAllowed: false, rulePreset: 'default', maxPlayers: 4, hostId: 'u-me', currentSeat: 0, round: 3, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rollsUsed: 1, winnerSeat: null, isTie: false };
  showScreen('mp-game');
  renderMpGame();

  // 1) 멀티 게임
  key('Slash', '?');
  check('멀티 게임: ? 로 열림', open());
  const game = rows();
  for (const k of ['Space', '1 ~ 5', 'Q ~ ]', '` 백틱', '▲ / ▼', 'H', 'Esc', '?']) {
    check('멀티 게임 목록에 ' + k, game.some((r) => r.startsWith(k + ' ')), game.join(' | '));
  }
  check('멀티 게임: H 는 조건 표기', game.some((r) => r.startsWith('H ') && r.includes('헬퍼 허용 방')), game.join(' | '));
  check('멀티 게임: 열린 창 스크롤 없음', fits(), sizeOf());
  const heldBefore = JSON.stringify(mpRoom.held);
  key('Digit1', '1');
  check('열려 있는 동안 멀티 단축키(1) 막힘', JSON.stringify(mpRoom.held) === heldBefore, JSON.stringify(mpRoom.held));
  key('Escape', 'Escape');
  check('Esc 로 닫힘', !open());
  const hint = $('#keys-hint-mp');
  check('멀티 하단 ? 힌트 있음', !!hint);
  if (hint) { hint.click(); check('멀티 하단 ? 클릭으로 열림', open()); key('Escape', 'Escape'); }
  check('멀티 게임 하단(힌트 포함) 스크롤 없음', fits(), sizeOf());

  // 2) 결과 화면: Enter 설명은 실제 버튼 이름을 따름
  mpRoom = { ...mpRoom, status: 'finished', winnerSeat: 0 };
  showScreen('mp-over');
  key('Slash', '?');
  const over = rows();
  const againLabel = $('#mp-again').firstChild.textContent.trim();
  check('결과 화면: Enter = ' + againLabel, over.some((r) => r === 'Enter ' + againLabel), over.join(' | '));
  key('Escape', 'Escape');

  // 3) 입력란 포커스 중엔 열리지 않음(대기실 닉네임 입력)
  mpRoom = null;
  showScreen('mp-lobby');
  renderLobby();
  $('#mp-name').focus();
  key('Slash', '?');
  check('입력 중엔 ? 로 안 열림', !open());
  $('#mp-name').blur();
  key('Slash', '?');
  check('대기실: ? 로 열림', open());
  key('Escape', 'Escape');

  // 정리
  rpc = savedRpc;
  mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null;
  showScreen('mp-lobby');
  return list;
};

// ── 단계 social: 훈수(#84), 재촉(#85), 방 옵션 (270×380) ──
window.__ydTest.social = async () => {
  const { $, collector, key, fits, sizeOf } = window.__ydT;
  const { list, check } = collector();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const saved = { rpc, from: mpc.from, channel: mpChannel, ensureAnon, enterRoom };
  const rpcCalls = [];
  rpc = async (name, p) => { rpcCalls.push({ name, p }); return name === 'create_room' ? { room_id: 's1', code: 'SOC123' } : null; };
  ensureAnon = async () => 'u-me';
  enterRoom = async () => {};
  // 내가 보낸 broadcast 기록 + self:true 처럼 같은 받기 경로로 되돌림
  const sent = [];
  mpChannel = { send: (m) => { sent.push(clone(m)); if (m.event === 'kibitz') onKibitz(clone(m.payload)); if (m.event === 'nudge') onNudge(clone(m.payload)); return Promise.resolve('ok'); } };
  // 방 조회(refetchRoom)는 서버 행을 바로 돌려줌
  let srvRoom = null;
  const srvPlayers = [
    { id: 'p0', room_id: 's1', user_id: 'u-me', seat: 0, display_name: '나', is_host: true, connected: true, scorecard: { scores: {} } },
    { id: 'p1', room_id: 's1', user_id: 'u-op', seat: 1, display_name: '상대', is_host: false, connected: true, scorecard: { scores: {} } },
    { id: 'p2', room_id: 's1', user_id: 'u-x', seat: 2, display_name: '광휘', is_host: false, connected: true, scorecard: { scores: {} } },
  ];
  mpc.from = (table) => {
    const q = {};
    q.select = () => q; q.eq = () => q;
    q.maybeSingle = q.order = () => Promise.resolve({ data: table === 'rooms' ? clone(srvRoom) : clone(srvPlayers), error: null });
    return q;
  };
  async function enter(opts) {
    srvRoom = Object.assign({
      id: 's1', code: 'SOC123', status: 'playing', helper_allowed: false, rule_preset_id: 'default', max_players: 4, host_id: 'u-me',
      current_seat: 1, round: 3, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rolls_used: 1,
      winner_seat: null, is_tie: false, kibitz_allowed: true, nudge_allowed: true,
    }, opts || {});
    mpUserId = 'u-me';
    mpRoom = { id: 's1', status: 'lobby', code: '', dice: [], held: [], rollsUsed: 0 };
    await refetchRoom();
    await tick();
  }
  const rowOf = (srvCat) => $('#mp-cats').children[CATS.findIndex((c) => TO_SERVER[c.id] === srvCat)];
  const tagOf = (srvCat) => { const t = rowOf(srvCat).querySelector('.kib-tag'); return t ? t.textContent : ''; };
  const kibSent = () => sent.filter((m) => m.event === 'kibitz').map((m) => m.payload);
  const nudgeSent = () => sent.filter((m) => m.event === 'nudge').map((m) => m.payload);

  // 1) 방 만들기 칩: 기본 허용, 눌러서 비허용, create_room 에 전달
  mpRoom = null; showScreen('mp-lobby'); renderLobby();
  const kChip = $('#mp-kibitz-toggle'), nChip = $('#mp-nudge-toggle');
  check('방 만들기: 훈수, 재촉 칩 기본 허용', !!kChip && !!nChip && kChip.textContent === '훈수 허용' && nChip.textContent === '재촉 허용', kChip && kChip.textContent);
  check('방 만들기 화면 스크롤 없음', fits(), sizeOf());
  if (nChip) nChip.click();
  check('재촉 칩 누르면 비허용', !!nChip && nChip.textContent === '재촉 비허용', nChip && nChip.textContent);
  $('#mp-name').value = '나';
  await mpCreate();
  const cr = rpcCalls.find((c) => c.name === 'create_room');
  check('create_room 에 훈수 허용, 재촉 비허용 전달', !!cr && cr.p.p_kibitz_allowed === true && cr.p.p_nudge_allowed === false, JSON.stringify(cr && cr.p));
  if (nChip) nChip.click(); // 원복
  try { localStorage.removeItem('yd_mp_code'); } catch (_) {}

  // 2) 대기실 옵션 줄
  await enter({ status: 'lobby', current_seat: null, nudge_allowed: false });
  check('대기실에 훈수, 재촉 허용 여부 표시', $('#mp-opt-line') && $('#mp-opt-line').textContent === '훈수 허용, 재촉 비허용', $('#mp-opt-line') && $('#mp-opt-line').textContent);

  // 3) 상대 차례 훈수: Q 키 = 원
  await enter();
  check('(전제) 상대 차례 게임 화면', currentScreenName() === 'mp-game' && mySeat === 0 && mpRoom.currentSeat === 1);
  key('KeyQ', 'q');
  check('상대 차례 Q → 훈수 보냄(원, 좌석 1, 라운드 3)', kibSent().length === 1 && kibSent()[0].category === 'ones' && kibSent()[0].seat === 1 && kibSent()[0].round === 3, JSON.stringify(kibSent()));
  check('원 칸에 내 이름표', rowOf('ones').classList.contains('kib') && tagOf('ones') === '나', tagOf('ones'));
  check('훈수 표시 있어도 스크롤 없음', fits(), sizeOf());
  key('KeyQ', 'q');
  check('같은 칸 다시 → 취소', kibSent().length === 2 && kibSent()[1].category === null && !rowOf('ones').classList.contains('kib'), JSON.stringify(kibSent()[1]));
  // 다른 사람 훈수 받기 + 겹치면 '외 N'
  onKibitz({ userId: 'u-x', displayName: '아무개', seat: 1, round: 3, category: 'yacht', ts: 1 });
  key('BracketRight', ']'); // 요트
  check('다른 사람 훈수 받음(이름은 멤버 목록에서)', tagOf('yacht') === '광휘 외 1', tagOf('yacht'));
  // 무시할 훈수
  onKibitz({ userId: 'u-x', displayName: '광휘', seat: 1, round: 2, category: 'ones', ts: 2 }); // 지난 라운드
  onKibitz({ userId: 'u-op', displayName: '상대', seat: 1, round: 3, category: 'ones', ts: 3 }); // 차례인 사람
  onKibitz({ userId: 'u-zz', displayName: '모름', seat: 1, round: 3, category: 'ones', ts: 4 }); // 멤버 아님
  check('늦은, 차례인 사람의, 멤버 아닌 사람의 훈수는 무시', !rowOf('ones').classList.contains('kib'));
  // 차례가 바뀌면 사라짐
  srvRoom.current_seat = 2; await refetchRoom(); await tick();
  check('차례가 바뀌면 훈수 표시 사라짐', !rowOf('yacht').classList.contains('kib') && mpKibitz.length === 0, mpKibitz.length);

  // 4) 내 차례엔 칸 키 = 기록
  srvRoom.current_seat = 0; await refetchRoom(); await tick();
  const before = kibSent().length;
  rpcCalls.length = 0;
  key('KeyQ', 'q');
  await tick();
  check('내 차례 Q → 기록(assign), 훈수 아님', rpcCalls.some((c) => c.name === 'assign_category') && kibSent().length === before, JSON.stringify(rpcCalls.map((c) => c.name)));

  // 5) 훈수 끈 방
  await enter({ kibitz_allowed: false });
  key('KeyQ', 'q');
  onKibitz({ userId: 'u-x', displayName: '광휘', seat: 1, round: 3, category: 'ones', ts: 5 });
  check('훈수 끈 방: 보내지도 받지도 않음', kibSent().length === before && !rowOf('ones').classList.contains('kib'), kibSent().length);

  // 6) 재촉: 상대 차례 굴리기 버튼 = 재촉, 쿨다운
  await enter();
  const roll = $('#mp-roll');
  check('상대 차례엔 굴리기 버튼이 재촉 버튼', roll.textContent.includes('재촉') && !roll.disabled, roll.textContent);
  roll.click();
  check('재촉 버튼 → 재촉 보냄(차례 좌석 1)', nudgeSent().length === 1 && nudgeSent()[0].toSeat === 1, JSON.stringify(nudgeSent()));
  check('보낸 뒤 쿨다운: 버튼 잠김', roll.disabled === true, roll.textContent);
  key('KeyN', 'n');
  check('쿨다운 중 N 키 → 안 보냄', nudgeSent().length === 1, nudgeSent().length);
  const pop = $('#nudge-pop');
  check('내 재촉도 화면에 뜸', !!pop && !pop.classList.contains('hidden') && pop.textContent.includes('나: 빨리!'), pop && pop.textContent);
  // 받은 재촉 + 같은 사람 쿨다운 안 재촉 무시
  onNudge({ userId: 'u-x', displayName: '광휘', toSeat: 1, ts: 9 });
  check('받은 재촉 표시', !!pop && pop.textContent.includes('광휘: 빨리!'), pop && pop.textContent);
  if (pop) pop.textContent = '';
  onNudge({ userId: 'u-x', displayName: '광휘', toSeat: 1, ts: 10 });
  check('같은 사람이 쿨다운 안에 또 보낸 재촉은 무시', !!pop && pop.textContent === '', pop && pop.textContent);
  onNudge({ userId: 'u-zz', displayName: '모름', toSeat: 1, ts: 11 });
  check('멤버 아닌 사람의 재촉 무시', !!pop && pop.textContent === '', pop && pop.textContent);

  // 7) 재촉 끈 방
  await enter({ nudge_allowed: false });
  check('재촉 끈 방: 굴리기 버튼은 상대 차례 표시만', !roll.textContent.includes('재촉') && roll.disabled, roll.textContent);
  key('KeyN', 'n');
  onNudge({ userId: 'u-x', displayName: '광휘', toSeat: 1, ts: 12 });
  check('재촉 끈 방: 보내지도 받지도 않음', nudgeSent().length === 1 && !!$('#nudge-pop') && $('#nudge-pop').textContent === '', nudgeSent().length);

  // 8) 단축키 도움말에 N, 훈수
  await enter();
  key('Slash', '?');
  const help = [...document.querySelectorAll('#keys-help .krow')].map((r) => r.textContent);
  check('도움말: N 재촉, Q~] 훈수 안내', help.some((t) => t.startsWith('N') && t.includes('재촉')) && help.some((t) => t.startsWith('Q ~ ]') && t.includes('훈수')), help.join(' | '));
  key('Escape', 'Escape');

  // 정리
  rpc = saved.rpc; mpc.from = saved.from; mpChannel = saved.channel; ensureAnon = saved.ensureAnon; enterRoom = saved.enterRoom;
  handleRoomGone(); setLobbyMsg('');
  mpUserId = null;
  return list;
};

// ── 단계 chatside: 채팅 사이드바(플레이어 / 채팅 탭, #89, 270×380 → 열면 410) ──
window.__ydTest.chatside = async () => {
  const { $, collector, key, fits, sizeOf } = window.__ydT;
  const { list, check } = collector();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const vis = (sel) => { const el = $(sel); return !!el && !el.classList.contains('hidden') && el.offsetParent !== null; };
  const saved = { rpc, channel: mpChannel };
  const rpcCalls = [];
  rpc = async (name, p) => { rpcCalls.push(name); return null; };
  const sent = [];
  mpChannel = { send: (m) => { sent.push(m); return Promise.resolve('ok'); } };
  mpUserId = 'u-me';
  mpPlayers = [
    { id: 'p0', userId: 'u-me', seat: 0, displayName: '나', isHost: true, connected: true, scorecard: { scores: {} } },
    { id: 'p1', userId: 'u-op', seat: 1, displayName: '상대', isHost: false, connected: true, scorecard: { scores: { ones: 3 } } },
  ];
  recomputeMySeat();
  mpMessages = []; mpChatSeen = 0;
  mpRoom = { id: 'c1', code: 'CHAT01', status: 'playing', helperAllowed: false, rulePreset: 'default', maxPlayers: 4, hostId: 'u-me', currentSeat: 0, round: 3, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rollsUsed: 1, winnerSeat: null, isTie: false };
  showScreen('mp-game');
  renderMpGame();

  // 1) 게임: 💬 → 채팅 탭 사이드바, 게임판은 그대로 보임
  $('#mp-chat-open-g').click();
  await wait(350);
  check('💬 → 사이드바(채팅 탭) 열림', vis('#mp-side') && vis('#mp-chat') && !vis('#mp-side-players'));
  const die = $('#mp-dice .die'), dr = die.getBoundingClientRect();
  check('채팅 열어도 게임판이 안 가려짐(주사위 히트 테스트)', die.contains(document.elementFromPoint(dr.left + dr.width / 2, dr.top + dr.height / 2)));
  check('사이드바가 게임 화면 안에 있음', $('#mp-side').parentElement === $('#mp-game'));
  check('창 폭 넓어짐(410)', innerWidth >= 400, innerWidth);
  check('사이드바 연 상태 스크롤 없음', fits(), sizeOf());
  check('채팅 입력란에 포커스', document.activeElement === $('#mp-chat-text'));

  // 2) 입력 중엔 게임 키 대신 글자 입력, Enter 로 보내기
  key('Digit1', '1');
  check('입력 중 1 키는 보관 안 함', rpcCalls.length === 0 && mpRoom.held.every((h) => !h), JSON.stringify(rpcCalls));
  $('#mp-chat-text').value = '안녕';
  key('Enter', 'Enter');
  check('Enter → 채팅 보냄', sent.length === 1 && sent[0].event === 'chat' && sent[0].payload.text === '안녕', JSON.stringify(sent));
  // 3) Esc → 입력만 끝내고 사이드바는 유지, 그 뒤엔 게임 키 동작
  key('Escape', 'Escape');
  check('Esc → 입력 끝, 사이드바 유지', document.activeElement !== $('#mp-chat-text') && vis('#mp-side') && vis('#mp-chat'));
  key('Digit1', '1');
  await wait(20);
  check('입력 끝난 뒤 1 키 → 보관(set_held)', rpcCalls.includes('set_held') && mpRoom.held[0] === true, JSON.stringify(rpcCalls));
  key('Slash', '?');
  check('채팅 탭 열린 채 ? → 단축키 도움말', !$('#keys-help').classList.contains('hidden'));
  key('Escape', 'Escape');

  // 4) 백틱 → 플레이어 탭으로 전환, 한 번 더 → 닫힘
  key('Backquote', '`');
  check('백틱 → 플레이어 탭', vis('#mp-side') && vis('#mp-side-players') && !vis('#mp-chat'));
  check('플레이어 탭에 플레이어 목록', !!$('#mp-side-players') && $('#mp-side-players').querySelectorAll('.mp-prow').length === 2);
  key('Backquote', '`');
  await wait(350);
  check('백틱 다시 → 사이드바 닫힘', !vis('#mp-side'));
  check('닫으면 창 폭 복귀 요청(yd-side false)', window.__ydSideReq === false, window.__ydSideReq);

  // 5) 닫혀 있을 때 온 메시지는 💬 배지, 채팅 탭을 열면 읽음
  onChatMessage({ userId: 'u-op', displayName: '상대', text: '빨리', ts: Date.now() });
  const badge = $('#mp-chat-open-g .mp-chat-badge');
  check('닫힌 동안 새 메시지 → 💬 배지 1', !badge.classList.contains('hidden') && badge.textContent === '1', badge.textContent);
  $('#mp-chat-open-g').click();
  check('채팅 탭 열면 배지 사라짐', badge.classList.contains('hidden'));
  check('받은 메시지 표시', $('#mp-chat-msgs').textContent.includes('빨리'));
  $('#mp-chat-open-g').click();
  check('💬 다시 → 닫힘', !vis('#mp-side'));

  // 6) 대기실: 채팅 탭만, 사이드바가 대기실 화면 안으로
  mpRoom = { ...mpRoom, status: 'lobby', currentSeat: null, dice: [], held: [], rollsUsed: 0 };
  showScreen('mp-lobby');
  renderLobby();
  $('#mp-chat-open-l').click();
  await wait(350);
  check('대기실 💬 → 채팅 사이드바', vis('#mp-side') && vis('#mp-chat'));
  check('대기실엔 플레이어 탭 버튼 없음', !vis('#mp-tab-players'));
  check('사이드바가 대기실 화면 안에 있음', $('#mp-side').parentElement === $('#mp-lobby'));
  check('대기실 사이드바 스크롤 없음', fits(), sizeOf());
  // 7) 채팅 연 채로 게임 시작 → 사이드바 유지, 게임 화면으로 이동
  key('Escape', 'Escape');
  mpRoom = { ...mpRoom, status: 'playing', currentSeat: 1, round: 0, dice: [1, 1, 2, 3, 4], held: [false, false, false, false, false], rollsUsed: 1 };
  showScreen('mp-game');
  renderMpGame();
  check('게임 시작해도 채팅 사이드바 유지', vis('#mp-side') && vis('#mp-chat') && $('#mp-side').parentElement === $('#mp-game'));
  check('게임에선 플레이어 탭 버튼 보임', vis('#mp-tab-players'));
  // 8) 플레이어 탭 연 채로 대기실로 → 닫힘
  if ($('#mp-tab-players')) $('#mp-tab-players').click();
  check('탭 클릭 → 플레이어 탭', vis('#mp-side-players') && !vis('#mp-chat'));
  mpRoom = { ...mpRoom, status: 'lobby' };
  showScreen('mp-lobby');
  check('플레이어 탭 연 채 대기실로 → 닫힘', !vis('#mp-side'));
  // 9) 솔로로 가면 닫힘
  $('#mp-chat-open-l').click();
  enterSolo();
  await wait(350);
  check('솔로로 가면 사이드바 닫힘, 폭 복귀 요청', !vis('#mp-side') && window.__ydSideReq === false, window.__ydSideReq);

  // 정리
  rpc = saved.rpc; mpChannel = saved.channel;
  mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null; mpMessages = []; mpChatSeen = 0;
  showScreen('mp-lobby');
  return list;
};

// ── 단계 mpreentry: 좌석을 둔 채 솔로(#73), 결과 화면 재진입 중복 등록(#74), 끝난 방 재참가 평균 중복(#75) (270×380) ──
// 서버 응답은 바로 돌려주는 가짜 서버, Realtime 이벤트는 refetchRoom 직접 호출로 흉내 냄(네트워크 없음).
window.__ydTest.mpreentry = async () => {
  const { $, collector, key, soloState } = window.__ydT;
  const { list, check } = collector();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const hidden = (sel) => $(sel).classList.contains('hidden');
  const saved = { rpc, from: mpc.from, channel: mpc.channel, removeChannel: mpc.removeChannel, fetch: window.fetch, ensureAnon };
  const savedInclude = avgLoadInclude();
  const FULL = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, choice: 20, fourKind: 0, fullHouse: 0, smallStraight: 15, largeStraight: 0, yacht: 0 };
  const rooms = {}; // 방 id → { room, players } (서버 행)
  let srv = null; // 지금 조회 대상 방
  const calls = []; // 보낸 rpc 이름
  let submits = 0;
  rpc = async (name, p) => {
    calls.push(name);
    if (name === 'join_room') return { room_id: srv.room.id, code: srv.room.code };
    if (name === 'leave_room' && srv && srv.players) srv.players[0].connected = false; // 끝난 방은 멤버 행 유지
    return null;
  };
  ensureAnon = async () => 'u-me';
  mpc.channel = () => { const ch = { on: () => ch, subscribe: () => ch, send: () => Promise.resolve('ok') }; return ch; };
  mpc.removeChannel = () => {};
  mpc.from = (table) => {
    const q = {};
    q.select = () => q; q.eq = () => q;
    q.maybeSingle = q.order = () => Promise.resolve({ data: table === 'rooms' ? clone(srv.room) : clone(srv.players), error: null });
    return q;
  };
  window.fetch = (url, opts) => {
    if (String(url).includes('submit_score')) { submits++; return Promise.resolve(new Response('{}', { status: 200 })); }
    return saved.fetch(url, opts);
  };
  function makeRoom(id, n) {
    rooms[id] = {
      room: {
        id, code: 'RE' + n + 'AAA', status: 'playing', helper_allowed: false, rule_preset_id: 'default', max_players: 4,
        host_id: 'u-op', current_seat: 1, round: 11, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rolls_used: 1,
        winner_seat: null, is_tie: false, kibitz_allowed: true, nudge_allowed: true,
        turn_started_at: '2026-12-08T00:0' + n + ':00Z', created_at: '2026-12-08T00:00:00Z', updated_at: '2026-12-08T00:00:00Z',
      },
      players: [
        { id: id + 'p0', room_id: id, user_id: 'u-me', seat: 0, display_name: '나', is_host: false, connected: true, scorecard: { scores: {} } },
        { id: id + 'p1', room_id: id, user_id: 'u-op', seat: 1, display_name: '상대', is_host: true, connected: true, scorecard: { scores: {} } },
      ],
    };
    return rooms[id];
  }
  // 로비에서 방에 들어감(mpJoin 의 join_room 뒤 경로).
  async function join(id) { srv = rooms[id]; mpUserId = 'u-me'; showScreen('mp-lobby'); await enterRoom(id); await tick(); }
  function serverFinish() {
    srv.players[0].scorecard = { scores: clone(FULL) };
    srv.players[1].scorecard = { scores: { ones: 1 } };
    Object.assign(srv.room, { status: 'finished', round: 12, current_seat: null, winner_seat: 0, dice: [], held: [], rolls_used: 0 });
  }
  const mpAvg = () => avgStats['multi:default'].count;
  const fresh = () => { handleRoomGone(); setLobbyMsg(''); };

  fresh();
  avgSaveInclude(true);
  reset();
  // ── #73: 좌석을 둔 채 솔로 중엔 방 이벤트가 와도 화면이 바뀌지 않음 ──
  makeRoom('A', 1);
  await join('A');
  check('(전제) 방 A 게임 화면', currentScreenName() === 'mp-game', currentScreenName());
  enterSolo();
  soloState({ dice: [1, 2, 3, 4, 5], rolls: 2, rolled: true });
  Object.assign(srv.room, { current_seat: 0, rolls_used: 0, dice: [], held: [] }); // 상대가 기록 → 내 차례
  await refetchRoom();
  check('솔로 중 내 차례가 와도 솔로 화면 유지', currentScreenName() === 'solo', currentScreenName());
  key('Space', ' ');
  key('KeyQ', 'q');
  await tick(); await tick(); // mpRoll 은 보관 동기화(settle)를 기다린 뒤 보냄
  check('솔로 키는 솔로에만(roll_dice, assign_category 안 나감)', !calls.includes('roll_dice') && !calls.includes('assign_category'), calls.join());
  check('솔로 키가 솔로 보드에 적용(굴린 뒤 1 칸 기록)', state.filled.ones !== undefined && state.turn === 1, state.turn + ' / ' + JSON.stringify(state.filled));
  srv.players.push({ id: 'Ap2', room_id: 'A', user_id: 'u-x', seat: 2, display_name: '광휘', is_host: false, connected: true, scorecard: { scores: {} } });
  await refetchRoom();
  check('솔로 중 플레이어 입장에도 솔로 화면 유지', currentScreenName() === 'solo', currentScreenName());

  // ── #73: 솔로 결과창 유지 + 솔로 중 멀티가 끝나도 그대로, 멀티로 가면 결과 화면 ──
  soloState({ turn: 12, rolled: false, filled: { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, choice: 20, fourkind: 0, fullhouse: 0, small: 15, large: 0, yacht: 0 } });
  gameOver();
  check('(전제) 솔로 결과창 표시', !hidden('#over'));
  const avg0 = mpAvg();
  serverFinish();
  await refetchRoom();
  check('솔로 중 멀티 종료: 솔로 화면, 결과창 유지', currentScreenName() === 'solo' && !hidden('#over'), currentScreenName());
  check('솔로 중 멀티 종료: 평균 1회 기록', mpAvg() === avg0 + 1, mpAvg() - avg0);
  await enterMp();
  check('멀티로 가면 결과 화면', currentScreenName() === 'mp-over', currentScreenName());
  check('결과 화면 등록 버튼 사용 가능', !$('#mp-lb-submit').disabled && $('#mp-lb-msg').textContent === '', $('#mp-lb-msg').textContent);

  // ── #74: 등록 뒤 솔로에 다녀오고 이벤트가 와도 등록 완료 유지 ──
  $('#mp-lb-name').value = 'tester';
  await mpSubmitScore();
  check('(전제) 등록 1회, 등록 완료', submits === 1 && $('#mp-lb-msg').textContent.includes('등록 완료'), submits);
  enterSolo();
  check('멀티에 다녀와도 솔로 결과창 복원', currentScreenName() === 'solo' && !hidden('#over'));
  srv.players[1].connected = false; // 상대가 나감
  await refetchRoom();
  check('솔로 중 상대 퇴장에도 솔로 화면 유지', currentScreenName() === 'solo', currentScreenName());
  await enterMp();
  check('다시 결과 화면: 등록 완료 유지, 버튼 잠김', currentScreenName() === 'mp-over' && $('#mp-lb-submit').disabled && $('#mp-lb-msg').textContent.includes('등록 완료'), $('#mp-lb-msg').textContent);
  await mpSubmitScore();
  check('같은 게임 다시 등록 안 됨(submit_score 1회)', submits === 1, submits);
  check('결과 화면 재진입으로 평균 중복 없음', mpAvg() === avg0 + 1, mpAvg() - avg0);

  // ── #74: 앱 재시작 뒤 끝난 방 자동 재참가 → 등록 완료 유지 ──
  mpRoom = null; mpPlayers = []; mySeat = null; mpResultOpen = false; mpResult = null; mpLbSubmitted = false;
  avgMpPrevStatus = null; avgMpCounted = false; avgMpIncludeThisGame = false;
  localStorage.setItem('yd_mp_code', srv.room.code); localStorage.setItem('yd_mp_name', '나');
  showScreen('solo');
  await enterMp(); await tick();
  check('(전제) 재시작 뒤 재참가 → 결과 화면', currentScreenName() === 'mp-over', currentScreenName());
  check('재시작 뒤에도 등록 완료 유지, 버튼 잠김', $('#mp-lb-submit').disabled && $('#mp-lb-msg').textContent.includes('등록 완료'), $('#mp-lb-msg').textContent);
  await mpSubmitScore();
  check('재시작 뒤 같은 게임 다시 등록 안 됨', submits === 1, submits);

  // ── #75: 끝난 방에서 나간 뒤 같은 방 재참가 → 평균 중복 없음 ──
  fresh();
  makeRoom('B', 2);
  await join('B');
  serverFinish(); await refetchRoom();
  const avgB = mpAvg();
  check('(전제) 방 B 결과 화면', currentScreenName() === 'mp-over', currentScreenName());
  await mpLeave();
  check('(전제) 방 나가기 → leave_room', calls[calls.length - 1] === 'leave_room', calls.join());
  await join('B');
  check('(전제) 끝난 방 B 재참가 → 결과 화면', currentScreenName() === 'mp-over', currentScreenName());
  check('끝난 방 재참가해도 평균 그대로', mpAvg() === avgB, mpAvg() - avgB);
  // 연습(포함 OFF) 게임 C → 포함 ON 게임 D → C 재참가해도 C 는 기록 안 됨
  await mpLeave();
  avgSaveInclude(false);
  makeRoom('C', 3);
  await join('C');
  serverFinish(); await refetchRoom();
  await mpLeave();
  avgSaveInclude(true);
  makeRoom('D', 4);
  await join('D');
  serverFinish(); await refetchRoom();
  const avgD = mpAvg();
  await mpLeave();
  await join('C');
  check('연습 게임 방 재참가해도 기록 안 됨', mpAvg() === avgD, mpAvg() - avgD);

  // ── #73: 솔로 중 방이 사라지면 솔로 유지, 멀티로 갈 때 안내 ──
  await mpLeave();
  makeRoom('E', 5);
  await join('E');
  enterSolo();
  srv.room = null; // 방 삭제
  await refetchRoom();
  check('솔로 중 방 삭제: 솔로 화면 유지', currentScreenName() === 'solo' && mpRoom === null, currentScreenName());
  await enterMp();
  check('멀티로 가면 대기실 첫 화면 + 방 종료 안내', currentScreenName() === 'mp-lobby' && !hidden('#mp-entry') && $('#mp-msg').textContent === '방이 종료되었습니다.', $('#mp-msg').textContent);

  // 정리
  rpc = saved.rpc; mpc.from = saved.from; mpc.channel = saved.channel; mpc.removeChannel = saved.removeChannel;
  window.fetch = saved.fetch; ensureAnon = saved.ensureAnon;
  avgSaveInclude(savedInclude);
  fresh();
  mpUserId = null;
  try { localStorage.removeItem('yd_mp_name'); } catch (_) {}
  reset();
  showScreen('mp-lobby');
  return list;
};

// ── 단계 mplong: 긴 닉네임 헤더 넘침(#77), 평균 집계 체크박스 무채색(#76) (270×380, 사이드바 열면 410) ──
window.__ydTest.mplong = async () => {
  const { $, collector, fits, sizeOf } = window.__ydT;
  const { list, check } = collector();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const savedRpc = rpc;
  rpc = async () => null; // 네트워크 없음
  // 헤더 버튼이 모두 창 안에 있고 그 자리를 누르면 그 버튼이 눌리는지(넘친 버튼, 패널 아래 깔림 방지)
  const btnsInView = () => [...document.querySelectorAll('#mp-game .top-btns button')].every((b) => {
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 0.5 && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  });
  const topH = () => Math.round($('#mp-game .top').getBoundingClientRect().height);
  function setup(opName, room) {
    mpUserId = 'u-me';
    mpPlayers = [
      { id: 'p0', userId: 'u-me', seat: 0, displayName: '나', isHost: true, connected: true, scorecard: { scores: {} } },
      { id: 'p1', userId: 'u-op', seat: 1, displayName: opName, isHost: false, connected: true, scorecard: { scores: { ones: 3 } } },
    ];
    recomputeMySeat();
    mpRoom = Object.assign({ id: 'g1', code: 'LONG01', status: 'playing', helperAllowed: false, rulePreset: 'default', maxPlayers: 4, hostId: 'u-me',
      currentSeat: 1, round: 3, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rollsUsed: 1, winnerSeat: null, isTie: false,
      kibitzAllowed: true, nudgeAllowed: true }, room || {});
    showScreen('mp-game');
    renderMpGame();
  }

  // 공용 fits() 는 세로만 봄 → 가로 넘침도 따로 봄
  const noHScroll = () => document.scrollingElement.scrollWidth <= document.scrollingElement.clientWidth;
  // 앞 단계에서 열린 사이드바가 남아 있으면 창이 410 이라 닫고 시작
  if (mpSideOpen) { setSide(false); await wait(350); }
  // 기준: 내 차례('내 차례') 헤더 높이
  setup('상대', { currentSeat: 0 });
  await wait(30);
  check('(전제) 사이드바 닫힘, 창 270', !mpSideOpen && innerWidth <= 280, innerWidth);
  const baseH = topH();
  const NAMES = [['라틴 24자', 'SuperLongNicknameNoSpace'], ['W 24자', 'W'.repeat(24)], ['한글 24자', '가나다라마바사아자차카타파하가나다라마바사아자차']];
  for (const [label, nm] of NAMES) {
    setup(nm);
    await wait(30);
    check(`${label}: 상대 차례 스크롤 없음`, fits() && noHScroll(), sizeOf() + ' / ' + document.scrollingElement.scrollWidth);
    check(`${label}: 헤더 버튼 5개 창 안, 누를 수 있음`, btnsInView());
    check(`${label}: 헤더 높이 유지`, topH() === baseH, topH() + ' vs ' + baseH);
    check(`${label}: ' 차례' 유지, 전체 문구는 title`, $('#mp-turn-label').textContent === nm + ' 차례' && $('#mp-turn-label').title === nm + ' 차례', $('#mp-turn-label').title);
  }
  // 요트의 달인 문구는 자르지 않음(+100 이 보여야 함)
  setup('상대', { rulePreset: 'additional', currentSeat: 0, dice: [6, 6, 6, 6, 6] });
  mpPlayers[0].scorecard = { scores: { yacht: 50 } };
  renderMpGame();
  await wait(30);
  const tl = $('#mp-turn-label');
  const cut = [...tl.querySelectorAll('*')].concat(tl).some((e) => e.scrollWidth > e.clientWidth + 1);
  check('요트의 달인 문구 잘리지 않음', tl.textContent.includes('+100') && !cut, tl.textContent);
  check('요트의 달인: 스크롤 없음, 버튼 창 안', fits() && noHScroll() && btnsInView(), sizeOf());

  // 대기실: 내 이름이 길어도 '방장', '나' 태그 표시
  setup('상대');
  mpPlayers[0].displayName = 'W'.repeat(24);
  mpRoom.status = 'lobby'; mpRoom.currentSeat = null;
  showScreen('mp-lobby');
  renderLobby();
  await wait(30);
  const myRow = $('#mp-players .mp-prow');
  const tags = myRow ? [...myRow.querySelectorAll('.mp-tag')] : [];
  const pn = myRow && myRow.querySelector('.pn');
  check('대기실: 긴 이름이어도 방장, 나 태그가 보임', tags.length === 2 && tags.every((t) => {
    const r = t.getBoundingClientRect();
    return r.width > 0 && r.right <= pn.getBoundingClientRect().right + 0.5;
  }), tags.map((t) => Math.round(t.getBoundingClientRect().right)).join() + ' / ' + (pn && Math.round(pn.getBoundingClientRect().right)));
  check('대기실: 전체 이름은 title', !!myRow && !!myRow.querySelector('[title="' + 'W'.repeat(24) + '"]'));
  check('대기실: 스크롤 없음', fits() && noHScroll(), sizeOf());

  // 사이드바(410px)에서 긴 이름 상대 상세. 숨은 창은 줄인 폭이 늦게 반영돼서 맨 뒤에 둠.
  const LONG = 'W'.repeat(24);
  setup(LONG);
  setSide(true, 'players');
  setSideSeat(1);
  await wait(350);
  check('(전제) 사이드바 열림, 창 410', innerWidth >= 400, innerWidth);
  check('사이드바: 스크롤 없음', fits() && noHScroll(), sizeOf() + ' / ' + document.scrollingElement.scrollWidth);
  check('사이드바: 헤더 버튼 5개 창 안, 누를 수 있음', btnsInView());
  const dh = $('.mp-dhead');
  check('사이드바 상세 제목: 말줄임, 전체 이름은 title', !!dh && getComputedStyle(dh).textOverflow === 'ellipsis' && dh.title === LONG + ' 상세', dh && dh.title);
  setSide(false);

  // #76: 솔로 결과창 '평균 집계' 체크박스는 테마 강조색(무채색), 다크 테마면 다크 컨트롤
  const root = document.documentElement;
  const savedTheme = root.dataset.theme;
  const cs = () => getComputedStyle($('#avg-include'));
  root.dataset.theme = 'dark';
  check('체크박스 다크: 강조색 #d7d7de, 다크 컨트롤', cs().accentColor === 'rgb(215, 215, 222)' && cs().colorScheme === 'dark', cs().accentColor + ' / ' + cs().colorScheme);
  root.dataset.theme = 'light';
  check('체크박스 라이트: 강조색 #18181b, 라이트 컨트롤', cs().accentColor === 'rgb(24, 24, 27)' && cs().colorScheme === 'light', cs().accentColor + ' / ' + cs().colorScheme);
  root.dataset.theme = savedTheme;

  // 정리
  rpc = savedRpc;
  mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null;
  showScreen('mp-lobby');
  return list;
};

// ── 단계 polish: 트레이 헬퍼 사용성 다듬기(#71) (270×380) ──
window.__ydTest.polish = async () => {
  const { $, collector, key, setHelper, soloState, stubFetch } = window.__ydT;
  const { list, check } = collector();
  const saved = { rpc, ensureAnon, enterRoom };
  const rgb = (c) => (c.match(/\d+/g) || []).slice(0, 3).map(Number);
  // 무채색: 트레이 팔레트 회색은 살짝 푸른 기(최대와 최소의 차 7~9, 예: --hold 86,86,95)라 12 까지 허용. 기본 파랑 #0075FF 는 255
  const gray = (c) => { const v = rgb(c); return Math.max(...v) - Math.min(...v) <= 12; };

  // 1) 테이블 로드가 한 번 실패해도 H 를 껐다 켜면 다시 받음
  showScreen('solo');
  setHelper(false);
  setSoloPreset('additional');
  soloState({});
  const savedUrl = HELPER_TABLE.additional.url;
  HELPER_TABLE.additional.url = '../public/__missing__.bin';
  helperTables.additional = { status: 'idle', advisor: null, promise: null };
  setHelper(true);
  await helperTables.additional.promise;
  check('(전제) 없는 테이블 → error', helperTables.additional.status === 'error', helperTables.additional.status);
  HELPER_TABLE.additional.url = savedUrl; // 일시 오류가 풀림
  setHelper(false);
  setHelper(true);
  await helperTables.additional.promise;
  check('로드 실패 뒤 H 를 껐다 켜면 다시 받아 ready', helperTables.additional.status === 'ready', helperTables.additional.status);

  // 2) H 를 길게 누르면(키 반복) 한 번만 토글
  setHelper(false);
  const seq = [];
  key('KeyH', 'h'); seq.push(helperOn);
  for (let i = 0; i < 4; i++) { key('KeyH', 'h', { repeat: true }); seq.push(helperOn); }
  check('H 키 반복은 토글 안 함', seq.join() === 'true,true,true,true,true', seq.join());
  setHelper(false);
  setSoloPreset('default');

  // 3, 4) 방 만들기 칩: 켜짐이 모양(무채색), aria-pressed 로 구분, 방을 만들거나 나가면 헬퍼 비허용으로
  rpc = async (name) => (name === 'create_room' ? { room_id: 'c71', code: 'POL071' } : null);
  ensureAnon = async () => 'u-me';
  enterRoom = async () => {};
  mpRoom = null;
  showScreen('mp-lobby');
  renderLobby();
  const chip = $('#mp-helper-toggle');
  const offStyle = { color: getComputedStyle(chip).color, border: getComputedStyle(chip).borderColor };
  check('(전제) 헬퍼 칩 기본 꺼짐', chip.textContent === '헬퍼 비허용', chip.textContent);
  check('헬퍼 칩 꺼짐: aria-pressed false', chip.getAttribute('aria-pressed') === 'false', chip.getAttribute('aria-pressed'));
  chip.click();
  const on = getComputedStyle(chip);
  check('헬퍼 칩 켜짐: aria-pressed true, 글자, 테두리가 꺼짐과 다름(무채색)',
    chip.textContent === '헬퍼 허용' && chip.getAttribute('aria-pressed') === 'true' && on.color !== offStyle.color && on.borderColor !== offStyle.border && gray(on.color) && gray(on.borderColor),
    [chip.textContent, chip.getAttribute('aria-pressed'), offStyle.color, on.color, offStyle.border, on.borderColor].join(' / '));
  check('훈수, 재촉 칩도 aria-pressed 로 상태 표시', $('#mp-kibitz-toggle').getAttribute('aria-pressed') === 'true' && $('#mp-nudge-toggle').getAttribute('aria-pressed') === 'true');
  $('#mp-kibitz-toggle').click();
  check('훈수 칩 끄면 aria-pressed false', $('#mp-kibitz-toggle').getAttribute('aria-pressed') === 'false' && $('#mp-kibitz-toggle').textContent === '훈수 비허용');
  $('#mp-kibitz-toggle').click();
  $('#mp-name').value = '나';
  await mpCreate();
  check('방을 만들면 헬퍼 칩이 비허용으로', chip.textContent === '헬퍼 비허용' && chip.getAttribute('aria-pressed') === 'false', chip.textContent);
  chip.click();
  mpRoom = { id: 'c71', code: 'POL071', status: 'lobby' };
  await mpLeave();
  check('방을 나가면 헬퍼 칩이 비허용으로', chip.textContent === '헬퍼 비허용' && chip.getAttribute('aria-pressed') === 'false', chip.textContent);
  chip.click();
  mpRoom = { id: 'c72', code: 'POL072', status: 'lobby' };
  handleRoomGone();
  setLobbyMsg('');
  check('방이 사라져도 헬퍼 칩이 비허용으로', chip.textContent === '헬퍼 비허용' && chip.getAttribute('aria-pressed') === 'false', chip.textContent);

  // 5) 등록 제외 문구는 띄어쓰기 단위로 줄바꿈(음절 사이에서 안 끊김)
  function wordsUnbroken(el) {
    const tn = [...el.childNodes].find((n) => n.nodeType === 3);
    if (!tn) return false;
    let i = 0, ok = true, lines = new Set();
    for (const w of tn.textContent.split(' ')) {
      if (w) {
        const r = document.createRange();
        r.setStart(tn, i); r.setEnd(tn, i + w.length);
        const tops = new Set([...r.getClientRects()].map((x) => Math.round(x.top)));
        tops.forEach((t) => lines.add(t));
        if (tops.size > 1) ok = false;
      }
      i += w.length + 1;
    }
    return { ok, lines: lines.size };
  }
  mpUserId = 'u-me';
  mpResult = { room: { id: 'g71', helperAllowed: true, rulePreset: 'default', turnStartedAt: 't71', winnerSeat: 0, isTie: false }, players: [] };
  showScreen('mp-over');
  initMpOver();
  await new Promise((r) => setTimeout(r, 30));
  const w1 = wordsUnbroken($('#mp-lb-msg'));
  check('멀티 결과: 등록 제외 문구가 단어 중간에서 안 끊김', $('#mp-lb-msg').textContent.includes('등록 제외') && w1.ok, $('#mp-lb-msg').textContent + ' ' + JSON.stringify(w1));
  showScreen('solo');
  $('#over').classList.remove('hidden');
  $('#lb-msg').textContent = '헬퍼·되돌리기 사용 — 리더보드 등록 제외';
  await new Promise((r) => setTimeout(r, 30));
  const w2 = wordsUnbroken($('#lb-msg'));
  check('솔로 결과: 등록 제외 문구가 단어 중간에서 안 끊김', w2.ok, JSON.stringify(w2));
  $('#over').classList.add('hidden');

  // 6) 결과에 내 자리가 없으면, 결과도 방도 없으면 등록 안 함(네트워크 없이 반환)
  const net = stubFetch('submit_score');
  mpResult = { room: { id: 'g73', helperAllowed: false, rulePreset: 'default', turnStartedAt: 't73', winnerSeat: 0, isTie: false }, players: [{ id: 'q0', userId: 'u-other', seat: 0, scorecard: { scores: { ones: 3 } } }] };
  mpLbSubmitted = false;
  $('#mp-lb-name').value = 'tester';
  await mpSubmitScore();
  check('결과에 내 자리가 없으면 submit_score 안 보냄', net.calls === 0, net.calls);
  mpResult = null; mpRoom = null; mpLbSubmitted = false;
  await mpSubmitScore();
  check('결과도 방도 없으면 submit_score 안 보냄', net.calls === 0, net.calls);
  net.restore();

  // 정리
  rpc = saved.rpc; ensureAnon = saved.ensureAnon; enterRoom = saved.enterRoom;
  mpResult = null; mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null; mpLbSubmitted = false;
  try { localStorage.removeItem('yd_mp_code'); localStorage.removeItem('yd_mp_name'); } catch (_) {}
  setHelper(false);
  reset();
  showScreen('mp-lobby');
  return list;
};

// ── 단계 kibitzhold: 주사위 고정 훈수(#97) — 웹 multiplayerStore 와 같은 이벤트(kibitz_hold), payload, 규칙 (270×380) ──
window.__ydTest.kibitzhold = async () => {
  const { $, collector, key } = window.__ydT;
  const { list, check } = collector();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const saved = { rpc, from: mpc.from, channel: mpChannel };
  const rpcCalls = [];
  rpc = async (name) => { rpcCalls.push(name); return null; };
  // 내가 보낸 broadcast 기록 + self:true 처럼 같은 받기 경로로 되돌림
  const sent = [];
  mpChannel = { send: (m) => { sent.push(clone(m)); if (m.event === 'kibitz_hold') onKibitzHold(clone(m.payload)); if (m.event === 'kibitz') onKibitz(clone(m.payload)); return Promise.resolve('ok'); } };
  let srvRoom = null;
  const srvPlayers = [
    { id: 'p0', room_id: 'k1', user_id: 'u-me', seat: 0, display_name: '나', is_host: true, connected: true, scorecard: { scores: {} } },
    { id: 'p1', room_id: 'k1', user_id: 'u-op', seat: 1, display_name: '상대', is_host: false, connected: true, scorecard: { scores: {} } },
    { id: 'p2', room_id: 'k1', user_id: 'u-x', seat: 2, display_name: '광휘', is_host: false, connected: true, scorecard: { scores: {} } },
  ];
  mpc.from = (table) => {
    const q = {};
    q.select = () => q; q.eq = () => q;
    q.maybeSingle = q.order = () => Promise.resolve({ data: table === 'rooms' ? clone(srvRoom) : clone(srvPlayers), error: null });
    return q;
  };
  async function enter(opts) {
    srvRoom = Object.assign({
      id: 'k1', code: 'KIB097', status: 'playing', helper_allowed: false, rule_preset_id: 'default', max_players: 4, host_id: 'u-me',
      current_seat: 1, round: 3, dice: [2, 3, 3, 5, 6], held: [false, false, false, false, false], rolls_used: 1,
      winner_seat: null, is_tie: false, kibitz_allowed: true, nudge_allowed: true, turn_started_at: 't',
    }, opts || {});
    mpUserId = 'u-me';
    mpKibitzHold = []; mpKibitz = [];
    showScreen('mp-lobby');
    mpRoom = { id: 'k1', status: 'lobby', code: '', dice: [], held: [], rollsUsed: 0 };
    await refetchRoom();
    await tick();
  }
  async function server(patch) { Object.assign(srvRoom, patch); await refetchRoom(); await tick(); }
  const holdSent = () => sent.filter((m) => m.event === 'kibitz_hold').map((m) => m.payload);
  const H = (s) => [...s].map((c) => c === 'H');
  const fromX = (held, over) => Object.assign({ userId: 'u-x', displayName: '광휘', seat: 1, round: 3, roll: 1, held, ts: 1 }, over || {});
  const dieEl = (i) => $('#mp-dice').children[i];
  const marks = () => [0, 1, 2, 3, 4].map((i) => { const t = dieEl(i).querySelector('.kib-n'); return dieEl(i).classList.contains('kib') ? (t ? t.textContent : '?') : '.'; }).join('');

  check('고정 훈수 함수 정의됨', typeof onKibitzHold === 'function' && typeof mpToggleKibitzHold === 'function');
  if (typeof onKibitzHold !== 'function') { rpc = saved.rpc; mpc.from = saved.from; mpChannel = saved.channel; mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null; showScreen('mp-lobby'); return list; }
  // 1) 상대 차례(굴린 뒤): 1~5 키, 주사위 클릭 = 고정 훈수. 실제 보관, set_held 는 그대로
  await enter();
  check('(전제) 상대 차례 게임 화면', currentScreenName() === 'mp-game' && mpOtherTurn(), currentScreenName());
  key('Digit1', '1');
  check('1 키 → 고정 훈수 보냄(웹과 같은 payload)', JSON.stringify(holdSent()) === JSON.stringify([{ userId: 'u-me', displayName: '나', seat: 1, round: 3, roll: 1, held: H('H....'), ts: holdSent()[0] && holdSent()[0].ts }]), JSON.stringify(holdSent()));
  dieEl(3).click();
  check('주사위 클릭 → 4번도 추가', JSON.stringify((holdSent().at(-1) || {}).held) === JSON.stringify(H('H..H.')), JSON.stringify(holdSent().at(-1)));
  check('내 고정 훈수 표시(점선, 사람 수)', marks() === '1..1.', marks());
  check('실제 보관, set_held 는 그대로', mpRoom.held.every((h) => !h) && !rpcCalls.includes('set_held') && dieEl(0).classList.contains('held') === false, JSON.stringify(rpcCalls));
  check('전체 이름은 title', (dieEl(0).querySelector('.kib-n') || {}).title === '나 고정 훈수');
  // 2) 다른 사람 고정 훈수도 받아 주사위별 사람 수
  onKibitzHold(fromX(H('H.H..')));
  check('다른 사람 고정 훈수 받음(주사위별 사람 수)', marks() === '2.11.', marks());
  check('여러 명이면 title 에 모두', (dieEl(0).querySelector('.kib-n') || {}).title === '나, 광휘 고정 훈수', (dieEl(0).querySelector('.kib-n') || {}).title);
  // 3) 다시 누르면 빼고, 모두 빼면 내 훈수 없어짐
  key('Digit1', '1'); key('Digit4', '4');
  check('모두 빼면 내 표시 사라짐(광휘 것만)', marks() === '1.1..' && JSON.stringify((holdSent().at(-1) || {}).held) === JSON.stringify(H('.....')), marks());
  // 4) 받지 않는 것: 지난 굴림, 지난 차례, 차례인 사람, 방 멤버 아님, 잘못된 모양
  onKibitzHold(fromX(H('....H'), { roll: 2 }));
  onKibitzHold(fromX(H('....H'), { round: 2 }));
  onKibitzHold(fromX(H('....H'), { seat: 0 }));
  onKibitzHold(fromX(H('....H'), { userId: 'u-op' }));
  onKibitzHold(fromX(H('....H'), { userId: 'u-zz' }));
  onKibitzHold(fromX(H('...H')));
  onKibitzHold(fromX([0, 0, 0, 0, 1]));
  check('지난 굴림, 차례, 차례인 사람, 멤버 아님, 잘못된 모양은 무시', marks() === '1.1..', marks());
  // 5) 다시 굴리면, 차례가 바뀌면 사라짐
  await server({ rolls_used: 2, dice: [6, 6, 1, 2, 3] });
  check('다시 굴리면 고정 훈수 사라짐', marks() === '.....' && mpKibitzHold.length === 0, marks());
  key('Digit2', '2');
  check('새 굴림 번호로 보냄', (holdSent().at(-1) || {}).roll === 2, JSON.stringify(holdSent().at(-1)));
  await server({ current_seat: 2, rolls_used: 1, dice: [1, 1, 1, 1, 1] });
  check('차례가 바뀌면 사라짐', mpKibitzHold.length === 0);
  // 6) 보내지 않는 때: 굴리기 전, 마지막 굴림 뒤, 내 차례(1 키는 보관)
  const n0 = holdSent().length;
  await server({ rolls_used: 0, dice: [], held: [] });
  key('Digit1', '1');
  await server({ rolls_used: 3, dice: [1, 2, 3, 4, 5], held: [false, false, false, false, false] });
  key('Digit1', '1');
  check('굴리기 전, 마지막 굴림 뒤에는 안 보냄', holdSent().length === n0, holdSent().length - n0);
  await server({ current_seat: 0, rolls_used: 1, dice: [1, 2, 3, 4, 5], held: [false, false, false, false, false] });
  key('Digit1', '1');
  await tick(); await tick();
  check('내 차례 1 키는 실제 보관(고정 훈수 아님)', holdSent().length === n0 && mpRoom.held[0] === true, JSON.stringify(mpRoom.held));
  // 7) 칸 훈수와 따로 동작
  await enter();
  mpToggleKibitz(CATS[11]);
  key('Digit5', '5');
  mpToggleKibitz(CATS[11]); // 칸 훈수만 취소
  check('칸 훈수를 취소해도 고정 훈수는 남음', marks() === '....1' && mpKibitz.length === 0, marks());
  // 8) 단축키 도움말에 1~5 고정 훈수
  key('Slash', '?');
  const help = [...document.querySelectorAll('#keys-help .krow')].map((r) => r.textContent);
  check('도움말: 1~5 고정 훈수(상대 차례) 안내', help.some((t) => t.startsWith('1 ~ 5') && t.includes('고정 훈수')), help.join(' | '));
  key('Escape', 'Escape');
  // 9) 훈수 끈 방: 보내지도 받지도 않음
  await enter({ kibitz_allowed: false });
  const n1 = holdSent().length;
  key('Digit1', '1');
  onKibitzHold(fromX(H('H....')));
  check('훈수 끈 방은 보내지도 받지도 않음', holdSent().length === n1 && marks() === '.....', marks());

  // 정리
  rpc = saved.rpc; mpc.from = saved.from; mpChannel = saved.channel;
  mpKibitzHold = []; mpKibitz = [];
  mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null;
  showScreen('mp-lobby');
  return list;
};

// ── 단계 nudgetext: 재촉 문구(#96) — 웹 src/lib/nudge.ts 와 같은 정리 규칙, payload text (270×380) ──
window.__ydTest.nudgetext = async () => {
  const { $, collector, fits, sizeOf, key } = window.__ydT;
  const { list, check } = collector();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  check('sanitizeNudgeText 정의됨', typeof sanitizeNudgeText === 'function');
  if (typeof sanitizeNudgeText !== 'function') return list;
  const saved = { rpc, from: mpc.from, channel: mpChannel, text: localStorage.getItem('yd_nudge_text') };

  // 1) 정리 규칙(웹 nudge.test.ts 와 같은 경우)
  check('비었거나 공백, 문자열 아님 → 빨리!', ['', '   ', '\n\t', undefined, null, 3].every((v) => sanitizeNudgeText(v) === '빨리!'));
  check('공백 정리', sanitizeNudgeText('  빨리\n 좀\t\t해  ') === '빨리 좀 해', sanitizeNudgeText('  빨리\n 좀\t\t해  '));
  check('20자까지(이모지도 한 글자)', sanitizeNudgeText('가'.repeat(25)) === '가'.repeat(20) && sanitizeNudgeText('😀'.repeat(25)) === '😀'.repeat(20));

  // 방 상태(네트워크 없음)
  rpc = async () => null;
  const sent = [];
  mpChannel = { send: (m) => { sent.push(clone(m)); if (m.event === 'nudge') onNudge(clone(m.payload)); return Promise.resolve('ok'); } };
  let srvRoom = null;
  const srvPlayers = [
    { id: 'p0', room_id: 'n1', user_id: 'u-me', seat: 0, display_name: '나', is_host: true, connected: true, scorecard: { scores: {} } },
    { id: 'p1', room_id: 'n1', user_id: 'u-op', seat: 1, display_name: '상대', is_host: false, connected: true, scorecard: { scores: {} } },
    { id: 'p2', room_id: 'n1', user_id: 'u-x', seat: 2, display_name: '광휘', is_host: false, connected: true, scorecard: { scores: {} } },
  ];
  mpc.from = (table) => {
    const q = {};
    q.select = () => q; q.eq = () => q;
    q.maybeSingle = q.order = () => Promise.resolve({ data: table === 'rooms' ? clone(srvRoom) : clone(srvPlayers), error: null });
    return q;
  };
  async function enter(opts) {
    srvRoom = Object.assign({
      id: 'n1', code: 'NUD096', status: 'lobby', helper_allowed: false, rule_preset_id: 'default', max_players: 4, host_id: 'u-me',
      current_seat: null, round: 0, dice: [], held: [], rolls_used: 0,
      winner_seat: null, is_tie: false, kibitz_allowed: true, nudge_allowed: true, turn_started_at: null,
    }, opts || {});
    mpUserId = 'u-me';
    showScreen('mp-lobby');
    mpRoom = { id: 'n1', status: 'lobby', code: '', dice: [], held: [], rollsUsed: 0 };
    await refetchRoom();
    await tick();
  }

  // 2) 대기실 입력칸: 저장값 표시, 입력하면 기기에 저장, 재촉 끈 방이면 숨김, 스크롤 없음
  localStorage.setItem('yd_nudge_text', '얼른~');
  await enter();
  const inp = $('#mp-nudge-text');
  const shown = !!inp && inp.offsetParent !== null;
  check('대기실에 내 재촉 문구 입력칸(저장값, 20자, 기본 문구 안내)', shown && inp.value === '얼른~' && inp.maxLength === 20 && inp.placeholder.includes('빨리!'), inp && [inp.value, inp.maxLength, inp.placeholder].join(' / '));
  // 한 줄 입력칸이라 줄바꿈은 브라우저가 지움 → 연속 공백으로 정리 확인(줄바꿈 정리는 위 규칙 검사)
  if (inp) { inp.value = '  얼른   굴려  '; inp.dispatchEvent(new Event('input', { bubbles: true })); }
  check('입력하면 기기에 저장', localStorage.getItem('yd_nudge_text') === '  얼른   굴려  ', localStorage.getItem('yd_nudge_text'));
  check('입력칸 보이는 대기실 스크롤 없음', fits(), sizeOf());
  if (inp) { inp.focus(); key('Slash', '?'); }
  check('입력 중 ? 는 도움말 안 엶', !$('#keys-help') || $('#keys-help').classList.contains('hidden'));
  if (inp) inp.blur();
  await enter({ nudge_allowed: false });
  check('재촉 끈 방은 입력칸 숨김', !$('#mp-nudge-text') || $('#mp-nudge-text').offsetParent === null);

  // 3) 보내기: 저장한 문구를 정리해서 payload text 로, 내 화면에도 그 문구
  await enter({ status: 'playing', current_seat: 1, round: 2, dice: [1, 2, 3, 4, 5], held: [false, false, false, false, false], rolls_used: 1 });
  mpNudgeReadyAt = 0; mpNudgeLastFrom.clear();
  mpSendNudge();
  const p = (sent.filter((m) => m.event === 'nudge').at(-1) || {}).payload || {};
  check('재촉 payload 에 정리한 문구(웹과 같은 모양)', JSON.stringify(Object.keys(p).sort()) === JSON.stringify(['displayName', 'text', 'toSeat', 'ts', 'userId']) && p.text === '얼른 굴려', JSON.stringify(p));
  const pop = $('#nudge-pop');
  check('내 화면에도 내 문구', pop.textContent.includes('나: 얼른 굴려'), pop.textContent);
  // 4) 받기: 보낸 사람 문구, 길면 잘림, 비거나 없으면(구버전) 빨리!
  const recv = (userId, name, extra) => { mpNudgeLastFrom.clear(); onNudge(Object.assign({ userId, displayName: name, toSeat: 1, ts: Date.now() }, extra)); return pop.textContent; };
  check('받은 재촉은 보낸 사람 문구', recv('u-x', '광휘', { text: '빨리 해!!' }).includes('광휘: 빨리 해!!'), pop.textContent);
  check('긴 문구는 20자로', recv('u-x', '광휘', { text: '가'.repeat(30) }).includes('광휘: ' + '가'.repeat(20)) && !pop.textContent.includes('가'.repeat(21)), pop.textContent);
  // 긴 이름 + 20자 문구도 창 밖으로 안 넘침(앞 단계가 사이드바를 열면 창이 410 으로 남아서 chatside 앞에 둠)
  check('(전제) 창 270', innerWidth <= 280, innerWidth);
  srvPlayers[2].display_name = 'W'.repeat(24);
  mpPlayers = srvPlayers.map((p) => mapPlayer(clone(p)));
  recv('u-x', 'W', { text: '가'.repeat(20) });
  const pb = pop.getBoundingClientRect();
  check('(전제) 긴 이름 + 20자 문구 팝업이 보임', pb.width > 0 && pop.textContent.includes('가'.repeat(20)) && pop.textContent.includes('W'.repeat(24)), `${Math.round(pb.width)} / ${pop.textContent}`);
  check('긴 이름 + 20자 문구 팝업이 창 안', pb.width > 0 && pb.left >= 0 && pb.right <= innerWidth + 0.5 && document.scrollingElement.scrollWidth <= document.scrollingElement.clientWidth, `${Math.round(pb.left)}~${Math.round(pb.right)} / ${innerWidth}`);
  srvPlayers[2].display_name = '광휘';
  mpPlayers = srvPlayers.map((p) => mapPlayer(clone(p)));
  check('빈 문구는 빨리!', recv('u-x', '광휘', { text: '   ' }).includes('광휘: 빨리!'), pop.textContent);
  check('문구 없는 구버전 재촉은 빨리!', recv('u-x', '광휘', {}).includes('광휘: 빨리!'), pop.textContent);

  // 정리
  rpc = saved.rpc; mpc.from = saved.from; mpChannel = saved.channel;
  if (saved.text === null) localStorage.removeItem('yd_nudge_text'); else localStorage.setItem('yd_nudge_text', saved.text);
  mpResetSocial();
  mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null;
  showScreen('mp-lobby');
  return list;
};

// ── 단계 leaderboard: 🏆 오버레이 보기 전환, 플레이어별 최고 / 전체 기록 (#111, 270×358) ──
// fetch 를 가로채 조회 대상(leaderboard_best / leaderboard)별로 가짜 행을 돌려줌(네트워크 없음).
window.__ydTest.leaderboard = async () => {
  const { $, collector, key, fits, sizeOf } = window.__ydT;
  const { list, check } = collector();
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));
  const ROWS = {
    leaderboard_best: [{ nickname: 'ME', score: 211, mode: 'solo' }, { nickname: 'OTHER', score: 150, mode: 'desktop' }],
    leaderboard: [{ nickname: 'ME', score: 211, mode: 'solo' }, { nickname: 'ME', score: 210, mode: 'solo' }, { nickname: 'ME', score: 209, mode: 'solo' }],
  };
  const urls = [];
  let hold = null; // 지정하면 그 대상 응답을 풀어 줄 때까지 붙잡음(늦게 온 응답 검사)
  const real = window.fetch;
  window.fetch = (url, opts) => {
    const u = String(url);
    const m = u.match(/\/rest\/v1\/(leaderboard_best|leaderboard)\?/);
    if (!m) return real(url, opts);
    urls.push(u);
    const res = () => new Response(JSON.stringify(ROWS[m[1]]), { status: 200 });
    if (hold && hold.table === m[1]) return new Promise((r) => { hold.release = () => r(res()); });
    return Promise.resolve(res());
  };
  const shown = () => [...document.querySelectorAll('#lb-list .lbrow')].map((r) => r.querySelector('.lbnm').textContent + ' ' + r.querySelector('.lbsc').textContent).join(', ');
  const chipOn = () => [...document.querySelectorAll('#lb-views .rule-chip')].filter((b) => b.classList.contains('on')).map((b) => b.dataset.view).join();
  const lastUrl = () => urls[urls.length - 1] || '';
  const overOpen = () => !$('#lb-over').classList.contains('hidden');

  try {
    enterSolo();
    setSoloPreset('default');
    $('#lb-open').click();
    await tick(20);
    check('열면 기본은 플레이어별 최고', chipOn() === 'best', chipOn());
    check('플레이어별 최고는 leaderboard_best, 지금 규칙으로 조회', lastUrl().includes('/rest/v1/leaderboard_best?') && lastUrl().includes('rule_preset_id=eq.default') && lastUrl().includes('limit=10'), lastUrl());
    check('플레이어별 최고 목록', shown() === 'ME 211, OTHER 150', shown());
    check('리더보드 열린 창 스크롤 없음', fits(), sizeOf());

    key('ArrowRight', 'ArrowRight');
    await tick(20);
    check('→ 로 전체 기록', chipOn() === 'all' && lastUrl().includes('/rest/v1/leaderboard?'), chipOn() + ' ' + lastUrl());
    check('전체 기록 목록', shown() === 'ME 211, ME 210, ME 209', shown());
    key('ArrowLeft', 'ArrowLeft');
    await tick(20);
    check('← 로 플레이어별 최고', chipOn() === 'best' && shown() === 'ME 211, OTHER 150', chipOn() + ' ' + shown());

    // 칩은 실제로 눌리는 자리에 있음(가려지지 않음)
    const allChip = $('#lb-views .rule-chip[data-view="all"]');
    const b = allChip && allChip.getBoundingClientRect();
    const cx = b ? b.left + b.width / 2 : 0, cy = b ? b.top + b.height / 2 : 0;
    check('전체 기록 칩이 보이고 가려지지 않음', !!b && b.width > 0 && document.elementFromPoint(cx, cy) === allChip, b && `${Math.round(cx)},${Math.round(cy)}`);
    if (allChip) allChip.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }));
    await tick(20);
    check('칩 클릭으로 전체 기록', chipOn() === 'all' && shown() === 'ME 211, ME 210, ME 209', chipOn() + ' ' + shown());

    // 늦게 온 이전 보기 응답이 지금 보기를 덮지 않음
    hold = { table: 'leaderboard' };
    key('ArrowLeft', 'ArrowLeft'); // best (바로 옴)
    await tick(20);
    key('ArrowRight', 'ArrowRight'); // all (붙잡힘)
    await tick(5);
    key('ArrowLeft', 'ArrowLeft'); // best (바로 옴)
    await tick(20);
    if (hold.release) hold.release();
    hold = null;
    await tick(20);
    check('늦게 온 전체 기록 응답은 무시', chipOn() === 'best' && shown() === 'ME 211, OTHER 150', chipOn() + ' ' + shown());

    // 10줄이 목록 스크롤 없이 다 보임(보기 칩이 들어가도)
    ROWS.leaderboard = Array.from({ length: 10 }, (_, i) => ({ nickname: 'P' + i, score: 250 - i, mode: 'solo' }));
    key('ArrowRight', 'ArrowRight');
    await tick(20);
    const L = $('#lb-list');
    check('10줄이 목록 스크롤 없이 다 보임', L.querySelectorAll('.lbrow').length === 10 && L.scrollHeight <= L.clientHeight, `${L.clientHeight}/${L.scrollHeight}`);
    key('ArrowLeft', 'ArrowLeft');
    await tick(20);

    key('Escape', 'Escape');
    check('Esc 로 닫힘', !overOpen());
    setSoloPreset('additional');
    $('#lb-open').click();
    await tick(20);
    check('다시 열면 보던 보기 유지, 규칙은 추가 룰', chipOn() === 'best' && lastUrl().includes('/rest/v1/leaderboard_best?') && lastUrl().includes('rule_preset_id=eq.additional'), chipOn() + ' ' + lastUrl());
    key('Enter', 'Enter');
    check('Enter 로 닫힘', !overOpen());
  } finally {
    window.fetch = real;
    if (overOpen()) $('#lb-close').click();
    setSoloPreset('default');
  }
  return list;
};

// ── 단계 mprule: 멀티 방 룰 늘 표시, 방 만들기 룰 기억, 추가 룰 진행 줄 (#114, 270×380) ──
window.__ydTest.mprule = async () => {
  const { $, collector, fits, sizeOf } = window.__ydT;
  const { list, check } = collector();
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const saved = { rpc, from: mpc.from, channel: mpChannel, ensureAnon, enterRoom, rule: localStorage.getItem('yd_mp_rule') };
  check('(전제) 창 270', innerWidth <= 280, innerWidth);

  // 방 상태(네트워크 없음)
  rpc = async () => null;
  mpChannel = { send: () => Promise.resolve('ok') };
  let srvRoom = null;
  const srvPlayers = [
    { id: 'p0', room_id: 'r114', user_id: 'u-me', seat: 0, display_name: '나', is_host: true, connected: true, scorecard: { scores: {} } },
    { id: 'p1', room_id: 'r114', user_id: 'u-op', seat: 1, display_name: '상대', is_host: false, connected: true, scorecard: { scores: {} } },
  ];
  mpc.from = (table) => {
    const q = {};
    q.select = () => q; q.eq = () => q;
    q.maybeSingle = q.order = () => Promise.resolve({ data: table === 'rooms' ? clone(srvRoom) : clone(srvPlayers), error: null });
    return q;
  };
  async function enter(opts, myScores) {
    srvRoom = Object.assign({
      id: 'r114', code: 'RUL114', status: 'playing', helper_allowed: false, rule_preset_id: 'additional', max_players: 4, host_id: 'u-me',
      current_seat: 0, round: 3, dice: [1, 2, 3, 4, 6], held: [false, false, false, false, false], rolls_used: 1,
      winner_seat: null, is_tie: false, kibitz_allowed: true, nudge_allowed: true, turn_started_at: null,
    }, opts || {});
    srvPlayers[0].scorecard = { scores: myScores || {}, masterCells: [] };
    mpUserId = 'u-me';
    showScreen('mp-lobby');
    mpRoom = { id: 'r114', status: 'lobby', code: '', dice: [], held: [], rollsUsed: 0 };
    await refetchRoom();
    await tick();
  }
  const text = (sel) => ($(sel) ? $(sel).textContent : null);
  const shown = (sel) => !!$(sel) && !$(sel).classList.contains('hidden') && $(sel).offsetParent !== null;
  const inWindow = (sel) => {
    const el = $(sel);
    const b = el && el.getBoundingClientRect();
    return !!b && b.width > 0 && b.left >= 0 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5;
  };
  const noOverflow = () => fits() && document.scrollingElement.scrollWidth <= document.scrollingElement.clientWidth;

  try {
    // 1) 게임 중 룰 칩: 추가 룰 방
    await enter();
    check('(전제) 멀티 게임 화면', currentScreenName() === 'mp-game', currentScreenName());
    check('게임 중 룰 칩: 추가 룰', text('#mp-rule') === '추가 룰', text('#mp-rule'));
    check('추가 룰 칩은 켜짐 모양(.on)', !!$('#mp-rule') && $('#mp-rule').classList.contains('on'));
    check('룰 칩이 창 안에 보임', inWindow('#mp-rule'));
    check('룰 칩 있는 게임 화면 넘침 없음', noOverflow(), sizeOf());

    // 2) 요트도 포커처럼 진행 줄(내 점수표 기준, 0점은 실제 조합 아님)
    await enter({}, { fourKind: 20, fullHouse: 0, smallStraight: 15 });
    check('추가 룰 진행 줄 보임', shown('#mp-rule-hint'), text('#mp-rule-hint'));
    check('진행 줄: 실제 조합 2/4', text('#mp-rule-hint') === '요트도 포커처럼 2/4', text('#mp-rule-hint'));
    await enter({}, { fourKind: 20, fullHouse: 22, smallStraight: 15, largeStraight: 30 });
    check('4종 완성: ✓ +50', text('#mp-rule-hint') === '요트도 포커처럼 4/4 ✓ +50', text('#mp-rule-hint'));
    check('진행 줄 있는 게임 화면 넘침 없음', noOverflow(), sizeOf());
    check('진행 줄이 창 안에 보임', inWindow('#mp-rule-hint'));

    // 3) 기본 룰 방: 칩은 기본 룰, 진행 줄 없음
    await enter({ rule_preset_id: 'default' }, { fourKind: 20 });
    check('기본 룰 방 칩: 기본 룰', text('#mp-rule') === '기본 룰', text('#mp-rule'));
    check('기본 룰 칩은 꺼짐 모양', !!$('#mp-rule') && !$('#mp-rule').classList.contains('on'));
    check('기본 룰 방은 진행 줄 없음', !shown('#mp-rule-hint'));

    // 4) 결과 화면 룰 칩(실제 경로: 게임 중 → 서버 종료 → 결과)
    await enter({}, { fourKind: 20 });
    Object.assign(srvRoom, { status: 'finished', round: 12, current_seat: null, winner_seat: 0, dice: [], held: [], rolls_used: 0 });
    await refetchRoom();
    await tick();
    check('(전제) 결과 화면', currentScreenName() === 'mp-over', currentScreenName());
    check('결과 화면 룰 칩: 추가 룰', text('#mp-over-rule') === '추가 룰', text('#mp-over-rule'));
    check('결과 화면 룰 칩이 창 안에 보임', inWindow('#mp-over-rule'));
    check('결과 화면 넘침 없음', noOverflow(), sizeOf());

    // 5) 방 만들기 룰 기억(웹과 같은 키 yd_mp_rule)
    check('loadMpCreatePreset 정의됨', typeof loadMpCreatePreset === 'function');
    check('방 만들기 칩이 지금 고른 룰을 보여 줌', text('#mp-rule-toggle') === RULE_KO[mpCreatePreset], text('#mp-rule-toggle') + ' / ' + mpCreatePreset);
    let created = null;
    ensureAnon = async () => 'u-me';
    rpc = async (name, p) => { created = p; return { room_id: 'r114', code: 'RUL114' }; };
    enterRoom = async () => {};
    $('#mp-name').value = '나';
    if (mpCreatePreset !== 'additional') $('#mp-rule-toggle').click();
    await mpCreate();
    check('추가 룰로 만들면 기억', !!created && created.p_rule_preset === 'additional' && localStorage.getItem('yd_mp_rule') === 'additional', JSON.stringify(created) + ' / ' + localStorage.getItem('yd_mp_rule'));
    check('기억한 룰을 다시 읽음', typeof loadMpCreatePreset === 'function' && loadMpCreatePreset() === 'additional');
    $('#mp-rule-toggle').click(); // 기본 룰로
    await mpCreate();
    check('기본 룰로 만들면 기본 룰 기억', localStorage.getItem('yd_mp_rule') === 'default', localStorage.getItem('yd_mp_rule'));
    localStorage.setItem('yd_mp_rule', 'weird');
    check('모르는 값은 기본 룰', typeof loadMpCreatePreset === 'function' && loadMpCreatePreset() === 'default');
  } finally {
    rpc = saved.rpc; mpc.from = saved.from; mpChannel = saved.channel; ensureAnon = saved.ensureAnon; enterRoom = saved.enterRoom;
    if (saved.rule === null) localStorage.removeItem('yd_mp_rule'); else localStorage.setItem('yd_mp_rule', saved.rule);
    try { localStorage.removeItem('yd_mp_code'); } catch (_) {}
    mpResetSocial();
    mpResultOpen = false; mpResult = null;
    mpRoom = null; mpPlayers = []; mySeat = null; mpUserId = null;
    showScreen('mp-lobby');
  }
  return list;
};

// ── 단계 update: 버전, 업데이트 표시 (#113, 270×358) ──
// 하네스 메인(test-helper.cjs)이 로드 직후 yd-update 로 9.9.9 를 보내고, 설치 요청(yd-install-update)을 __ydInstallReq 로 셈.
window.__ydTest.update = async () => {
  const { $, collector, fits, sizeOf } = window.__ydT;
  const { list, check } = collector();
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));
  const text = () => ($('#app-ver-text') ? $('#app-ver-text').textContent : null);
  const btn = () => $('#app-ver-btn');
  const btnShown = () => !!btn() && !btn().classList.contains('hidden') && btn().offsetParent !== null;
  const dots = () => [...document.querySelectorAll('.keys-hint')].map((b) => b.classList.contains('upd'));

  enterSolo();
  check('applyUpdateView 정의됨', typeof applyUpdateView === 'function');
  // 1) 메인이 보낸 상태(preload onUpdate 연결)
  openKeysHelp();
  await tick(20);
  check('메인이 보낸 버전이 도움말에 보임(onUpdate 연결)', (text() || '').includes('v9.9.9') && (text() || '').includes('최신 버전'), text());
  check('최신이면 버튼 없음', !btnShown());
  check('최신이면 ? 점 없음', dots().every((d) => !d), dots().join());
  check('버전 줄 있는 도움말 스크롤 없음', fits(), sizeOf());
  closeKeysHelp();
  if (typeof applyUpdateView !== 'function') return list;

  // 2) Windows: 받아 둔 새 버전 → 설치하고 다시 시작
  applyUpdateView({ current: '0.14.0', status: 'ready', newVersion: '0.15.0', action: 'install' });
  check('새 버전이 있으면 솔로 ? 에 점', $('#keys-hint-solo').classList.contains('upd'));
  check('멀티 ? 에도 점', $('#keys-hint-mp').classList.contains('upd'));
  openKeysHelp();
  await tick(20);
  check('준비된 새 버전 문구', (text() || '').includes('v0.14.0') && (text() || '').includes('새 버전 v0.15.0'), text());
  check('설치 버튼', btnShown() && btn().textContent === '설치하고 다시 시작', btn() && btn().textContent);
  const b = btn().getBoundingClientRect();
  const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
  check('설치 버튼이 창 안, 가려지지 않음', b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5 && document.elementFromPoint(cx, cy) === btn(), `${Math.round(b.right)},${Math.round(b.bottom)} / ${innerWidth}x${innerHeight}`);
  const before = window.__ydInstallReq || 0;
  btn().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: cx, clientY: cy }));
  await tick(150);
  check('설치 요청이 메인에 감(yd-install-update)', (window.__ydInstallReq || 0) === before + 1, window.__ydInstallReq);
  check('새 버전 줄 있는 도움말 스크롤 없음', fits(), sizeOf());
  closeKeysHelp();

  // 3) macOS: 새 릴리스 → 받기
  applyUpdateView({ current: '0.14.0', status: 'available', newVersion: '0.15.0', action: 'download' });
  openKeysHelp();
  await tick(20);
  check('맥 새 버전 문구, 받기 버튼', (text() || '').includes('새 버전 v0.15.0') && btnShown() && btn().textContent === '받기', text() + ' / ' + (btn() && btn().textContent));
  closeKeysHelp();

  // 4) 진행 상태와 개발 실행
  const cases = [['checking', '업데이트 확인 중'], ['downloading', '새 버전 받는 중'], ['unknown', '업데이트 확인 못 함'], ['dev', '개발 실행']];
  for (const [status, want] of cases) {
    applyUpdateView({ current: '0.14.0', status, newVersion: null, action: null });
    check(`상태 ${status}: '${want}', 버튼, 점 없음`, (text() || '').includes(want) && !btnShown() && dots().every((d) => !d), text());
  }
  applyUpdateView({ current: '0.14.0', status: 'latest', newVersion: null, action: null });
  return list;
};

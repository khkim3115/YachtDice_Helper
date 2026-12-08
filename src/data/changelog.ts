// 패치노트(체인지로그)의 단일 진실원본. 순수 데이터 모듈 — React/DOM 의존 없음.
// 새 버전을 낼 때 CHANGELOG 맨 위(index 0)에 항목을 추가하면 LATEST_VERSION 이 자동 갱신되고
// 헤더 NEW 배지·자동 노출이 동작한다. (package.json 버전과는 분리 — 여기가 사용자에게 보이는 버전.)

/** 변경 종류. 칩 색/아이콘/라벨의 키. 순서가 곧 상세 화면의 그룹 표시 순서. */
export const CHANGE_TYPES = ['feature', 'improvement', 'fix'] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];

/** 종류별 표시 메타(라벨·이모지). 색은 index.css 의 .pn-chip-{type} 가 담당. */
export const CHANGE_TYPE_META: Record<ChangeType, { ko: string; emoji: string }> = {
  feature: { ko: '새 기능', emoji: '✨' },
  improvement: { ko: '개선', emoji: '🔧' },
  fix: { ko: '버그 수정', emoji: '🐛' },
};

export interface ChangeItem {
  type: ChangeType;
  text: string;
}

export interface ChangelogEntry {
  /** 사용자에게 보이는 버전(단일 진실원본). 'seen' 추적 키로도 쓰임. */
  version: string;
  /** 배포일 ISO 'YYYY-MM-DD'. */
  date: string;
  /** 목록에 노출되는 한 줄 요약. */
  title: string;
  changes: ChangeItem[];
}

/** 최신이 [0]. 날짜 내림차순 유지(테스트로 강제). 콘텐츠는 git 이력 기반. */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.11.0',
    date: '2026-12-08',
    title: '고정 훈수, 재촉 문구 + 폰 화면 개선',
    changes: [
      {
        type: 'feature',
        text: '🎲 고정 훈수: 다른 사람이 주사위를 굴린 뒤(다시 굴릴 수 있을 때) 남길 주사위를 누르면 모두의 화면에 그 주사위가 점선과 이름으로 표시돼요. 표시만 되고 실제 고정에는 영향이 없어요. 다시 굴리거나 차례가 바뀌면 사라져요. (트레이 앱은 1~5 키로도 할 수 있어요.)',
      },
      {
        type: 'feature',
        text: '⏰ 재촉 문구: 대기실에서 내 재촉 문구를 정할 수 있어요(20자까지, 비우면 “빨리!”). 재촉하면 모두의 화면에 “내 이름: 내 문구”가 떠요.',
      },
      {
        type: 'improvement',
        text: '📱 폰과 설치한 앱 화면을 손봤어요. 화면이 작게 줄어들지 않고, 게임 중에는 주사위와 굴리기 버튼이 화면 아래에 붙어 있어요. 위쪽 버튼 일부는 “⋯” 메뉴로 모았고, 손가락으로 확대할 수 있어요.',
      },
      {
        type: 'feature',
        text: '화면 맨 위 “← 보드게임 모음”을 누르면 보드게임 모음 사이트로 돌아가요.',
      },
      {
        type: 'fix',
        text: '혼자 하기 규칙을 “추가 룰”로 둔 경우 헬퍼 허용 멀티 방에서 헬퍼가 나오지 않던 문제를 고쳤어요.',
      },
      {
        type: 'fix',
        text: '트레이 앱: 멀티 방에 자리를 둔 채 혼자 하기를 하면 화면이 멀티로 바뀌던 문제, 같은 게임 점수가 리더보드에 여러 번 등록되거나 개인 평균에 두 번 들어가던 문제를 고쳤어요.',
      },
      {
        type: 'fix',
        text: '트레이 앱: 상대 닉네임이 길면 위쪽 버튼이 화면 밖으로 밀리던 문제, 평균 집계 체크박스가 파랗게 보이던 문제를 고쳤어요.',
      },
      {
        type: 'improvement',
        text: '트레이 앱: 헬퍼 데이터를 못 불러왔을 때 H로 다시 켜면 다시 받아요. H를 길게 눌러도 한 번만 바뀌고, 방을 만들거나 나가면 “헬퍼 허용”이 다시 꺼져요. (트레이 앱 0.13.0, Windows는 앱이 새 버전을 자동으로 받아두니 트레이 메뉴에서 “설치”만 누르면 되고, macOS는 홈 화면 “앱으로 받기”에서 새 .dmg를 다시 받아 주세요.)',
      },
    ],
  },
  {
    version: '0.10.0',
    date: '2026-12-07',
    title: '멀티 훈수, 재촉 + 트레이 채팅 사이드바',
    changes: [
      {
        type: 'feature',
        text: '🤔 훈수: 다른 사람 차례에 점수판 칸을 누르면 모두의 화면에 그 칸이 “OO 훈수”로 표시돼요. 다시 누르면 취소되고, 차례가 바뀌면 사라져요. (트레이 앱은 Q~] 키로도 할 수 있어요.)',
      },
      {
        type: 'feature',
        text: '⏰ 재촉: 다른 사람 차례에 “재촉”을 누르면 모두의 화면에 “빨리!”가 뿅 떠요. 5초에 한 번 보낼 수 있어요. (트레이 앱은 굴리기 버튼이나 N 키로 보내요.)',
      },
      {
        type: 'improvement',
        text: '방을 만들 때 훈수, 재촉을 각각 켜고 끌 수 있어요(기본은 켜짐). 둘 다 리더보드 등록과 개인 평균에는 영향이 없어요.',
      },
      {
        type: 'improvement',
        text: '💬 트레이 앱 멀티 채팅이 화면을 가리지 않고 오른쪽 사이드바 탭으로 열려요. 플레이어 탭(백틱)과 채팅 탭을 오갈 수 있고, 입력 중이 아니면 게임 단축키도 그대로 써요. (트레이 앱 0.12.0, Windows는 앱이 새 버전을 자동으로 받아두니 트레이 메뉴에서 “설치”만 누르면 되고, macOS는 홈 화면 “앱으로 받기”에서 새 .dmg를 다시 받아 주세요.)',
      },
    ],
  },
  {
    version: '0.9.0',
    date: '2026-12-07',
    title: '멀티 대기실 복귀 + 트레이 단축키 도움말',
    changes: [
      {
        type: 'feature',
        text: '🔁 멀티 게임이 끝나면 같은 방, 같은 멤버로 대기실에 돌아갈 수 있어요. 결과 화면에서 “대기실로”를 누르면 채팅도 그대로 이어지고, 방장이 다시 시작하면 바로 한 판 더 할 수 있어요. 끝난 뒤 방을 나간 사람은 대기실에서 빠지고, 빈자리에는 방 코드로 새 사람이 들어올 수 있어요.',
      },
      {
        type: 'improvement',
        text: '누가 먼저 대기실로 가도 내 결과 화면은 직접 닫을 때까지 그대로 남아요. 이번 판 점수를 보거나 리더보드에 등록하는 데 영향이 없어요.',
      },
      {
        type: 'feature',
        text: '⌨️ 트레이 앱에서 ? 키(또는 아래쪽 ? 버튼)를 누르면 지금 화면에서 쓸 수 있는 단축키 목록이 떠요. (트레이 앱 0.11.0, Windows는 앱이 새 버전을 자동으로 받아두니 트레이 메뉴에서 “설치”만 누르면 되고, macOS는 홈 화면 “앱으로 받기”에서 새 .dmg를 다시 받아 주세요.)',
      },
    ],
  },
  {
    version: '0.8.3',
    date: '2026-12-07',
    title: '멀티 주사위 보관 오류 수정',
    changes: [
      {
        type: 'fix',
        text: '멀티에서 주사위를 빠르게 연달아 보관하면 앞서 고른 주사위가 풀리던 문제를 고쳤어요. 보관하자마자 바로 굴려도 방금 고른 주사위가 그대로 남아요.',
      },
      {
        type: 'fix',
        text: '트레이 앱 멀티에도 같은 수정이 들어갔어요. (트레이 앱 0.10.1, Windows는 앱이 새 버전을 자동으로 받아두니 트레이 메뉴에서 “설치”만 누르면 되고, macOS는 홈 화면 “앱으로 받기”에서 새 .dmg를 다시 받아 주세요.)',
      },
    ],
  },
  {
    version: '0.8.2',
    date: '2026-10-02',
    title: '트레이 앱에 최적 헬퍼 추가',
    changes: [
      {
        type: 'feature',
        text: '🧭 트레이 앱에서도 웹과 같은 최적-EV 헬퍼를 쓸 수 있어요 — 솔로에서 헤더 H 버튼이나 H 키로 켜면, 굴릴 때마다 남기고 다시 굴릴 주사위나 지금 기록할 칸을 예상 최종 점수와 함께 아래 한 줄로 알려줘요. 추천 주사위엔 밑줄, 추천 칸엔 테두리가 생기고(무채색 그대로), 켜짐 상태는 기억돼요.',
      },
      {
        type: 'feature',
        text: '트레이 멀티에서도 방을 만들 때 "헬퍼 허용"을 고를 수 있어요(기본 룰 방만). 허용 방에서는 내 차례에 헬퍼를 볼 수 있고(H 키로 켜기·끄기), 대기실에 허용 여부도 표시돼요.',
      },
      {
        type: 'improvement',
        text: '공정성은 웹과 같아요 — 헬퍼 조언이 한 번이라도 표시된 게임과 헬퍼 허용 방의 게임은 리더보드 등록과 개인 평균에서 빠져요.',
      },
      {
        type: 'fix',
        text: '트레이 앱에서 헬퍼 허용 방의 멀티 점수가 리더보드에 등록되던 문제를 고쳤어요. (트레이 앱 0.10.0 — Windows는 앱이 새 버전을 자동으로 받아두니 트레이 메뉴에서 “설치”만 누르면 되고, macOS는 홈 화면 “앱으로 받기”에서 새 .dmg를 다시 받아 주세요.)',
      },
    ],
  },
  {
    version: '0.8.1',
    date: '2026-07-27',
    title: '개인 평균 점수 통계 추가',
    changes: [
      {
        type: 'feature',
        text: '📊 솔로·멀티, 룰(기본/추가)별로 내 평균 점수를 저장해서 보여줘요. 게임마다 "평균에 포함" 토글로 이번 판을 뺄지 정할 수 있고, 토글은 시작 시점에 고정돼 변경은 다음 게임부터 적용돼요.',
      },
      {
        type: 'improvement',
        text: '게임을 3칸 이상 채우고 중도 포기하면 부분 점수도 평균에 반영돼요(그 미만은 미집계). 헬퍼를 쓴 게임이나 되돌리기를 한 게임은 집계에서 빠져요.',
      },
      {
        type: 'improvement',
        text: '평균 통계는 기기에만 저장돼요(웹·트레이 앱 각자 독립, 서버 동기화 없음).',
      },
    ],
  },
  {
    version: '0.8.0',
    date: '2026-06-28',
    title: 'macOS 트레이 앱 + 미니 창 색감 정리',
    changes: [
      {
        type: 'feature',
        text: '🍎 macOS용 트레이 앱(.dmg)이 나왔어요 — Windows판처럼 메뉴 막대에 상주하며 항상 위에 뜨는 작은 패널에서 투명도 조절·무채색 위장으로 플레이. (무료 배포라 첫 실행만 “설정 ▸ 개인정보 보호 및 보안 ▸ 무시하고 열기” 한 번 필요해요.)',
      },
      {
        type: 'improvement',
        text: '🔳 브라우저 “미니 창”의 색감을 트레이 앱과 같은 무채색 톤으로 맞췄어요 — 화면을 흘깃 봐도 더 안 띄게.',
      },
    ],
  },
  {
    version: '0.7.0',
    date: '2026-06-26',
    title: '미니 창 모드 — 작게 띄워 플레이',
    changes: [
      {
        type: 'feature',
        text: '🔳 상단 “미니 창” 버튼으로 항상 위에 뜨는 작은 저채도 패널을 띄워 플레이할 수 있어요. macOS 등에서도 가볍게 즐기세요. (Chrome·Edge 지원)',
      },
    ],
  },
  {
    version: '0.6.4',
    date: '2026-06-26',
    title: '카카오 오픈채팅 커뮤니티 링크',
    changes: [
      {
        type: 'feature',
        text: '💬 피드백 모달에서 “카카오 오픈채팅으로 소통” 링크로 커뮤니티에 바로 들어올 수 있어요. 버그·건의 외 가벼운 소통은 여기서!',
      },
    ],
  },
  {
    version: '0.6.3',
    date: '2026-06-26',
    title: '피드백 보내기 추가',
    changes: [
      {
        type: 'feature',
        text: '상단 💬 버튼으로 버그 제보·기능 건의를 보낼 수 있어요. 계정 없이 익명으로 보내져요.',
      },
    ],
  },
  {
    version: '0.6.2',
    date: '2026-06-25',
    title: '트레이 앱 — 창 드래그 이동 · 위치 기억',
    changes: [
      {
        type: 'feature',
        text: '트레이 앱 창을 상단 헤더를 잡고 드래그해 원하는 위치로 옮길 수 있어요. 옮긴 자리는 기억돼 다음에 열 때도 그대로예요.',
      },
      {
        type: 'feature',
        text: '트레이 메뉴에서 “위치 고정”을 켜면 창 밖을 클릭해도 사라지지 않아, 다른 작업을 하면서 띄워둘 수 있어요. (“위치 초기화”로 기본 자리로 되돌리기)',
      },
    ],
  },
  {
    version: '0.6.1',
    date: '2026-06-25',
    title: '추가 룰에서도 헬퍼 지원',
    changes: [
      {
        type: 'feature',
        text: '이제 “추가 룰”에서도 최적-EV 헬퍼가 동작해요. 요트의 달인(반복 요트 +100)·요트도 포커처럼(하단 4종 +50)까지 내다보고 최적의 수와 예상 최종 점수를 알려줘요. (설정 ⚙️에서 “헬퍼 사용” 켜기)',
      },
    ],
  },
  {
    version: '0.6.0',
    date: '2026-06-25',
    title: '추가 룰 — 요트의 달인 · 요트도 포커처럼',
    changes: [
      {
        type: 'feature',
        text: '새로운 “추가 룰”을 켤 수 있어요. 요트(50점)를 만든 뒤 또 요트가 나오면 빈 칸에 보너스 +100점(요트의 달인), 하단 4종(포카드·풀하우스·스몰·라지 스트레이트)을 모두 만들면 +50점(요트도 포커처럼)이 들어와요. (설정 ⚙️에서 기본 룰 ↔ 추가 룰 선택)',
      },
      {
        type: 'feature',
        text: '멀티플레이도 방을 만들 때 규칙(기본/추가)을 고를 수 있어요. 같은 방의 모두가 같은 규칙으로 겨뤄요.',
      },
      {
        type: 'feature',
        text: '리더보드가 기본 룰 / 추가 룰 탭으로 나뉘어 같은 규칙끼리 순위를 겨뤄요.',
      },
      {
        type: 'feature',
        text: '트레이 앱에서도 추가 룰을 즐길 수 있어요.',
      },
    ],
  },
  {
    version: '0.5.1',
    date: '2026-06-24',
    title: '트레이 앱 — 자동 업데이트 · 창 투명도 조절',
    changes: [
      {
        type: 'feature',
        text: '트레이 앱이 새 버전을 자동으로 받아둬요. 트레이 메뉴에서 “설치”만 누르면 최신으로 바뀌어요.',
      },
      { type: 'feature', text: '트레이 앱 팝업 창의 투명도를 조절할 수 있어요. (헤더의 🔅 버튼)' },
    ],
  },
  {
    version: '0.5.0',
    date: '2026-06-24',
    title: '멀티플레이 — 상대 점수표 상세 · 방 채팅',
    changes: [
      { type: 'feature', text: '멀티플레이에서 상대 플레이어를 눌러 점수표 상세를 확인할 수 있어요.' },
      {
        type: 'feature',
        text: '멀티플레이 방에서 실시간 채팅으로 대화할 수 있어요. (웹·트레이 앱이 같은 방이면 서로 채팅돼요)',
      },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-06-24',
    title: '패치노트 화면 추가',
    changes: [
      { type: 'feature', text: '앱 안에서 업데이트 내역을 확인할 수 있는 패치노트 화면을 추가했어요.' },
      {
        type: 'feature',
        text: '새 버전이 나오면 처음 한 번 자동으로 보여주고, 헤더 버튼에 NEW 배지가 표시돼요.',
      },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-06-21',
    title: "명칭 정리 · 트레이 앱 테마 전환",
    changes: [
      { type: 'improvement', text: "사이트 곳곳의 '야추' 표기를 '요트'로 통일했어요." },
      { type: 'feature', text: '트레이 앱에서도 라이트/다크 모드를 전환할 수 있어요.' },
      { type: 'fix', text: '트레이 창 크기가 간혹 잘못 잡히던 문제를 고쳤어요.' },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-06-18',
    title: '편의 기능 강화',
    changes: [
      { type: 'feature', text: '설정·테마·도움말 버튼을 모든 화면 공통 상단바로 정리했어요.' },
      { type: 'feature', text: '싱글플레이에 되돌리기 버튼을 추가했어요. (리더보드 등록은 무효)' },
      { type: 'fix', text: '한 게임 점수가 리더보드에 중복 등록되던 문제를 막았어요.' },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-06-17',
    title: '멀티플레이 · 리더보드 · 앱 설치',
    changes: [
      { type: 'feature', text: '친구와 같은 방에서 겨루는 온라인 멀티플레이(방 + 초대코드)를 추가했어요.' },
      { type: 'feature', text: '헬퍼 없이 달성한 Top 10 리더보드를 추가했어요.' },
      { type: 'feature', text: 'PWA 설치와 오프라인 플레이를 지원해요. (작업표시줄에서 바로 실행)' },
      { type: 'feature', text: '라이트/다크 테마 전환과 시스템 트레이 데스크톱 앱을 추가했어요.' },
    ],
  },
  {
    version: '0.0.1',
    date: '2026-06-14',
    title: '첫 공개 — 솔로 플레이 + EV 헬퍼',
    changes: [
      {
        type: 'feature',
        text: '요트다이스 솔로 점수 도전과 게임 전체를 내다본 최적 기댓값(EV) 헬퍼를 처음 공개했어요.',
      },
    ],
  },
];

/** 가장 최신 버전 문자열. NEW 배지·자동 노출의 기준값. */
export const LATEST_VERSION = CHANGELOG[0].version;

/**
 * seenVersion(마지막으로 확인한 버전) 기준 '아직 못 본' 최신 항목 개수.
 * 목록 상단부터 이 개수만큼 NEW 로 표시한다.
 * - 확인 버전을 목록에서 찾으면: 그 위(더 최신)에 있는 항목 수.
 * - 못 찾으면(최초 방문 '' 또는 알 수 없는 버전): 최신 1개만 — 전부 NEW 는 과하므로.
 */
export function unseenCount(seenVersion: string): number {
  const idx = CHANGELOG.findIndex((e) => e.version === seenVersion);
  return idx >= 0 ? idx : 1;
}

const MS_PER_DAY = 86_400_000;

function isoToUtcDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/**
 * 'YYYY-MM-DD' 를 한국어 상대 시간으로. UTC 기준 일수 차이로 계산해 TZ 에 무관하게 결정적.
 * (테스트 위해 now 주입 가능; 런타임에선 Date.now() 기본값.)
 */
export function relativeTime(iso: string, nowMs: number = Date.now()): string {
  const days = Math.floor(nowMs / MS_PER_DAY) - isoToUtcDay(iso);
  if (days <= 0) return '오늘';
  if (days === 1) return '어제';
  if (days < 7) return `${days}일 전`;
  if (days < 30) return `${Math.floor(days / 7)}주 전`;
  if (days < 365) return `${Math.floor(days / 30)}개월 전`;
  return `${Math.floor(days / 365)}년 전`;
}

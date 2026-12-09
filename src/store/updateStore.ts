// 웹 새 버전 상태(#113). 서비스 워커 연결은 src/ui/PwaStatus.tsx 가 하고, 설정 패널, 의견 보내기 창이 읽거나 씀.
import { create } from 'zustand';

interface UpdateState {
  /** 서비스 워커가 등록됨(배포본). 개발 모드, 미지원 브라우저는 false. */
  swActive: boolean;
  /** 새 버전이 받아져 적용을 기다림. */
  needRefresh: boolean;
  /** 지금 새 버전을 확인하는 중. */
  checking: boolean;
  /** 자동 적용 보류 수(의견 보내기 입력 중 등). */
  holds: number;
  /** 새 버전 적용(새로고침). auto 면 새로고침 뒤 '업데이트했어요' 안내. PwaStatus 가 연결. */
  apply: (auto: boolean) => void;
  /** 지금 새 버전 확인. PwaStatus 가 연결. */
  check: () => void;
  /** 자동 적용 보류. 돌려받은 함수로 풀어 줌(useEffect 정리 함수로 쓰기 좋게). */
  hold: () => () => void;
}

export const useUpdateStore = create<UpdateState>((set) => ({
  swActive: false,
  needRefresh: false,
  checking: false,
  holds: 0,
  apply: () => {},
  check: () => {},
  hold: () => {
    set((s) => ({ holds: s.holds + 1 }));
    let released = false;
    return () => {
      if (released) return;
      released = true;
      set((s) => ({ holds: Math.max(0, s.holds - 1) }));
    };
  },
}));

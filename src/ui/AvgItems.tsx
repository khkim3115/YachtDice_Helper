// 평균 문구 항목(평균, 판수, 최고 등)을 ' · ' 로 이음.
// 항목 안에서는 줄바꿈 안 함, 구분점은 앞 항목에 붙임(트레이 popup.html renderAvgLine 과 같은 규칙)
import { Fragment } from 'react';

export function AvgItems({ items }: { items: string[] }) {
  return (
    <>
      {items.map((text, i) => (
        <Fragment key={i}>
          {i > 0 && '\u00a0· '}
          <span className="avg-item">{text}</span>
        </Fragment>
      ))}
    </>
  );
}

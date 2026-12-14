// 평균 문구 항목(AvgItems) 검사: 항목 안 줄바꿈 없음, 구분점은 앞 항목에 붙음(트레이 renderAvgLine 과 같은 규칙).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AvgItems } from './AvgItems';

const css = readFileSync(fileURLToPath(new URL('../index.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('AvgItems', () => {
  it('항목마다 span, 사이는 줄바꿈 없는 공백 + 구분점', () => {
    const html = renderToStaticMarkup(createElement(AvgItems, { items: ['내 평균 215.37', '3252판', '최고 524'] }));
    expect(html).toBe(
      '<span class="avg-item">내 평균 215.37</span>\u00a0· <span class="avg-item">3252판</span>\u00a0· <span class="avg-item">최고 524</span>',
    );
  });

  it('항목 하나면 구분점 없음', () => {
    expect(renderToStaticMarkup(createElement(AvgItems, { items: ['기록 없음'] }))).toBe('<span class="avg-item">기록 없음</span>');
  });

  it('.avg-item 은 줄바꿈 안 함', () => {
    expect(css).toMatch(/\.avg-item\s*\{[^}]*white-space:\s*nowrap/);
  });
});

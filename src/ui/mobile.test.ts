// 모바일, 설치형 PWA 화면 정적 검사(#98): viewport, 상태바 색, 터치 기기 hover.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { THEME_COLORS } from '../lib/themeColor';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const html = read('../../index.html');
const css = read('../index.css').replace(/\/\*[\s\S]*?\*\//g, '');

/** CSS 블록마다 선택자(또는 @규칙)와 바깥 블록들의 머리말 목록. */
function blocks(src: string): { prelude: string; parents: string[] }[] {
  const out: { prelude: string; parents: string[] }[] = [];
  const stack: string[] = [];
  let buf = '';
  for (const ch of src) {
    if (ch === '{') {
      const prelude = buf.trim();
      out.push({ prelude, parents: [...stack] });
      stack.push(prelude);
      buf = '';
    } else if (ch === '}') {
      stack.pop();
      buf = '';
    } else if (ch === ';') {
      buf = '';
    } else {
      buf += ch;
    }
  }
  return out;
}

/** :root 또는 :root[data-theme='light'] 블록의 --bg-1 값. */
function bg1(selector: string): string | undefined {
  const re = new RegExp(selector.replace(/[[\]'.]/g, '\\$&') + '\\s*\\{([^}]*)\\}');
  return re.exec(css)?.[1].match(/--bg-1:\s*(#[0-9a-fA-F]+)/)?.[1].toLowerCase();
}

describe('viewport (#98)', () => {
  const vp = /<meta name="viewport" content="([^"]*)"/.exec(html)?.[1] ?? '';
  it('손가락 확대를 막지 않음(maximum-scale, user-scalable 없음)', () => {
    expect(vp).not.toMatch(/maximum-scale|user-scalable/);
  });
  it('노치, 홈 인디케이터 영역까지 쓰고 safe-area 로 피함(viewport-fit=cover)', () => {
    expect(vp).toMatch(/width=device-width/);
    expect(vp).toMatch(/viewport-fit=cover/);
  });
});

describe('상태바 색 theme-color (#98)', () => {
  it('테마 배경색(--bg-1)과 같음', () => {
    expect(THEME_COLORS.dark).toBe(bg1(':root'));
    expect(THEME_COLORS.light).toBe(bg1(":root[data-theme='light']"));
  });
  it('index.html 첫 페인트 스크립트도 같은 값을 씀', () => {
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
    expect(script).toContain(THEME_COLORS.dark);
    expect(script).toContain(THEME_COLORS.light);
    expect(script).toMatch(/theme-color/);
  });
});

describe('터치 기기 hover (#98)', () => {
  it('index.css 의 :hover 규칙은 모두 @media (hover: hover) 안에 있음(터치 뒤 눌린 모양이 남지 않게)', () => {
    const bad = blocks(css)
      .filter((b) => b.prelude.includes(':hover'))
      .filter((b) => !b.parents.some((p) => /^@media[^{]*\(hover:\s*hover\)/.test(p)))
      .map((b) => b.prelude);
    expect(bad).toEqual([]);
  });
});

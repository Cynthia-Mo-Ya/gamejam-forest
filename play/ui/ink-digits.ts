// The balance and inline prices share the same hand-drawn currency mark.
const glyphs:Record<string,string> = {
  '◎': 'M16.5 12C15 7.1 5.1 9.2 3.5 14.1C2.2 18.3 7.6 19.7 15.1 19.4M12 19.5C5.6 19 2 22.5 3.6 26.5C5.2 30.4 12.4 29.9 15.3 27M12.3 3Q12.5 18 11.3 35.4',
  0: 'M12 3Q2 -1 3 13L4 35Q19 41 18 28L17 5 10 3',
  1: 'M4 8L12 2 11 36M4 36L18 35',
  2: 'M2 7Q16 -4 17 8L16 15 3 35 18 34',
  3: 'M2 5L16 3 7 17Q20 16 17 30Q16 38 2 35',
  4: 'M4 3L3 21 19 19M15 2L16 36',
  5: 'M17 3L4 2 3 17Q18 11 18 25L17 35 3 36',
  6: 'M17 3Q2 0 3 18L4 36 18 35 17 17 4 19',
  7: 'M2 4L18 2 9 36M6 17L18 16',
  8: 'M11 19L3 17 4 3 17 2 16 17 4 19 3 35 18 36 17 20Z',
  9: 'M16 19L3 18 4 3 17 2 16 35 5 36',
  '%': 'M1 36L19 2M6 6C5 0 0 1 1 8S8 13 6 6M19 30C18 24 12 25 14 32S21 37 19 30',
};

export function drawDigits(count:SVGElement, label:string) {
  count.replaceChildren();
  count.setAttribute('viewBox', '-2 -2 ' + label.length * 24 + ' 42');
  for (const [i, digit] of [...label].entries()) {
    const path = document.createElementNS(count.namespaceURI, 'path');
    path.setAttribute('d', glyphs[digit]);
    path.setAttribute('transform', 'translate(' + 24 * i + ' 0) rotate(' + (i % 2 ? 2 : -2) + ' 10 19)');
    count.append(path);
  }
}

export function coinSign() {
  const ns = document.querySelector<SVGSVGElement>('.rg-coin-count')!.namespaceURI;
  const svg = document.createElementNS(ns, 'svg') as SVGSVGElement;
  svg.setAttribute('class', 'rg-coin-sign');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', '豆豆币');
  drawDigits(svg, '◎');
  return svg;
}

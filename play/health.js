// Hand-drawn percentage strokes from the supplied TimberValley HUD.
const glyphs = {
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

// Injury is a temporary display state. Never persist it in the face profile.
export function healthColor({ hp = 3, characterColor = 0xffde34 }) {
  return hp <= 1 ? 0x65449a : characterColor;
}

export function updateHealth(meter, state) {
  const hp = Math.min(3, Math.max(0, state.hp ?? 3));
  const color = healthColor(state);
  if (meter.dataset.hp === String(hp) && meter.dataset.skin === String(color)) return;
  meter.dataset.hp = hp;
  meter.dataset.skin = color;
  meter.style.color = '#' + color.toString(16).padStart(6, '0');
  const pct = Math.round((hp * 100) / 3);
  const dark = 0.299 * ((color >> 16) & 255) + 0.587 * ((color >> 8) & 255) + 0.114 * (color & 255) < 135;
  meter.classList.toggle('dark-skin', dark);
  meter.classList.toggle('hurt', hp <= 1);
  meter.setAttribute('aria-valuenow', pct);
  meter.setAttribute('aria-valuetext', pct + '%' + (hp <= 1 ? '，受伤' : ''));
  meter.querySelector('.hp-fill').setAttribute('transform', 'scale(' + hp / 3 + ' 1) translate(400 0)');
  const count = meter.querySelector('.hp-count'),
    label = pct + '%';
  count.replaceChildren();
  count.setAttribute('viewBox', '-2 -2 ' + label.length * 24 + ' 42');
  for (const [i, digit] of [...label].entries()) {
    const path = document.createElementNS(count.namespaceURI, 'path');
    path.setAttribute('d', glyphs[digit]);
    path.setAttribute('transform', 'translate(' + 24 * i + ' 0) rotate(' + (i % 2 ? 2 : -2) + ' 10 19)');
    count.append(path);
  }
}

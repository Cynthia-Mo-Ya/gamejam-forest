import {drawDigits} from './ink-digits.js';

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
  drawDigits(meter.querySelector('.hp-count'), pct + '%');
}

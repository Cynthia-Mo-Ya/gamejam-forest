import {maxHp,healthPoints,healthColor,isLowHealth} from '../../packages/gameplay/health.ts';
import {drawDigits} from './ink-digits.js';

export function updateHealth(meter, state) {
  const hp = healthPoints(state.hp);
  const color = healthColor(state);
  const before = Number(meter.dataset.hp);
  if (before === hp && Number(meter.dataset.skin) === color) return;
  meter.dataset.hp = hp;
  meter.dataset.skin = color;
  meter.style.color = '#' + color.toString(16).padStart(6, '0');
  const dark = 0.299 * ((color >> 16) & 255) + 0.587 * ((color >> 8) & 255) + 0.114 * (color & 255) < 135;
  meter.classList.toggle('dark-skin', dark);
  meter.classList.toggle('hurt', isLowHealth(hp));
  meter.classList.toggle('losing', hp < before);
  meter.setAttribute('aria-valuenow', hp);
  meter.setAttribute('aria-valuetext', hp + '%' + (isLowHealth(hp) ? '，受伤' : ''));
  meter.style.setProperty('--health', hp / maxHp);
  drawDigits(meter.querySelector('.hp-count'), hp + '%');
  if (hp < before && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    meter.animate?.([
      {transform:'translateX(0)'}, {transform:'translate(-5px, 2px) rotate(-1deg)'},
      {transform:'translateX(3px)'}, {transform:'translateX(-1px)'}, {transform:'translateX(0)'}
    ], {duration:230, easing:'ease-out'});
  }
}

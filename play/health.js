import {drawDigits} from './ink-digits.js';

export const maxHp = 100;
export const isLowHealth = hp => hp <= 33;
export const criticalHealth = hp => hp > 0 && hp < .30 * maxHp;
export const healthColor = state => state.characterColor ?? 0xffde34;
export const healthPoints = hp => Math.min(maxHp, Math.max(0, Math.round(hp ?? maxHp)));

// Keep fractional time local. The HUD and LAN snapshots only see whole points.
const regenDelay = 5, regenInterval = 1;
export function stepRecovery(player, dt, interrupted) {
  if (interrupted || player.bearRecoil || player.reaction || player.defeat ||
      player.hp <= 0 || player.hp >= maxHp) {
    player.regenWait = regenDelay;
    return;
  }
  const remaining = (player.regenWait ?? regenDelay) - dt;
  if (remaining > 1e-8) {
    player.regenWait = remaining;
    return;
  }
  // Preserve the fraction of this frame left after the tick.
  const points = 1 + Math.floor((1e-8 - remaining) / regenInterval);
  player.hp = Math.min(maxHp, player.hp + points);
  player.regenWait = player.hp === maxHp ? regenDelay : remaining + points * regenInterval;
}

// Only call after the attack has actually connected. The outside of a sweep
// or charge deals up to 25% less damage, independent of the frame rate.
const damage = {bow:26, swipe:32, charge:38, heavy:55};
// One clock for the initial shove and the longer step back to balance.
const recoils = {
  bow:    {distance:1.55, travel:.18, duration:.40},
  swipe:  {distance:1.85, travel:.21, duration:.43},
  charge: {distance:2.35, travel:.25, duration:.47},
  heavy:  {distance:2.85, travel:.29, duration:.52},
};
export function takeBearHit(player, bear) {
  const yaw = bear.yaw ?? 0;
  const side = Math.abs((player.y - bear.y) * Math.cos(yaw) - (player.x - bear.x) * Math.sin(yaw));
  const reach = bear.attack === 'bow' ? .82 : bear.attack === 'swipe' ? 2.42 : 1.23;
  const glance = Math.min(1, side / reach);
  const hit = Math.round((damage[bear.attack] ?? damage.bow) * (1 - .25 * glance));
  player.hp = Math.max(0, healthPoints(player.hp) - hit);
  const profile = recoils[bear.attack] ?? recoils.bow;
  const dx = player.x - bear.x, dy = player.y - bear.y;
  player.bearRecoil = player.hp ? {...profile, left:profile.duration,
    yaw:Math.hypot(dx,dy) > .001 ? Math.atan2(dy,dx) : yaw} : null;
}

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
    meter.animate([
      {transform:'translateX(0)'}, {transform:'translate(-5px, 2px) rotate(-1deg)'},
      {transform:'translateX(3px)'}, {transform:'translateX(-1px)'}, {transform:'translateX(0)'}
    ], {duration:230, easing:'ease-out'});
  }
}

import type {Point} from '../core/math.ts';

interface Health {
  hp:number;
  regenWait?:number|null;
  bearRecoil?:object|null;
  reaction?:unknown;
  defeat?:unknown;
}

export const maxHp = 100;
export const isLowHealth = (hp:number) => hp <= 33;
export const criticalHealth = (hp:number) => hp > 0 && hp < .30 * maxHp;
export const healthColor = (state:{characterColor?:number}) => state.characterColor ?? 0xffde34;
export const healthPoints = (hp:number) => Math.min(maxHp, Math.max(0, Math.round(hp ?? maxHp)));

// Keep fractional time local. The HUD and LAN snapshots only see whole points.
const regenDelay = 5, regenInterval = 1;
export function stepRecovery(player:Health, dt:number, interrupted=false) {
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
export function takeBearHit(player:Health & Point, bear:Point & {attack:string;yaw?:number}) {
  const yaw = bear.yaw ?? 0;
  const attack=bear.attack==='swipe'||bear.attack==='charge'||bear.attack==='heavy'?bear.attack:'bow';
  const side = Math.abs((player.y - bear.y) * Math.cos(yaw) - (player.x - bear.x) * Math.sin(yaw));
  const reach = bear.attack === 'bow' ? .82 : bear.attack === 'swipe' ? 2.42 : 1.23;
  const glance = Math.min(1, side / reach);
  const hit = Math.round(damage[attack] * (1 - .25 * glance));
  player.hp = Math.max(0, healthPoints(player.hp) - hit);
  const profile = recoils[attack];
  const dx = player.x - bear.x, dy = player.y - bear.y;
  player.bearRecoil = player.hp ? {...profile, left:profile.duration,
    yaw:Math.hypot(dx,dy) > .001 ? Math.atan2(dy,dx) : yaw} : null;
}

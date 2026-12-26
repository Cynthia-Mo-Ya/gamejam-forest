import type {WorldBear} from '../core/state.js';
import type {Simulation} from '../simulation/sim.ts';
import {takeBearHit} from '../gameplay/health.ts';
import {hasTimber} from '../gameplay/delivery.ts';

function lerp(a:number, b:number, t:number) {
  return a + (b - a) * t;
}

function lerpAngle(a:number, b:number, t:number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Consume the server's impacts once, independently of visual interpolation.
export function syncBears(sim:Simulation) {
  const s = sim.state;
  const bearTargets:WorldBear[] = [];
  const pendingHits = new Set<number>();
  let clientHitCooldown = 0;

  function receive(data:WorldBear, i:number, snapshot = false) {
    const bear = s.bears[i], prev = bearTargets[i];
    if (!bear || !data) return;
    data.cargoChase = !!data.cargoChase;
    // The bear may still be chasing a different player. Use the thrower's
    // identity and the server's stun timer, independent of local animation time.
    if (!snapshot && data.logHitBy === s.playerId &&
        (prev?.logHitBy !== s.playerId || data.stun > prev.stun)) sim.confirmLogHit(bear.name);
    // A single impact spans several world packets, even after an update is delayed
    // mid-attack. Consume it once even if the player dodges or drops a log.
    if (!(data.hit > 0) || data.targetId !== s.playerId) pendingHits.delete(i);
    else if (!prev?.hit || prev.targetId !== s.playerId) pendingHits.add(i);
    data.flight ??= null;
    data.followUp ??= null;
    data.heartDamage = Math.max(0, Math.min(5, data.heartDamage | 0));
    data.heartStage = Math.max(0, Math.min(3, data.heartStage | 0));
    data.heartTime = Math.max(0, Math.min(1.1, Number(data.heartTime) || 0));
    // 同一次命中只允许缩短余时，避免旧帧重播碎心。
    if (!snapshot && prev && prev.heartDamage === data.heartDamage && prev.heartStage === data.heartStage) {
      data.heartTime = Math.min(prev.heartTime, data.heartTime);
    }
    bearTargets[i] = data;
    if (snapshot) Object.assign(bear, data);
  }

  function leave() {
    // The latest packet may have arrived between simulation frames. Only
    // our own pursuers become local. The AI drops targets that have left.
    s.bears.forEach((b, i) => {
      Object.assign(b, bearTargets[i]);
      if (b.targetId === s.playerId) b.targetId = null;
      if (!b.flight) b.launchHeight = 0;
    });
    bearTargets.length = 0;
    clientHitCooldown = 0;
    pendingHits.clear();
  }

  function tick(dt:number) {
    clientHitCooldown = Math.max(0, clientHitCooldown - dt);
    s.invulnerable = Math.max(0, s.invulnerable - dt);
    const alpha = Math.min(1, dt * 12);
    const loaded = hasTimber(s);
    let anyChase = false;
    let nearestDanger = Infinity;
    let maxWindup = 0;

    for (let i = 0; i < s.bears.length; i++) {
      const b = s.bears[i];
      const target = bearTargets[i];
      const hit = pendingHits.delete(i);
      if (target) {
        const prevX = b.x, prevY = b.y;
        b.x = lerp(b.x, target.x, alpha);
        b.y = lerp(b.y, target.y, alpha);
        b.yaw = lerpAngle(b.yaw || 0, target.yaw, alpha);
        const moved = Math.hypot(b.x - prevX, b.y - prevY);
        b.visible = target.visible;
        b.chasing = target.chasing;
        b.targetId = target.targetId ?? null;
        b.cargoChase = target.cargoChase;
        b.walking = target.walking || moved > dt * 0.25;
        b.legs = target.legs;
        const stride = target.stride > 0 ? target.stride : 2.3;
        b.stride = stride;
        if (typeof target.gait === 'number') {
          if (typeof b.gait !== 'number' || Math.abs(target.gait - b.gait) > 2) {
            b.gait = target.gait;
          } else {
            // 结合本地平滑位移与服务器步态相位，避免 15Hz 间隔导致卡顿或平移
            const stepped = b.gait + (b.walking ? moved / stride : 0);
            b.gait = lerp(stepped, target.gait, Math.min(1, dt * 8));
          }
        }
        b.windup = target.windup;
        b.windupTotal = target.windupTotal || 0.75;
        b.rise = target.rise;
        b.rush = target.rush || 0;
        b.followThrough = target.followThrough || 0;
        b.ram = target.ram || 0;
        b.attack = target.attack;
        b.rage = target.rage;
        b.stun = target.stun;
        b.hit = target.hit;
        b.howl = target.howl;
        b.howlDuration = target.howlDuration || 0;
        b.denimHit = target.denimHit;
        b.denimTime = target.denimTime;
        target.denimTime = Math.max(0, target.denimTime - dt);
        b.denimDuration = target.denimDuration;
        b.denimYaw = target.denimYaw;
        if (target.followUp && (target.followUp.denimTime -= dt) <= 0) target.followUp = null;
        b.followUp = target.followUp ?? null;
        b.flight = target.flight || null;
        b.launchHeight = lerp(b.launchHeight || 0, target.launchHeight || 0, alpha);
        b.gasFlee = target.gasFlee;
        b.resist = target.resist;
        b.hitFlee = target.hitFlee;
        b.retreat = !!target.retreat;
        b.safeFlee = target.safeFlee || 0;
        b.heartDamage = target.heartDamage;
        b.heartStage = target.heartStage;
        target.heartTime = Math.max(0, target.heartTime - dt);
        b.heartTime = target.heartTime;
        b.sprint = target.sprint;
        b.tool = target.tool || '';
        b.toolAction = target.toolAction || '';
        b.toolProgress = target.toolProgress || 0;
      }
      // Render every pursuit, but only warn and hurt its actual target.
      // A dropped log can precede the next server update.
      if (b.visible && b.chasing && b.targetId === s.playerId && (!b.cargoChase || loaded)) {
        const dist = Math.hypot(b.x - s.x, b.y - s.y);
        if (dist < 28) anyChase = true;
        if (dist < nearestDanger) nearestDanger = dist;
        if (dist < 8) maxWindup = Math.max(maxWindup, b.windup || 0, b.rise || 0);
        // 成员本地受击判定：熊近身攻击且玩家未闪避/无敌
        if (!s.devInvincible && hit && Math.hypot(target.x - s.x, target.y - s.y) < 3.1 &&
            !s.defeat && !s.invulnerable && !s.passenger && !s.dodge && clientHitCooldown <= 0 && !s.driving && !s.rideHome) {
          clientHitCooldown = 1.6;
          takeBearHit(s, target);
          if (s.hp <= 0) {
            sim.caught(b);
          } else {
            sim.say('被护林熊撞到了！还剩 ' + s.hp + '% 生命值', 2);
          }
        }
      }
    }
    s.chase = anyChase;
    s.danger = nearestDanger;
    s.windup = maxWindup;
  }

  return {receive, tick, leave};
}

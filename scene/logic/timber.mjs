const number = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** 整数金币结算，避免小数切券反复兑换。 */
export function sellLog(basePrice, integrity) {
  const price = Math.max(0, number(basePrice));
  const condition = clamp(number(integrity), 0, 100);
  return Math.floor(price * condition / 100);
}

/** 载货越多，起步和极速越慢，同一车速下所需刹车距离越长。 */
export function vehicleHandling(load, currentSpeed = 0, options = {}) {
  const settings = {
    maxLoad: 6, emptyLaunch: 10, emptyTopSpeed: 12, minLaunchRatio: .48,
    minTopSpeedRatio: .66, emptyBrakeDistance: 3, maxBrakeMultiplier: 1.9, ...options,
  };
  const ratio = clamp(number(load) / Math.max(.01, settings.maxLoad), 0, 1);
  const launch = settings.emptyLaunch * (1 - ratio * (1 - settings.minLaunchRatio));
  const topSpeed = settings.emptyTopSpeed * (1 - ratio * (1 - settings.minTopSpeedRatio));
  const brakeMultiplier = 1 + ratio * (settings.maxBrakeMultiplier - 1);
  const speedRatio = Math.max(0, number(currentSpeed)) / Math.max(.01, settings.emptyTopSpeed);
  return { loadRatio: ratio, launch, topSpeed, brakeDistance: settings.emptyBrakeDistance * brakeMultiplier * speedRatio ** 2 };
}

/**
 * 每个真实碰撞 event.id 只结算一次。熊的强撞击未绑带会掉最末一根，
 * 返回的 dropped 可直接作为地面拾取物生成数据。
 */
export function resolveTimberImpact(cargo, impact, options = {}) {
  const settings = { strongImpact: 7, integrityLoss: 10, seatbeltDamageRatio: .35, ...options };
  const seen = new Set(options.seenImpactIds ?? []);
  const id = impact?.id;
  if (!id || seen.has(id)) return { processed: false, cargo: [...cargo], dropped: [], seenImpactIds: [...seen] };
  seen.add(id);
  const strength = Math.max(0, number(impact.strength));
  const belt = Boolean(impact.seatbelt);
  const damage = Math.round(Math.max(0, strength - settings.strongImpact / 2) * settings.integrityLoss / settings.strongImpact * (belt ? settings.seatbeltDamageRatio : 1));
  const next = cargo.map(log => ({ ...log, integrity: clamp(number(log.integrity, 100) - damage, 0, 100) }));
  const drops = impact.source === "bear" && strength >= settings.strongImpact && !belt && next.length ? [next.pop()] : [];
  return { processed: true, cargo: next, dropped: drops.map(log => ({ ...log, position: impact.position ?? null })), seenImpactIds: [...seen] };
}

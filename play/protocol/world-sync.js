// Limit work per owner message. Large stacks are split, never truncated.
export const maxLogBatch=64;

// Compare against the last transmitted pose, so even very slow motion accumulates.
/**
 * @param {import('../types.js').WorldLogInput} log
 * @param {import('../types.js').WorldLog | null | undefined} prev
 * @returns {boolean}
 */
export function sameLog(log, prev) {
  if (!prev || log.kind !== prev.kind || log.basePrice !== prev.basePrice ||
      log.radius !== prev.radius || (log.multiplier ?? 1) !== prev.multiplier ||
      !!log.falling !== prev.falling || !!log.inFlight !== prev.inFlight ||
      (log.carrierId || null) !== prev.carrierId ||
      Math.abs(log.x-prev.x) >= .0005 || Math.abs(log.y-prev.y) >= .0005 ||
      Math.abs(log.height-prev.height) >= .0005 || !log.rotation) return false;
  for (let i=0; i<4; i++) {
    if (Math.abs(log.rotation[i]-prev.rotation[i]) >= .00005) return false;
  }
  return true;
}

/**
 * @param {import('../types.js').WorldLogInput} log
 * @returns {import('../types.js').WorldLog}
 */
export function packLog(log) {
  return {
    netId: log.netId,
    kind: log.kind,
    basePrice: log.basePrice,
    multiplier: log.multiplier ?? 1,
    radius: log.radius,
    x: +((log.x ?? 0).toFixed(3)),
    y: +((log.y ?? 0).toFixed(3)),
    height: +((log.height ?? 0).toFixed(3)),
    rotation: log.rotation ? log.rotation.map(v => +v.toFixed(4)) : [0, 0, 0, 1],
    falling: !!log.falling,
    inFlight: !!log.inFlight,
    carrierId: log.carrierId || null,
  };
}

/**
 * @param {import('../types.js').WorldBearInput} b
 * @param {string | null} [driverId]
 * @returns {import('../types.js').WorldBear}
 */
export function packBear(b, driverId) {
  return {
    x: +((b.x ?? 0).toFixed(3)),
    y: +((b.y ?? 0).toFixed(3)),
    yaw: +((b.yaw ?? 0).toFixed(3)),
    visible: !!b.visible,
    chasing: !!b.chasing,
    targetId: b.chasing ? b.targetId ?? driverId : null,
    cargoChase: !!b.cargoChase,
    walking: !!b.walking,
    legs: +((b.legs ?? 0).toFixed(3)),
    gait: +((b.gait ?? 0).toFixed(4)),
    stride: +((b.stride ?? 0).toFixed(3)),
    windup: +((b.windup ?? 0).toFixed(3)),
    windupTotal: +((b.windupTotal ?? 0.75).toFixed(3)),
    rise: +((b.rise ?? 0).toFixed(3)),
    rush: +((b.rush ?? 0).toFixed(3)),
    followThrough: +((b.followThrough ?? 0).toFixed(3)),
    ram: +((b.ram ?? 0).toFixed(3)),
    attack: b.attack || '',
    rage: !!b.rage,
    stun: +((b.stun ?? 0).toFixed(3)),
    hit: +((b.hit ?? 0).toFixed(3)),
    howl: +((b.howl ?? 0).toFixed(3)),
    howlDuration: +((b.howlDuration ?? 0).toFixed(3)),
    denimHit: b.denimHit || '',
    logHitBy: b.denimHit === 'log' && (b.denimTime ?? 0) > 0 ? b.logHitBy : undefined,
    denimTime: +((b.denimTime ?? 0).toFixed(3)),
    denimDuration: +((b.denimDuration ?? 0).toFixed(3)),
    denimYaw: +((b.denimYaw ?? 0).toFixed(3)),
    followUp: b.followUp ?? undefined,
    launchHeight: +((b.launchHeight ?? 0).toFixed(3)),
    flight: b.flight || null,
    gasFlee: +((b.gasFlee ?? 0).toFixed(3)),
    resist: +((b.resist ?? 0).toFixed(3)),
    hitFlee: +((b.hitFlee ?? 0).toFixed(3)),
    retreat: !!b.retreat,
    safeFlee: +((b.safeFlee ?? 0).toFixed(3)),
    heartDamage: b.heartDamage ?? 0,
    heartStage: b.heartStage ?? 0,
    heartTime: +((b.heartTime ?? 0).toFixed(3)),
    sprint: +((b.sprint ?? 0).toFixed(3)),
    tool: b.tool || '',
    toolAction: b.toolAction || '',
    toolProgress: +((b.toolProgress ?? 0).toFixed(3)),
  };
}

/**
 * @param {import('../types.js').PoseState & {x:number,y:number,air:number}} p
 * @param {{x:number,y:number,height:number}} log
 * @param {(x:number,y:number)=>number} ground
 * @returns {boolean}
 */
export function withinThrowReach(p, log, ground) {
  // The pickup can catch a tip 2.35 m away. During the initial lift the
  // centre may still trail a retreating player when the hold threshold fires.
  return Math.hypot(log.x - p.x, log.y - p.y) <= 5 &&
    Math.abs(log.height - ground(p.x, p.y) - p.air - 1.25) <= 2.5;
}

/**
 * @param {import('../types.js').PoseState & {x:number,y:number,air:number}} p
 * @param {import('../types.js').ThrowMessage} msg
 * @param {(x:number,y:number)=>number} ground
 * @returns {boolean}
 */
export function validThrow(p, msg, ground) {
  const {yaw, pitch, charge} = msg.throwSpec;
  return !p.driving && !p.passenger && !p.defeat && !p.reaction && !p.rescue && !p.rideHome && !p.mapOpen &&
    p.hp !== 0 && [p.x,p.y,p.air,yaw,pitch,charge].every(Number.isFinite) &&
    charge >= 0 && charge <= 1 && pitch >= -1.52 && pitch <= .75 && withinThrowReach(p, msg, ground);
}

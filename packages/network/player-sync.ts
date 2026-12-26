import type {Point} from '../core/math.ts';
import type {TruckInfo} from '../core/state.js';
import type {XYZ} from '../physics/vectors.ts';
import type {GameState, Peer, PeerPose} from '../simulation/state.ts';
import {hasTimber} from '../gameplay/delivery.ts';
import {playerSpacing} from '../physics/collision.ts';
import {rescueDuration} from '../gameplay/rescue.ts';
import {showCompanion} from '../gameplay/pet-catalog.ts';

export function packSelfState(s:GameState, speed:number, suspended:boolean):PeerPose {
  // Never serialize the live stroke: its target can reference a tree, bear
  // or peer (including that peer's entire playback buffer).
  const stroke = s.stroke;
  // The pet can be working well behind its owner. Send its actual transform,
  // never the follow path, contact counters or a second source of damage.
  const pet = showCompanion(s) && s.petPose;
  const job = pet && s.petWork;

  return {
    x: +(s.x.toFixed(3)),
    y: +(s.y.toFixed(3)),
    yaw: +(s.yaw.toFixed(3)),
    pitch: +((s.pitch || 0).toFixed(3)),
    air: +((s.air || 0).toFixed(3)),
    vertical: +s.vertical.toFixed(3),
    speed, hp: s.hp, paused: suspended || !!s.mapPaused,
    defeat: s.defeat && !s.hp ? { id: s.defeat.id, elapsed: s.defeat.elapsed, returning:s.defeat.returning }
      : s.defeat?.wake!=null ? { wake:s.defeat.wake } : null,
    rescue: s.rescue,
    jumpVelocity: s.jumpVelocity, onBed: !!s.onBed, onRock: !!s.onRock,
    trick: s.trick ? { id: s.trick.id } : null,
    flip: s.flip, carve: s.carve, impacts: s.impacts,
    swingId: s.swingId, previousPunch: s.previousPunch, swingPoint: s.swingPoint,
    toolTime: s.toolTime, toolIdle: s.toolIdle, approach: !!s.approach,
    heldTree: s.heldTree, stopCut: s.stopCut,
    stroke: stroke ? {
      tool: stroke.tool, duration: stroke.duration, contact: stroke.contact,
      saw: !!stroke.saw, landed: stroke.landed, cutTime: stroke.cutTime,
      ending: !!stroke.ending, frozen: stroke.frozen,
    } : null,
    reaction: s.reaction,
    bearRecoil: s.bearRecoil,
    playerGuard: s.playerGuard > 0,
    // The carriage follows a spline that is private to the renderer. Send
    // its clock rather than a world position so a late guest enters on the
    // same section of rope as the rider.
    rideHome: s.rideHome ? {
      elapsed:+((s.rideHome.elapsed ?? 0).toFixed(3)),
      progress:+((s.rideHome.progress ?? 0).toFixed(5)),
    } : null,
    mapOpen: !!s.mapOpen,
    riderYaw: +((s.riderYaw ?? s.yaw).toFixed(3)),
    skating: !!s.skating,
    skateSpeed: +s.skateSpeed.toFixed(3),
    skateYaw: +s.skateYaw.toFixed(3),
    driving: !!s.driving,
    loaded: !!s.driving && hasTimber(s),
    running: !!s.running,
    axe: s.axe, pet: s.pet, deliveryChase: s.deliveryChase, deliveryPace: s.deliveryPace,
    petPose: pet ? {
      x: +pet.x.toFixed(3), y: +pet.y.toFixed(3),
      yaw: +pet.yaw.toFixed(3), speed: +pet.speed.toFixed(2),
    } : null,
    petWork: job ? {id: job.id, index: job.index, elapsed: +job.elapsed.toFixed(3)} : null,
    jeans: s.jeans,
    swing: +((s.swing || 0).toFixed(3)),
    swingTool: s.swingTool ?? -1,
    swingDuration: s.swingDuration,
    punchSide: s.punchSide,
    snapTime: +((s.snapTime || 0).toFixed(3)),
    repelSkill: s.repelSkill || 0,
    repelTime: +((s.repelTime || 0).toFixed(3)),
    repelYaw: +((s.repelYaw || 0).toFixed(3)),
    shakeTime: +((s.shakeTime || 0).toFixed(3)),
    clampReach: +((s.clampReach ?? 2.25).toFixed(3)),
    springReach: +((s.springReach ?? 1.45).toFixed(3)),
    gasLeft: +((s.gasLeft || 0).toFixed(3)),
    dodge: +((s.dodge || 0).toFixed(3)),
    dodgeYaw: +((s.dodgeYaw || 0).toFixed(3)),
    carryingKind: s.carrying ? s.carrying.kind : null,
    throwTime: s.throwTime,
    carryingRadius: s.carrying ? +(s.carrying.radius.toFixed(3)) : 0.21,
    face: s.characterFace || null,
    // Truck-local millimetres. A settled strap stays unchanged when the
    // vehicle moves, so let the delta channel omit it independently.
    strap: s.truck?.strap?.flatMap(p => [Math.round(p.x*1000), Math.round(p.y*1000), Math.round(p.z*1000)]) ?? null,
    truck: s.truck ? {
      ride: s.truck.ride,
      x: +(s.truck.x.toFixed(3)),
      y: +(s.truck.y.toFixed(3)),
      yaw: +(s.truck.yaw.toFixed(3)),
      speed: +((s.truck.speed || 0).toFixed(2)),
      tailgate: +((s.truck.tailgate || 0).toFixed(3)),
      bend: +((s.truck.bend || 0).toFixed(3)),
      lean: +((s.truck.lean || 0).toFixed(3)),
    } : null,
    skateboard: s.skateboard ? {
      starter: s.starterBoard || undefined,
      x: +(s.skateboard.x.toFixed(3)),
      y: +(s.skateboard.y.toFixed(3)),
      yaw: +(s.skateboard.yaw.toFixed(3)),
    } : null,
  };
}

// All timestamps in this module are monotonic milliseconds on the LAN server.
// Keep a little more than one 20 Hz interval for packet jitter.
export const playbackDelay = 75;

export function createRoomClock(serverTime:number, localTime:number) {
  let offset = Number.isFinite(serverTime) ? serverTime - localTime : 0;
  const samples: {rtt:number;offset:number}[] = [];
  return {
    now: (local:number) => local + offset,
    observe(sent:number, received:number, server:number) {
      const rtt = received - sent;
      if (!Number.isFinite(rtt) || !Number.isFinite(server) || rtt < 0 || rtt > 1000) return;
      samples.push({ rtt, offset: server - (sent + received) / 2 });
      if (samples.length > 8) samples.shift();
      // Prefer the exchange least affected by queuing, age out old estimates.
      offset = samples.reduce((best, s) => s.rtt < best.rtt ? s : best).offset;
    },
  };
}

// A transition is a timestamped full pose, so a late joiner also gets the
// current phase. Consecutive punches can start without an idle frame.
export function actionKey(s:GameState) {
  return [s.swingId, !!s.swing, !!s.stroke?.landed, !!s.stroke?.ending,
    !!s.dodge, s.repelSkill, !!s.repelTime, !!s.gasLeft, !!s.shakeTime, s.reaction?.kind, !!s.bearRecoil,
    s.trick?.id, !!s.air, !!s.defeat, s.hp, s.skating, s.driving, !!s.rideHome,
    s.passenger, s.rescue?.targetId, s.rescue?.defeatId, s.carrying?.kind, s.running, s.axe,
    s.pet, showCompanion(s) && !!s.petPose, s.petWork?.index, !!s.truck?.strap].join('|');
}

type Frame={at:number;state:PeerPose};
type SampledPose=PeerPose & {truck?:(TruckInfo & {strap?:readonly XYZ[]})|null};
export type Playback=Peer & {
  frames:Frame[]; playAt:number; latestAt?:number;
  playback?:{samples:Float32Array;next:number;delay:number}|null;
};

// A sample is useful for interpolation until its successor arrives.
// Measure that whole interval in room time, including transport delay.
// Ignore the single worst outlier in the last 16 samples. One slow paint
// or an isolated retransmission should not add latency for everyone.
function playbackWindow(peer:Playback, previous:number, at:number, received:number) {
  const interval = at - previous;
  if (!(interval > 0) || interval > 300) return;
  // At 5 Hz the next packet is already 200 ms away before transit.
  // Only sparse streams need the extra room. A slow 20 Hz link keeps
  // the normal 175 ms ceiling, and a single late packet is ignored below.
  const needed = Math.min(interval > 175 ? 250 : 175, received - previous + 4);
  if (!peer.playback && needed <= playbackDelay) return;
  const history = peer.playback ??= { samples:new Float32Array(16), next:0, delay:playbackDelay };
  history.samples[history.next++ % history.samples.length] = needed;
  let peak = playbackDelay, second = playbackDelay;
  for (const delay of history.samples) {
    if (delay >= peak) {
      second = peak;
      peak = delay;
    } else if (delay > second) second = delay;
  }
  // Catch up by at most 3% after congestion clears. Contact overrides
  // remain immediate, and renderPeer already limits how fast we slow down.
  history.delay = Math.max(second, history.delay - interval * .03);
}

export function queuePose(peer:Playback, at:number, state:PeerPose, received?:number) {
  const frames = peer.frames;
  const last = frames.at(-1);
  // Seat and board changes drop the animation frames, not the last
  // accepted timestamp. Several changes can share a server tick.
  if (!Number.isFinite(at) || at < (peer.latestAt ?? last?.at ?? -Infinity)) return false;
  peer.latestAt = at;
  // A respawn or a long absence must never interpolate across the map.
  if (last && (at - last.at > 350 || Math.hypot(state.x-last.state.x, state.y-last.state.y) > 4 ||
      !!last.state.defeat !== !!state.defeat || last.state.defeat?.id !== state.defeat?.id ||
      last.state.passenger !== state.passenger || !!last.state.rideHome !== !!state.rideHome)) frames.length = 0;
  if (!frames.length) peer.playback = null;
  if (frames.length && last && received !== undefined && Number.isFinite(received)) playbackWindow(peer, last.at, at, received);
  if (frames.at(-1)?.at === at) frames.pop();
  frames.push({ at, state });
  if (frames.length > 16) frames.shift();
  return true;
}

const mix = (a:number, b:number, t:number) => a + (b - a) * t;
const angle = (a:number, b:number, t:number) => a + Math.atan2(Math.sin(b-a), Math.cos(b-a)) * t;
const validStrap = (points:unknown):points is number[] => Array.isArray(points) && points.length === 27 && points.every(Number.isFinite);

// Delta poses share immutable wire coordinates even while the truck moves.
// Cache only their decoded shape. Local physics edits its own points in place.
const settledStraps = new WeakMap<number[],readonly XYZ[]>();
function sampleStrap(a:number[], b:unknown, t:number) {
  const cached = settledStraps.get(a);
  if (!cached && !validStrap(a)) return;
  const blend = a !== b && validStrap(b);
  if (cached && !blend) return cached;
  const coord = (i:number) => (blend ? mix(a[i], b[i], t) : a[i]) / 1000;
  const points = Array.from({length:9}, (_, i) => ({x:coord(i*3), y:coord(i*3+1), z:coord(i*3+2)}));
  if (!blend) {
    for (const point of points) Object.freeze(point);
    settledStraps.set(a, Object.freeze(points));
  }
  return points;
}

const linear = ['x','y','air','vertical','pitch','skateSpeed','carve','clampReach','springReach','toolIdle','speed'] as const;
const angles = ['yaw','riderYaw','skateYaw'] as const;
const timers = ['swing','previousPunch','snapTime','toolTime','dodge','repelTime','gasLeft','throwTime','shakeTime'] as const;

// Sample one coherent pose. Never mutate a stored packet: gameplay reads the
// newest target independently and the renderer adds transient rig properties.
export function samplePose(frames:Frame[], time:number) {
  while (frames.length > 1 && frames[1].at <= time) frames.shift();
  const [from, to] = frames;
  const a = from.state, b = to?.state;
  const age = Math.max(0, time - from.at);
  const dt = age / 1000;
  const t = to ? age / (to.at - from.at) : 0;
  const pose:SampledPose = { ...a };
  const sameTruck = a.truck && b?.truck && a.truck.ride === b.truck.ride;
  if (b) {
    for (const key of linear) {
      const start=a[key], end=b[key];
      if (start!=null && end!=null && Number.isFinite(start) && Number.isFinite(end)) pose[key] = mix(start, end, t);
    }
    for (const key of angles) {
      const start=a[key], end=b[key];
      if (start!=null && end!=null && Number.isFinite(start) && Number.isFinite(end)) pose[key] = angle(start, end, t);
    }
    if (a.trick && a.trick.id === b.trick?.id && a.flip!=null && b.flip!=null) pose.flip = mix(a.flip, b.flip, t);
    if (a.rideHome && b.rideHome && a.rideHome !== b.rideHome && Number.isFinite(a.rideHome?.progress) && Number.isFinite(b.rideHome?.progress)) {
      pose.rideHome = {...a.rideHome,
        elapsed:mix(a.rideHome.elapsed,b.rideHome.elapsed,t),
        progress:mix(a.rideHome.progress,b.rideHome.progress,t)};
    }
    if (sameTruck && a.truck && b.truck) {
      const truck = pose.truck = { ...a.truck };
      for (const key of ['x','y','speed','bend','lean','tailgate'] as const) {
        truck[key] = mix(a.truck[key] ?? 0, b.truck[key] ?? 0, t);
      }
      truck.yaw = angle(a.truck.yaw, b.truck.yaw, t);
    }
  } else if (age > 100) {
    pose.speed = 0;
  }
  const strap = a.truck && a.strap && sampleStrap(a.strap, sameTruck && b.strap, t);
  if (strap && pose.truck && a.truck) {
    if (pose.truck === a.truck) pose.truck = {...a.truck};
    pose.truck.strap = strap;
  }
  if (a.petPose) {
    const p = a.petPose, next = a.pet === b?.pet && b?.petPose;
    // A stuck pet may respawn beside a stationary owner. Do not sweep
    // through obstacles or blend two different animals across a swap.
    if (next && Math.hypot(next.x-p.x, next.y-p.y) <= 4) {
      if (p !== next) pose.petPose = {x:mix(p.x,next.x,t), y:mix(p.y,next.y,t),
        yaw:angle(p.yaw,next.yaw,t), speed:mix(p.speed,next.speed,t)};
      const job = a.petWork, end = b.petWork;
      if (job && end && job.id === end.id && job.index === end.index && end.elapsed > job.elapsed) {
        pose.petWork = {...job, elapsed:mix(job.elapsed,end.elapsed,t)};
      }
    } else if (!b && age > 100 && p.speed) {
      pose.petPose = {...p, speed:0};
    }
  }

  // Between samples (or during a brief stall) animate from the captured
  // remaining time. Never blend backwards into the next punch or skill.
  for (const key of timers) {
    const start=a[key], end=b?.[key];
    if (start==null || !(start > 0)) continue;
    const same = b && end!=null && end > 0 && end <= start &&
      (key !== 'swing' && key !== 'previousPunch' || a.swingId === b.swingId);
    pose[key] = same ? mix(start, end, t) : Math.max(0, start - dt);
  }
  if (a.stroke?.saw && a.stroke.landed && !a.stroke.ending) {
    pose.swing = a.swing;
    const cut = a.stroke.cutTime ?? 0;
    const cutTime = b?.stroke?.landed && b.swingId === a.swingId && b.stroke.cutTime!=null && b.stroke.cutTime >= cut
      ? mix(cut, b.stroke.cutTime, t) : cut + dt;
    pose.stroke = { ...a.stroke, cutTime };
  }
  if (a.reaction) {
    const left = b?.reaction?.kind === a.reaction.kind
      ? mix(a.reaction.left, b.reaction.left, t) : a.reaction.left - dt;
    pose.reaction = left > 0 ? { ...a.reaction, left } : null;
  }
  if (a.bearRecoil) {
    const hit = a.bearRecoil, next = b?.bearRecoil;
    const left = next && next.left <= hit.left ? mix(hit.left,next.left,t) : hit.left - dt;
    pose.bearRecoil = left > 0 ? {...hit,left} : null;
  }
  if (a.defeat?.wake != null) {
    const wake = b?.defeat?.wake;
    pose.defeat = { wake: wake == null ? a.defeat.wake : mix(a.defeat.wake, wake, t) };
  } else if (a.defeat && 'elapsed' in a.defeat) {
    const elapsed = b?.defeat && 'elapsed' in b.defeat ? mix(a.defeat.elapsed, b.defeat.elapsed, t) : a.defeat.elapsed + dt;
    pose.defeat = { ...a.defeat, elapsed };
  }
  if (a.rescue) {
    const r = a.rescue, next = b?.rescue;
    const elapsed = next && next.targetId === r.targetId && next.defeatId === r.defeatId
      ? mix(r.elapsed, next.elapsed, t) : r.elapsed + Math.min(.1, dt);
    pose.rescue = { ...r, elapsed: Math.min(rescueDuration, elapsed) };
  }
  return pose;
}

export function renderPeer(peer:Playback, self:GameState, now:number, dt:number) {
  // After a contact, rebuild the buffer at half speed without ever rewinding.
  const delay = peer.playback?.delay ?? playbackDelay;
  peer.playAt = Math.max(peer.playAt, now - delay, Math.min(now, peer.playAt + dt * 500));
  let pose = samplePose(peer.frames, peer.playAt);
  const body = peer.body ?? peer.target;
  const distance = (p:Point) => Math.hypot(p.x-self.x, p.y-self.y);
  // Sitting on a friend's vehicle isn't contact. Keep both riders on its
  // smooth playback timeline rather than jumping to each arriving packet.
  const aboard = self.passenger && self.passenger === peer.id;
  // Keep tangential movement interpolated when brushing past a player.
  // Only anticipate contact inside the margin when closing the gap.
  const gap = distance(body), shown = distance(pose);
  if (!aboard && (gap <= playerSpacing || shown < playerSpacing ||
      (gap < playerSpacing+.15 && shown-gap > .075))) {
    // Skipping only the position would replay the old path when they part.
    // Advance the entire pose on contact, but keep animating in place.
    if (Math.hypot(pose.x-body.x, pose.y-body.y) > .02) {
      peer.playAt = Math.max(peer.playAt, peer.frames[peer.frames.length - 1].at);
      pose = samplePose(peer.frames, peer.playAt);
    }
    pose.x = body.x;
    pose.y = body.y;
  }
  // A rescue is one uninterrupted motion. A delayed packet must never
  // replay the impact or its sound after a short extrapolation.
  const r = pose.rescue, previous = peer.current?.rescue;
  if (r && previous && r.targetId === previous.targetId && r.defeatId === previous.defeatId) {
    r.elapsed = Math.max(previous.elapsed, r.elapsed);
  }
  return pose;
}

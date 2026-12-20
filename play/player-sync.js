import {playerSpacing} from './collision.js';
import {rescueDuration} from './rescue.js';

// All timestamps in this module are monotonic milliseconds on the LAN server.
// Keep a little more than one 20 Hz interval for packet jitter.
export const playbackDelay = 75;

export function createRoomClock(serverTime, localTime) {
  let offset = Number.isFinite(serverTime) ? serverTime - localTime : 0;
  const samples = [];
  return {
    now: local => local + offset,
    observe(sent, received, server) {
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
export function actionKey(s) {
  return [s.swingId, !!s.swing, !!s.stroke?.landed, !!s.stroke?.ending,
    !!s.dodge, s.repelSkill, !!s.repelTime, !!s.gasLeft, !!s.shakeTime, s.reaction?.kind, !!s.bearRecoil,
    s.trick?.id, !!s.air, !!s.defeat, s.hp, s.skating, s.driving, !!s.rideHome,
    s.passenger, s.rescue?.targetId, s.rescue?.defeatId, s.carrying?.kind, s.running, s.axe].join('|');
}

export function queuePose(peer, at, state) {
  const frames = peer.frames;
  const last = frames.at(-1);
  if (last && at < last.at) return false;
  // A respawn or a long absence must never interpolate across the map.
  if (last && (at - last.at > 350 || Math.hypot(state.x-last.state.x, state.y-last.state.y) > 4 ||
      !!last.state.defeat !== !!state.defeat || last.state.defeat?.id !== state.defeat?.id ||
      last.state.passenger !== state.passenger)) frames.length = 0;
  if (frames.at(-1)?.at === at) frames.pop();
  frames.push({ at, state });
  if (frames.length > 16) frames.shift();
  return true;
}

const mix = (a, b, t) => a + (b - a) * t;
const angle = (a, b, t) => a + Math.atan2(Math.sin(b-a), Math.cos(b-a)) * t;
const linear = ['x','y','air','vertical','pitch','skateSpeed','carve','clampReach','springReach','toolIdle','speed'];
const angles = ['yaw','riderYaw','skateYaw'];
const timers = ['swing','previousPunch','snapTime','toolTime','dodge','repelTime','gasLeft','throwTime','shakeTime'];

// Sample one coherent pose. Never mutate a stored packet: gameplay reads the
// newest target independently and the renderer adds transient rig properties.
export function samplePose(frames, time) {
  while (frames.length > 1 && frames[1].at <= time) frames.shift();
  const [from, to] = frames;
  const a = from.state, b = to?.state;
  const age = Math.max(0, time - from.at);
  const dt = age / 1000;
  const t = to ? age / (to.at - from.at) : 0;
  const pose = { ...a };
  if (b) {
    for (const key of linear) {
      if (Number.isFinite(a[key]) && Number.isFinite(b[key])) pose[key] = mix(a[key], b[key], t);
    }
    for (const key of angles) {
      if (Number.isFinite(a[key]) && Number.isFinite(b[key])) pose[key] = angle(a[key], b[key], t);
    }
    if (a.trick && a.trick.id === b.trick?.id) pose.flip = mix(a.flip, b.flip, t);
    if (a.truck && a.truck.ride === b.truck?.ride) {
      const truck = pose.truck = { ...a.truck };
      for (const key of ['x','y','speed','bend','lean','tailgate']) {
        truck[key] = mix(a.truck[key] ?? 0, b.truck[key] ?? 0, t);
      }
      truck.yaw = angle(a.truck.yaw, b.truck.yaw, t);
    }
  } else if (age > 100) {
    pose.speed = 0;
  }

  // Between samples (or during a brief stall) animate from the captured
  // remaining time. Never blend backwards into the next punch or skill.
  for (const key of timers) {
    if (!(a[key] > 0)) continue;
    const same = b && b[key] > 0 && b[key] <= a[key] &&
      (key !== 'swing' && key !== 'previousPunch' || a.swingId === b.swingId);
    pose[key] = same ? mix(a[key], b[key], t) : Math.max(0, a[key] - dt);
  }
  if (a.stroke?.saw && a.stroke.landed && !a.stroke.ending) {
    pose.swing = a.swing;
    const cut = a.stroke.cutTime ?? 0;
    const cutTime = b?.stroke?.landed && b.swingId === a.swingId && b.stroke.cutTime >= cut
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
  } else if (a.defeat) {
    const elapsed = b?.defeat ? mix(a.defeat.elapsed, b.defeat.elapsed, t) : a.defeat.elapsed + dt;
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

export function renderPeer(peer, self, now, dt) {
  // After a contact, rebuild the buffer at half speed without ever rewinding.
  peer.playAt = Math.max(now - playbackDelay, Math.min(now, peer.playAt + dt * 500));
  let pose = samplePose(peer.frames, peer.playAt);
  const body = peer.body ?? peer.target;
  const distance = p => Math.hypot(p.x-self.x, p.y-self.y);
  // Sitting on a friend's vehicle isn't contact. Keep both riders on its
  // smooth playback timeline rather than jumping to each arriving packet.
  const aboard = self.passenger && self.passenger === peer.id;
  if (!aboard && (distance(body) < playerSpacing+.15 || distance(pose) < playerSpacing)) {
    // Skipping only the position would replay the old path when they part.
    // Advance the entire pose on contact, but keep animating in place.
    if (Math.hypot(pose.x-body.x, pose.y-body.y) > .02) {
      peer.playAt = Math.max(peer.playAt, peer.frames.at(-1).at);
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

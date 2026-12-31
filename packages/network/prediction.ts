import {batchSize, packInput, type Input, type InputBatch} from '../protocol/input.ts';
import {poseFields, sample, type PilotState, type Correction, type Fall} from '../protocol/correction.ts';

type Sample = ReturnType<typeof sample>;
type Confirmation = {seq: number; held?: string | null};
const historySize = 180;
const epsilon = 1e-5;

function sameFall(a?: Fall | null, b?: Fall | null) {
  return a?.id === b?.id && !!a?.returning === !!b?.returning && !!a?.bed === !!b?.bed;
}

// Keep a one-shot transition in sync without rewinding its animation on
// every packet. A later predicted rescue, fall or ride can still supersede it.
function reconcileActivity(s: PilotState, old: Sample, ack: Correction, history: Map<number, Sample>) {
  if (!sameFall(old.defeat, ack.defeat)) {
    const d = ack.defeat;
    if (sameFall(old.defeat, s.defeat)) {
      s.defeat = d ? {...d, started: performance.now() - d.elapsed * 1000} : null;
      s.hp = ack.hp;
    }
    for (const next of history.values()) {
      if (!sameFall(old.defeat, next.defeat)) break;
      next.defeat = d;
      next.hp = ack.hp;
    }
  }
  if (old.rescue?.targetId !== ack.rescue?.targetId || old.rescue?.defeatId !== ack.rescue?.defeatId) {
    const matches = (target: Sample | PilotState) => target.rescue?.targetId === old.rescue?.targetId &&
      target.rescue?.defeatId === old.rescue?.defeatId;
    if (matches(s)) s.rescue = ack.rescue ? {...ack.rescue} : null;
    for (const next of history.values()) {
      if (!matches(next)) break;
      next.rescue = ack.rescue;
    }
  }
  if (!!old.rideHome !== !!ack.rideHome) {
    if (!!s.rideHome === !!old.rideHome) s.rideHome = ack.rideHome ? {...ack.rideHome} : null;
    for (const next of history.values()) {
      if (!!next.rideHome !== !!old.rideHome) break;
      next.rideHome = ack.rideHome;
    }
  }
  if (old.waiting && !ack.waiting) s.seatPending = false;
}

function reconcilePose(s: PilotState, old: Sample, ack: Correction, history: Map<number, Sample>) {
  // A reliable truck_change or board_choice can seat us immediately
  // before its confirmation. Never add the approach distance twice.
  const seated = ack.driving && !old.driving || ack.skating && !old.skating;
  for (let i = 0; i < poseFields.length; i++) {
    const key = poseFields[i];
    const delta = ack.pose[i] - old.pose[i];
    if (seated) {
      s[key] = ack.pose[i];
      for (const next of history.values()) next.pose[i] = ack.pose[i];
    } else if (Number.isFinite(delta) && Math.abs(delta) >= epsilon) {
      s[key] += delta;
      for (const next of history.values()) next.pose[i] += delta;
    }
  }
  for (const key of ['skating','driving','onRock','onBed','thirdPerson','hp'] as const) {
    if (old[key] === ack[key]) continue;
    const adjust = (target: PilotState | Sample) => {
      if (target[key] === old[key]) Object.assign(target, {[key]:ack[key]});
    };
    adjust(s);
    for (const next of history.values()) adjust(next);
  }
  if (ack.truck && s.truck?.ride === ack.truck.ride && old.truck?.ride === ack.truck.ride) {
    for (const key of ['x','y','yaw','speed','bend','tailgate','bounce'] as const) {
      const delta = (ack.truck[key] ?? 0) - (old.truck[key] ?? 0);
      if (Math.abs(delta) < epsilon) continue;
      s.truck[key] = (s.truck[key] ?? 0) + delta;
      for (const next of history.values()) if (next.truck?.ride === s.truck.ride)
        next.truck[key] = (next.truck[key] ?? 0) + delta;
    }
  } else if (ack.truck?.ride !== old.truck?.ride) {
    s.truck = ack.truck ? {...ack.truck} : null;
    for (const next of history.values()) {
      if (next.truck?.ride !== old.truck?.ride) break;
      next.truck = ack.truck ? {...ack.truck} : null;
    }
  }
  if (!s.truck) s.driving = false;
}

// Keep the predicted pose at the input's sequence. A correction is applied
// relative to that sample so newer local movement isn't erased by a late ack.
// Don't replay one-shot shop, wood or combat actions during reconciliation.
export function createPrediction(s: PilotState, send: (packet: InputBatch) => void, baseline=0) {
  const history = new Map<number, Sample>();
  let sequence = baseline, confirmed = baseline, face: object | undefined;
  let frames: Input[] = [];
  function flush() {
    if (!frames.length) return;
    const packet: InputBatch = {type:'inputs', first: sequence - frames.length + 1, frames};
    const currentFace=s.characterFace??undefined;
    if (currentFace!==face) packet.face=face=currentFace;
    send(packet);
    frames = [];
  }
  function record(controls: Parameters<typeof packInput>[0]) {
    frames.push(packInput(controls));
    history.set(++sequence, sample(s));
    history.delete(sequence - historySize);
    if (frames.length >= batchSize || controls.strike || controls.board || controls.wood || controls.trade ||
        controls.attack || controls.jump || controls.reset || controls.dodge || controls.pet || controls.snap ||
        controls.woodRelease != null || controls.bet || controls.returnHome) flush();
  }
  function apply(ack: Correction) {
    if (ack.seq <= confirmed || ack.seq > sequence) return;
    confirmed = ack.seq;
    const previous = history.get(confirmed);
    for (const id of history.keys()) {
      if (id > confirmed) break;
      history.delete(id);
    }
    if (ack.inventory) {
      const {axe,jeans,pet,owned,coins}=ack.inventory;
      Object.assign(s,{axe,jeans,pet,owned,coins});
    }
    const result: Confirmation = {seq:ack.seq};
    if (!previous) return result;
    if (ack.held !== previous.held) {
      // A release after this sample still belongs to the next input.
      let unchanged = (s.carrying?.netId ?? null) === previous.held;
      for (const next of history.values()) {
        if (next.held !== previous.held) {unchanged = false; break;}
        next.held = ack.held;
      }
      if (unchanged) result.held = ack.held;
    }
    reconcileActivity(s, previous, ack, history);
    reconcilePose(s, previous, ack, history);
    return result;
  }
  return {record, flush, apply, get confirmed(){return confirmed;}, get nextInput(){return sequence + 1;}};
}

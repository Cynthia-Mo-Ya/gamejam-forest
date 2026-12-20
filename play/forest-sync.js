// The room owns the forest's long-lived memory and roadside state. Keep this
// packet deliberately separate from bear poses so late joiners can recover it
// without replaying old sounds or animation events.
const number = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const barrierKey = barrier => barrier && typeof barrier.bridge === 'string' &&
  (barrier.type === 'log' || barrier.type === 'rock') ? barrier.bridge + ':' + barrier.type : null;

function packBarrier(barrier) {
  const key = barrierKey(barrier);
  if (!key || ![barrier.x,barrier.y,barrier.yaw,barrier.length,barrier.radius,
    barrier.progress ?? 0,barrier.roll ?? 0,barrier.ttl ?? 0].every(Number.isFinite)) return null;
  return {key,x:+barrier.x.toFixed(3),y:+barrier.y.toFixed(3),yaw:+barrier.yaw.toFixed(3),
    length:+barrier.length.toFixed(3),radius:+barrier.radius.toFixed(3),
    progress:+(barrier.progress ?? 0).toFixed(3),roll:+(barrier.roll ?? 0).toFixed(3),
    ttl:+(barrier.ttl ?? 0).toFixed(3),active:!!barrier.active,owner:barrier.owner ?? null};
}

function packTrack(track) {
  if (!track || !Number.isSafeInteger(track.id) || track.id < 1 ||
      ![track.x,track.y,track.yaw,track.life].every(Number.isFinite) ||
      !['ranger','brush','heavy','river'].includes(track.kind)) return null;
  return {id:track.id,x:+track.x.toFixed(3),y:+track.y.toFixed(3),yaw:+track.yaw.toFixed(3),
    life:+Math.max(0,Math.min(16,track.life)).toFixed(3),kind:track.kind};
}

export function packForestState(s) {
  return {
    full:true,
    trips: Number.isSafeInteger(s.trips) && s.trips >= 0 ? s.trips : 0,
    bell: {id:Number.isSafeInteger(s.forestBellId) ? s.forestBellId : 0,
      time:+Math.max(0,Math.min(2.8,s.bellTime ?? 0)).toFixed(3)},
    barriers: (s.bearBarriers || []).map(packBarrier).filter(Boolean),
    tracks: (s.bearTracks || []).map(packTrack).filter(Boolean),
  };
}

// The room calls delivery only after it has removed at least one real log.
// A monotonically increasing id lets active clients play every bell once while
// late joiners recover the remaining visual warning without replaying sound.
export function createForestWorldState(s) {
  s.trips = Number.isSafeInteger(s.trips) && s.trips >= 0 ? s.trips : 0;
  s.forestBellId = Number.isSafeInteger(s.forestBellId) ? s.forestBellId : 0;
  s.bellTime = Math.max(0,Math.min(2.8,s.bellTime ?? 0));
  let trips = null, bellId = null, trackId = 0, lastTrack = null;
  const barriers = new Map();
  function tick(dt) {
    if (number(dt,0,1)) s.bellTime = Math.max(0,s.bellTime-dt);
  }
  function delivery() {
    s.trips++;
    return s.trips;
  }
  function ring() {
    s.forestBellId++;
    s.bellTime = 2.8;
  }
  // A countdown alone is silent. The next movement or snapshot carries ttl.
  function unchanged(a,b) {
    return a.x===b.x && a.y===b.y && a.yaw===b.yaw && a.length===b.length &&
      a.radius===b.radius && a.progress===b.progress && a.roll===b.roll &&
      a.active===b.active && a.owner===b.owner;
  }
  function pack(full = false) {
    // A joiner's snapshot never advances the broadcast baseline. Do not
    // round and encode all sixty-four prints on each quiet world tick.
    if (full) return packForestState(s);
    let data;
    if (trips !== s.trips) {
      trips = s.trips;
      data = {trips};
    }
    if (bellId !== s.forestBellId) {
      bellId = s.forestBellId;
      (data ??= {}).bell = {id:bellId,time:+s.bellTime.toFixed(3)};
    }
    for (const barrier of s.bearBarriers ?? []) {
      const last = barriers.get(barrier);
      if (last && unchanged(last,barrier)) continue;
      const packed = packBarrier(barrier);
      if (!packed) continue;
      barriers.set(barrier,{...barrier});
      data ??= {};
      (data.barriers ??= []).push(packed);
    }
    // Bear tactics appends prints and expires them from the front. Searching
    // from the tail usually visits just the last sent print. When it has
    // expired, start at the front and still guard against duplicate ids.
    const tracks = s.bearTracks;
    if (!tracks?.length) {
      lastTrack = null;
      return data;
    }
    const start = lastTrack ? tracks.lastIndexOf(lastTrack)+1 : 0;
    for (let i=start; i<tracks.length; i++) {
      const track = tracks[i];
      if (!track || track.id <= trackId) continue;
      const packed = packTrack(track);
      if (!packed) continue;
      data ??= {};
      (data.tracks ??= []).push(packed);
      trackId = packed.id;
      lastTrack = track;
    }
    return data;
  }
  return {tick,delivery,ring,pack,get trips(){return s.trips}};
}

function validBarrier(spec) {
  return spec && typeof spec.key === 'string' && [spec.x,spec.y,spec.yaw,spec.length,spec.radius,
    spec.progress,spec.roll,spec.ttl].every(value=>number(value,-10000,10000)) &&
    typeof spec.active === 'boolean' && (spec.owner == null || typeof spec.owner === 'string');
}

function validTrack(spec) {
  return spec && Number.isSafeInteger(spec.id) && spec.id > 0 &&
    [spec.x,spec.y,spec.yaw,spec.life].every(value=>number(value,-10000,10000)) &&
    spec.life >= 0 && spec.life <= 16 && ['ranger','brush','heavy','river'].includes(spec.kind);
}

export function applyForestState(s, packet, previousBellId = null) {
  const forest = packet?.forest ?? packet;
  if (!forest || typeof forest !== 'object') return {bellId:previousBellId,ring:false};
  const full = forest.full === true;
  if (full && (!Number.isSafeInteger(forest.trips) || forest.trips < 0 ||
      !forest.bell || !Array.isArray(forest.barriers) || !Array.isArray(forest.tracks)))
    return {bellId:previousBellId,ring:false};
  if (forest.trips != null) {
    if (!Number.isSafeInteger(forest.trips) || forest.trips < 0) return {bellId:previousBellId,ring:false};
    s.trips = forest.trips;
  }
  for (const spec of forest.barriers || []) {
    if (!validBarrier(spec)) continue;
    const barrier = s.bearBarriers?.find(item=>barrierKey(item)===spec.key);
    if (!barrier) continue;
    Object.assign(barrier,{x:spec.x,y:spec.y,yaw:spec.yaw,length:spec.length,radius:spec.radius,
      progress:spec.progress,roll:spec.roll,ttl:spec.ttl,active:spec.active,owner:spec.owner});
  }
  if (full) s.bearTracks = [];
  if (forest.tracks) {
    const tracks = s.bearTracks ??= [];
    for (const track of forest.tracks) {
      if (validTrack(track) && track.id > (tracks.at(-1)?.id ?? 0)) tracks.push({...track});
    }
    if (tracks.length>64) tracks.splice(0,tracks.length-64);
  }
  if (forest.bell != null && (!Number.isSafeInteger(forest.bell.id) ||
      !number(forest.bell.time,0,2.8))) return {bellId:previousBellId,ring:false};
  const changed = forest.bell && previousBellId !== forest.bell.id;
  // Never shorten a just-received warning with a delayed packet. A newer bell
  // id can restart the visible strike sequence immediately.
  if (forest.bell && (full || changed || forest.bell.time > (s.bellTime ?? 0))) s.bellTime = forest.bell.time;
  return {bellId:forest.bell?.id ?? previousBellId,
    ring:changed && forest.bell.id > 0 && forest.bell.time > 0};
}

// Client bears are pose-driven and do not run bearTactics.update(). Advance
// only remote footprint lifetime between packets. Roadwork stays authoritative
// until a later forest packet changes it.
export function tickForestTracks(s, dt) {
  if (!number(dt,0,1) || !Array.isArray(s.bearTracks)) return;
  for (const track of s.bearTracks) track.life -= dt;
  while (s.bearTracks[0]?.life<=0) s.bearTracks.shift();
}

export function createForestReceiver(s, cue = () => {}) {
  let bellId = null;
  return (packet,snapshot = false) => {
    const next = applyForestState(s,packet,bellId);
    bellId = next.bellId;
    // A late joiner sees an in-progress bell but should not hear an old
    // strike. The next event has a new id and plays normally.
    if (next.ring && !snapshot) cue('millBell');
    return next;
  };
}

import type {Cue} from '../core/sound-events.ts';
import type {Point} from '../core/math.ts';

export interface Barrier extends Point {
  bridge:string;type:'log'|'rock';yaw:number;length:number;radius:number;
  progress:number;roll?:number;ttl?:number;active:boolean;owner:string|null;
}
export interface Track extends Point {id:number;yaw:number;life:number;kind:string}
export interface ForestState {
  trips?:number;forestBellId?:number;bellTime?:number;
  bearTracks?:Track[];bearBarriers?:Barrier[];
}
type BarrierUpdate=Required<Omit<Barrier,'bridge'|'type'>> & {key:string};
interface ForestUpdate {
  full?:boolean;trips?:number;bell?:{id:number;time:number};
  barriers?:BarrierUpdate[];tracks?:Track[];
}
const kinds=new Set(['ranger','brush','heavy','river']);
const counter=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const record=(value:unknown):value is Record<string,unknown>=>
  value!==null&&typeof value==='object'&&!Array.isArray(value);

// The room owns the forest's long-lived memory and roadside state. Keep this
// packet deliberately separate from bear poses so late joiners can recover it
// without replaying old sounds or animation events.
const number = (value:unknown, min:number, max:number):value is number => typeof value==='number' && value >= min && value <= max;
const barrierKey = (barrier:Barrier) => barrier && typeof barrier.bridge === 'string' &&
  (barrier.type === 'log' || barrier.type === 'rock') ? barrier.bridge + ':' + barrier.type : null;

function packBarrier(barrier:Barrier):BarrierUpdate|null {
  const key = barrierKey(barrier);
  if (!key || ![barrier.x,barrier.y,barrier.yaw,barrier.length,barrier.radius,
    barrier.progress ?? 0,barrier.roll ?? 0,barrier.ttl ?? 0].every(Number.isFinite)) return null;
  return {key,x:+barrier.x.toFixed(3),y:+barrier.y.toFixed(3),yaw:+barrier.yaw.toFixed(3),
    length:+barrier.length.toFixed(3),radius:+barrier.radius.toFixed(3),
    progress:+(barrier.progress ?? 0).toFixed(3),roll:+(barrier.roll ?? 0).toFixed(3),
    ttl:+(barrier.ttl ?? 0).toFixed(3),active:!!barrier.active,owner:barrier.owner ?? null};
}

function packTrack(track:Track):Track|null {
  if (!track || !Number.isSafeInteger(track.id) || track.id < 1 ||
      ![track.x,track.y,track.yaw,track.life].every(Number.isFinite) ||
      !kinds.has(track.kind)) return null;
  return {id:track.id,x:+track.x.toFixed(3),y:+track.y.toFixed(3),yaw:+track.yaw.toFixed(3),
    life:+Math.max(0,Math.min(16,track.life)).toFixed(3),kind:track.kind};
}

export function packForestState(s:ForestState):Required<ForestUpdate> {
  return {
    full:true,
    trips: counter(s.trips) ? s.trips : 0,
    bell: {id:counter(s.forestBellId) ? s.forestBellId : 0,
      time:+Math.max(0,Math.min(2.8,s.bellTime ?? 0)).toFixed(3)},
    barriers: (s.bearBarriers || []).map(packBarrier).filter(entry=>entry!==null),
    tracks: (s.bearTracks || []).map(packTrack).filter(entry=>entry!==null),
  };
}

// The room calls delivery only after it has removed at least one real log.
// A monotonically increasing id lets active clients play every bell once while
// late joiners recover the remaining visual warning without replaying sound.
export function createForestWorldState(s:ForestState) {
  s.trips = counter(s.trips) ? s.trips : 0;
  s.forestBellId = counter(s.forestBellId) ? s.forestBellId : 0;
  s.bellTime = Math.max(0,Math.min(2.8,s.bellTime ?? 0));
  let trips:number|undefined,bellId:number|undefined,trackId=0,lastTrack:Track|null=null;
  const barriers=new WeakMap<Barrier,Barrier>();
  function tick(dt:number) {
    if (number(dt,0,1)) s.bellTime = Math.max(0,(s.bellTime??0)-dt);
  }
  function delivery() {
    s.trips=(s.trips??0)+1;
    return s.trips;
  }
  function ring() {
    s.forestBellId=(s.forestBellId??0)+1;
    s.bellTime = 2.8;
  }
  // A countdown alone is silent. The next movement or snapshot carries ttl.
  function unchanged(a:Barrier,b:Barrier) {
    return a.x===b.x && a.y===b.y && a.yaw===b.yaw && a.length===b.length &&
      a.radius===b.radius && a.progress===b.progress && a.roll===b.roll &&
      a.active===b.active && a.owner===b.owner;
  }
  function pack(full = false) {
    // A joiner's snapshot never advances the broadcast baseline. Do not
    // round and encode all sixty-four prints on each quiet world tick.
    if (full) return packForestState(s);
    let data:ForestUpdate|undefined;
    if (trips !== s.trips) {
      trips = s.trips;
      data = {trips};
    }
    if (bellId !== s.forestBellId) {
      bellId = s.forestBellId??0;
      (data ??= {}).bell = {id:bellId,time:+(s.bellTime??0).toFixed(3)};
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

function validBarrier(spec:unknown):spec is BarrierUpdate {
  return record(spec) && typeof spec.key === 'string' && [spec.x,spec.y,spec.yaw,spec.length,spec.radius,
    spec.progress,spec.roll,spec.ttl].every(value=>number(value,-10000,10000)) &&
    typeof spec.active === 'boolean' && (spec.owner === null || typeof spec.owner === 'string');
}

function validTrack(spec:unknown):spec is Track {
  return record(spec) && counter(spec.id) && spec.id > 0 &&
    [spec.x,spec.y,spec.yaw].every(value=>number(value,-10000,10000)) &&
    number(spec.life,0,16) && typeof spec.kind==='string' && kinds.has(spec.kind);
}

// Validate all sections before writing to the live room. A partial update
// must not leave a changed trip count or erase the last known footprints.
function validForest(value:unknown):value is ForestUpdate {
  if(!record(value))return false;
  const {full,trips,bell,barriers,tracks}=value;
  if(full!==undefined&&typeof full!=='boolean')return false;
  if((full||trips!==undefined)&&!counter(trips))return false;
  if((full||bell!==undefined)&&(!record(bell)||!counter(bell.id)||!number(bell.time,0,2.8)))return false;
  if((full||barriers!==undefined)&&(!Array.isArray(barriers)||!barriers.every(validBarrier)))return false;
  if((full||tracks!==undefined)&&(!Array.isArray(tracks)||tracks.length>64||!tracks.every(validTrack)))return false;
  return true;
}

export function applyForestState(s:ForestState,packet:unknown,previousBellId:number|null=null) {
  const forest=record(packet)&&'forest' in packet?packet.forest:packet;
  if(!validForest(forest))return {bellId:previousBellId,ring:false};
  const {full,bell,trips}=forest;
  if(bell&&previousBellId!==null&&bell.id<previousBellId)return {bellId:previousBellId,ring:false};
  if(trips!==undefined)s.trips=trips;
  for(const spec of forest.barriers??[]) {
    const barrier=s.bearBarriers?.find(item=>barrierKey(item)===spec.key);
    if(!barrier)continue;
    Object.assign(barrier,{x:spec.x,y:spec.y,yaw:spec.yaw,length:spec.length,radius:spec.radius,
      progress:spec.progress,roll:spec.roll,ttl:spec.ttl,active:spec.active,owner:spec.owner});
  }
  if(full)s.bearTracks=[];
  if(forest.tracks) {
    const tracks=s.bearTracks??=[];
    for(const track of forest.tracks) {
      if(track.id>(tracks.at(-1)?.id??0))tracks.push({id:track.id,x:track.x,y:track.y,yaw:track.yaw,life:track.life,kind:track.kind});
    }
    if(tracks.length>64)tracks.splice(0,tracks.length-64);
  }
  if(!bell)return {bellId:previousBellId,ring:false};
  const changed=previousBellId!==bell.id;
  if(full||changed||bell.time>(s.bellTime??0))s.bellTime=bell.time;
  return {bellId:bell.id,ring:changed&&bell.id>0&&bell.time>0};
}

// Client bears are pose-driven and do not run bearTactics.update(). Advance
// only remote footprint lifetime between packets. Roadwork stays authoritative
// until a later forest packet changes it.
export function tickForestTracks(s:ForestState, dt:number) {
  if (!number(dt,0,1) || !Array.isArray(s.bearTracks)) return;
  for (const track of s.bearTracks) track.life -= dt;
  while (s.bearTracks[0]?.life<=0) s.bearTracks.shift();
}

export function createForestReceiver(s:ForestState, cue:Cue = () => {}) {
  let bellId:number|null = null;
  return (packet:unknown,snapshot = false) => {
    const next = applyForestState(s,packet,bellId);
    bellId = next.bellId;
    // A late joiner sees an in-progress bell but should not hear an old
    // strike. The next event has a new id and plays normally.
    if (next.ring && !snapshot) cue('millBell');
    return next;
  };
}

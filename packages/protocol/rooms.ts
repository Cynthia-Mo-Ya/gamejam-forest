export const roomCapacity = 32;
// Terminal control frame. The gateway can release a room lease before
// waiting for the underlying WebSocket and TCP close handshakes.
export const leaveFrame = JSON.stringify({type:'leave'});

export function cleanLabel(value: unknown): string {
  if (typeof value !== 'string') return '';
  const label = value.trim().normalize('NFC');
  return label.length <= 16 && !/[\p{Cc}\p{Cf}]/u.test(label) ? label : '';
}

export function roomKey(value: unknown) { return cleanLabel(value).toUpperCase(); }

export interface Admission { mode:'create'|'join'; name:string; room:string; instance?:string }

export interface RoomListing {
  code: string;
  hostName: string;
  count: number;
  coins: number;
  bestOrder: number;
}

export interface RoomInfo {
  instance?:string; invite?:string;
  connected:boolean;serverWorld:boolean;room:string;playerId:string|null;hostId:string|null;
  name:string;isHost:boolean;color:number;coins:number;
  players:{id:string;name:string;color:number;isHost:boolean;self:boolean}[];
}

// A proxy error page or an interrupted list must not replace the last
// usable roster. The lobby can retry the request without being remounted.
export function readListing(data:unknown){
  if(!data||typeof data!=='object'||!('rooms' in data)||!Array.isArray(data.rooms))return;
  const rooms:RoomListing[]=[];
  const seen=new Set<string>();
  for(const room of data.rooms){
    const code=roomKey(room?.code);
    if(!code||seen.has(code)||!cleanLabel(room.hostName)||!Number.isSafeInteger(room.count)||
       room.count<1||room.count>roomCapacity||!Number.isSafeInteger(room.coins)||!Number.isSafeInteger(room.bestOrder))return;
    rooms.push(room);
    seen.add(code);
  }
  const lanUrls='lanUrls' in data?data.lanUrls:[];
  if(!Array.isArray(lanUrls)||!lanUrls.every(url=>typeof url==='string'))return;
  return {rooms,lanUrls};
}

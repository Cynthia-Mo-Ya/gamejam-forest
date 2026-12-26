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

export interface Admission { mode:'create'|'join'; name:string; room:string }

export interface RoomListing {
  code: string;
  hostName: string;
  count: number;
  coins: number;
  bestOrder: number;
}

import type {RoomEvent} from '../packages/protocol/events.js';
import type {Connection} from './room-types.js';

// Directed events (a purchase receipt, seat denial, rescue…) reach the
// authoritative player before being sent to the remote presentation.
export function deliver(target: Connection | undefined, message: RoomEvent | {type:'room_error';message:string}) {
  if (!target) return;
  if(message.type!=='room_error')target.controller?.receive(message);
  return target.send(message);
}

import type {PlayerUpdate} from '../packages/protocol/events.js';
import type {PoseMessage,PoseState,RoomClient} from './room-types.js';
import {broadcast} from './room-broadcast.ts';
import {returnTruck} from './room-trucks.ts';
import {canRescue} from '../packages/gameplay/rescue.ts';

// Both ends of the seat change together. Update the cached state too,
// so a late join sees the same occupant even before the next 20 Hz tick.
export function setPassenger(rider: RoomClient, driver: RoomClient | null) {
  if (rider.driver) rider.driver.rider = null;
  rider.driver = driver;
  if (driver) driver.rider = rider;
  const driverId = driver?.id ?? null;
  if (rider.lastState) rider.lastState.passenger = driverId;
  broadcast(rider.room, { type: 'passenger_change', id: rider.id, driverId });
}

export function acceptPose(client: RoomClient, msg: Pick<PoseMessage,'type' | 'state'> & {at?:unknown}) {
  const room = client.room;
  // Ignore in-flight pre-exchange poses until the ordered ack and new full baseline.
  if (client.truckPending) return;
  const wasDriving = client.lastState?.driving || client.lastState?.rideHome;
  const delta = msg.type === 'state_delta';
  const fields = msg.state;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return;
  // The first full pose defines all fields, including nullable ones.
  // Restore the whole pose before applying any gameplay checks.
  const last=client.lastState;
  if (delta && (!client.poseDelta || !last ||
      Object.keys(fields).some(key => !Object.hasOwn(last, key)))) return;
  // Initial decks stay where the server last assigned them. A full pose
  // already in transit when a swap happened can still name the old deck.
  if (fields.skateboard?.starter) {
    if (client.lastState) fields.skateboard = client.lastState.skateboard;
    else fields.skateboard.starter = client.id;
  }
  // Older clients also merge face changes. Don't resend a cached face
  // with every expanded pose. The welcome snapshot uses client.face.
  const payload: PoseState = delta ? { ...client.lastState, face:undefined, ...fields } : fields;
  // Preserve the capture interval across bursts, but bound clock errors
  // and keep the stream ordered even during a clock correction.
  const now = performance.now();
  const at = typeof msg.at==='number' && Number.isFinite(msg.at) ? Math.min(now, Math.max(now - 200, msg.at)) : now;
  client.sampleAt = Math.max(client.sampleAt, at);
  // The seat stays with the parked vehicle when its driver steps out.
  if (client.rider && (payload.truck?.ride !== last?.truck?.ride ||
      payload.hp === 0 || payload.rideHome || payload.defeat)) setPassenger(client.rider, null);
  if (client.driver && (payload.driving || payload.skating || payload.rideHome || payload.defeat ||
      payload.rescue || payload.hp === 0 || payload.carryingKind || payload.reaction)) setPassenger(client, null);
  payload.passenger = client.driver?.id ?? null;
  // Seat changes are broadcast separately. A patch cannot override them.
  if (delta && fields.passenger !== undefined) fields.passenger = payload.passenger;
  if (payload.defeat?.id !== client.lastState?.defeat?.id) {
    client.fellAt = Date.now();
    client.rescuer = null;
  }
  const r = payload.rescue;
  if (r?.elapsed === 0) {
    const victim = room.players.get(r.targetId)?.lastState;
    client.rescuing = victim?.defeat?.id === r.defeatId && canRescue(payload, victim) ? r : null;
  } else if (!r || r.targetId !== client.rescuing?.targetId || r.defeatId !== client.rescuing?.defeatId) {
    client.rescuing = null;
  }
  // Late joiners need the full face even between appearance changes.
  if (payload.face !== undefined) client.face = payload.face;
  client.lastState = payload;
  client.lastUpdate = Date.now();
  // The room may still reassign a seat, truck or board on lastState.
  // Publish a stable sample once for all the other pilots in this room.
  const sample: PlayerUpdate = { type: 'player_state', id: client.id, at: client.sampleAt, state: {...payload} };
  broadcast(room, sample, client.id, delta ?
    { type: 'player_state_delta', id: client.id, at: client.sampleAt, state: fields } : undefined);
  if (wasDriving && !payload.driving && !payload.rideHome) returnTruck(client);
}

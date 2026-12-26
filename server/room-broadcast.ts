import type {RoomEvent, PlayerUpdate} from '../packages/protocol/events.js';
import type {BroadcastRoom, PoseMessage, PoseTuple, RoomClient, WorldMessage} from './room-types.js';
import {encodePose} from '../packages/protocol/pose-wire.ts';
import {encodeWorld} from '../packages/protocol/world-wire.ts';

// Only fold absolute, continuous fields. Unknown fields, seat changes,
// actions, appearance changes and full keyframes
// retain their order. Upstream simulation always gets every original pose.
const movement = new Set(['x','y','yaw','pitch','speed','skateSpeed','skateYaw','riderYaw',
  'carve','toolTime','toolIdle','petPose']);

function continuous(patch: PoseMessage) {
  for (const key in patch.state) if (!movement.has(key)) return false;
  return true;
}

// Batches contain original compact patches in socket order, including their
// individual sample times. Only the separate drain path may merge samples.
function flushBatch(peer: RoomClient) {
  const batch = peer.poseQueue;
  if (!batch) return;
  peer.poseQueue = null;
  peer.send(batch.length === 1 ? batch[0] : batch);
}

function enqueue(room: BroadcastRoom, peer: RoomClient, compact: PoseTuple) {
  (peer.poseQueue ??= []).push(compact);
  if (peer.poseQueue.length >= 32) flushBatch(peer);
  if (room.poseTimer) return;
  room.poseTimer = setTimeout(() => {
    room.poseTimer = null;
    for (const player of room.players.values()) flushBatch(player);
  }, 6).unref();
}

function deferMovement(peer: RoomClient, patch: PoseMessage) {
  // One slow receiver
  // can have at most one outstanding patch per other player.
  if (!peer.pendingMoves) {
    peer.pendingMoves = new Map();
    peer.socket.once('drain', () => {
      flushMovement(peer);
      peer.pendingMoves = null;
    });
  }
  const id = patch.id ?? 0;
  const previous = peer.pendingMoves.get(id);
  if (previous) {
    previous.at = patch.at;
    Object.assign(previous.state, patch.state);
  } else {
    peer.pendingMoves.set(id, {...patch,state:{...patch.state}});
  }
}

export function flushMovement(peer: RoomClient) {
  flushBatch(peer);
  if (!peer.pendingMoves?.size) return;
  for (const patch of peer.pendingMoves.values()) {
    peer.send(peer.compactPose ? encodePose(patch) : patch);
  }
  peer.pendingMoves.clear();
}

export function broadcast(room: BroadcastRoom, msg: RoomEvent, excludeId: string | null = null, posePatch?: PlayerUpdate) {
  // Encode once per format, even in rooms with older clients.
  let frame: unknown;
  let patchFrame: unknown;
  let compact: unknown;
  let compactFrame: unknown;
  const pose = msg.type === 'player_state';
  const world = msg.type === 'world_tick' || msg.type === 'world_delta';
  const moving = posePatch && continuous(posePatch);
  for (const peer of room.players.values()) {
    if (peer.id === excludeId) continue;
    // Simulation never waits for a socket or reads a lossy wire codec.
    peer.controller?.receive(msg);
    if (moving && peer.poseDelta && peer.socket.writableNeedDrain) {
      deferMovement(peer, posePatch);
      continue;
    }
    if (moving && peer.poseBatch && room.players.size >= 12 && !peer.pendingMoves?.size) {
      compact ??= encodePose(posePatch);
      if (Array.isArray(compact)) {
        enqueue(room, peer, (compact as PoseTuple));
        continue;
      }
    }
    // World ticks have their own independent baseline. They never include
    // player poses and must keep all changes to the room and its logs.
    if (!world && (peer.poseQueue || peer.pendingMoves?.size)) flushMovement(peer);
    if (pose && peer.compactPose) {
      compact ??= encodePose(posePatch ?? msg);
      compactFrame = peer.send(compact, compactFrame);
    } else if (world && peer.compactWorld) {
      compact ??= encodeWorld((msg as WorldMessage));
      compactFrame = peer.send(compact, compactFrame);
    } else if (posePatch && peer.poseDelta) patchFrame = peer.send(posePatch, patchFrame);
    else frame = peer.send(msg, frame);
  }
}

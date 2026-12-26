import {encodePose} from '../play/protocol/pose-wire.js';
import {encodeWorld} from '../play/protocol/world-wire.js';

// Only fold absolute, continuous fields. Unknown fields, seat changes,
// actions, appearance changes and full keyframes
// retain their order. Upstream simulation always gets every original pose.
const movement = new Set(['x','y','yaw','pitch','speed','skateSpeed','skateYaw','riderYaw',
  'carve','toolTime','toolIdle','petPose']);

/** @param {import('../play/types.js').PoseMessage} patch */
function continuous(patch) {
  for (const key in patch.state) if (!movement.has(key)) return false;
  return true;
}

// Batches contain original compact patches in socket order, including their
// individual sample times. Only the separate drain path may merge samples.
/** @param {import('../play/types.js').RoomClient} peer */
function flushBatch(peer) {
  const batch = peer.poseQueue;
  if (!batch) return;
  peer.poseQueue = null;
  peer.send(batch.length === 1 ? batch[0] : batch);
}

/**
 * @param {import('../play/types.js').BroadcastRoom} room
 * @param {import('../play/types.js').RoomClient} peer
 * @param {import('../play/types.js').PoseTuple} compact
 */
function enqueue(room, peer, compact) {
  (peer.poseQueue ??= []).push(compact);
  if (peer.poseQueue.length >= 32) flushBatch(peer);
  if (room.poseTimer) return;
  room.poseTimer = /** @type {{unref:()=>unknown}} */(/** @type {unknown} */(setTimeout(() => {
    room.poseTimer = null;
    for (const player of room.players.values()) flushBatch(player);
  }, 6))).unref();
}

/**
 * @param {import('../play/types.js').RoomClient} peer
 * @param {import('../play/types.js').PoseMessage} patch
 */
function deferMovement(peer, patch) {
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

/** @param {import('../play/types.js').RoomClient} peer */
export function flushMovement(peer) {
  flushBatch(peer);
  if (!peer.pendingMoves?.size) return;
  for (const patch of peer.pendingMoves.values()) {
    peer.send(peer.compactPose ? encodePose(patch) : patch);
  }
  peer.pendingMoves.clear();
}

/**
 * @param {import('../play/types.js').BroadcastRoom} room
 * @param {import('../play/types.js').PoseMessage | import('../play/types.js').WorldMessage | Record<string, unknown>} msg
 * @param {string | null} [excludeId]
 * @param {import('../play/types.js').PoseMessage} [posePatch]
 */
export function broadcast(room, msg, excludeId = null, posePatch) {
  // Encode once per format, even in rooms with older clients.
  /** @type {unknown} */ let frame;
  /** @type {unknown} */ let patchFrame;
  /** @type {unknown} */ let compact;
  /** @type {unknown} */ let compactFrame;
  const pose = msg.type === 'player_state';
  const world = msg.type === 'world_tick' || msg.type === 'world_delta';
  const moving = posePatch && continuous(posePatch);
  for (const peer of room.players.values()) {
    if (peer.id === excludeId) continue;
    if (moving && peer.poseDelta && peer.socket.writableNeedDrain) {
      deferMovement(peer, posePatch);
      continue;
    }
    if (moving && peer.poseBatch && room.players.size >= 12 && !peer.pendingMoves?.size) {
      compact ??= encodePose(posePatch);
      if (Array.isArray(compact)) {
        enqueue(room, peer, /** @type {import('../play/types.js').PoseTuple} */(compact));
        continue;
      }
    }
    // World ticks have their own independent baseline. They never include
    // player poses and must keep all changes to the room and its logs.
    if (!world && (peer.poseQueue || peer.pendingMoves?.size)) flushMovement(peer);
    if (pose && peer.compactPose) {
      compact ??= encodePose(posePatch ?? /** @type {import('../play/types.js').PoseMessage} */(msg));
      compactFrame = peer.send(compact, compactFrame);
    } else if (world && peer.compactWorld) {
      compact ??= encodeWorld(/** @type {import('../play/types.js').WorldMessage} */(msg));
      compactFrame = peer.send(compact, compactFrame);
    } else if (posePatch && peer.poseDelta) patchFrame = peer.send(posePatch, patchFrame);
    else frame = peer.send(msg, frame);
  }
}

import {encodePose} from '../play/pose-wire.js';
import {encodeWorld} from '../play/world-wire.js';

// Only fold absolute, continuous fields. Unknown fields, seat changes,
// actions, appearance changes and full keyframes
// retain their order. Upstream simulation always gets every original pose.
const movement = new Set(['x','y','yaw','pitch','speed','skateSpeed','skateYaw','riderYaw',
  'carve','toolTime','toolIdle','petPose']);

function deferMovement(peer, patch) {
  for (const key in patch.state) if (!movement.has(key)) return false;
  // No per-packet timers or buffers for healthy players. One slow receiver
  // can have at most one outstanding patch per other player.
  if (!peer.pendingMoves) {
    peer.pendingMoves = new Map();
    peer.socket.once('drain', () => {
      flushMovement(peer);
      peer.pendingMoves = null;
    });
  }
  const previous = peer.pendingMoves.get(patch.id);
  if (previous) {
    previous.at = patch.at;
    Object.assign(previous.state, patch.state);
  } else {
    peer.pendingMoves.set(patch.id, {...patch,state:{...patch.state}});
  }
  return true;
}

export function flushMovement(peer) {
  if (!peer.pendingMoves?.size) return;
  for (const patch of peer.pendingMoves.values()) {
    peer.send(peer.compactPose ? encodePose(patch) : patch);
  }
  peer.pendingMoves.clear();
}

export function broadcast(room, msg, excludeId = null, posePatch) {
  // Encode once per format, even in rooms with older clients.
  let frame, patchFrame, compact, compactFrame;
  const pose = msg.type === 'player_state';
  const world = msg.type === 'world_tick' || msg.type === 'world_delta';
  for (const peer of room.players.values()) {
    if (peer.id === excludeId) continue;
    if (posePatch && peer.poseDelta && peer.socket.writableNeedDrain && deferMovement(peer, posePatch)) continue;
    // World ticks have their own independent baseline. They never include
    // player poses and must keep all changes to the room and its logs.
    if (!world && peer.pendingMoves?.size) flushMovement(peer);
    if (pose && peer.compactPose) {
      compact ??= encodePose(posePatch ?? msg);
      compactFrame = peer.send(compact, compactFrame);
    } else if (world && peer.compactWorld) {
      compact ??= encodeWorld(msg);
      compactFrame = peer.send(compact, compactFrame);
    } else if (posePatch && peer.poseDelta) patchFrame = peer.send(posePatch, patchFrame);
    else frame = peer.send(msg, frame);
  }
}

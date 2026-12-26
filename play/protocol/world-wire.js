// Negotiated separately from player poses. A world sample must stand alone:
// a late join, a new driver or a full refresh needs no prior delta dictionary.
import {maxLogBatch,packBear} from './world-sync.js';

export const worldVersion=1;
const resting=packBear({});
// These keys can be absent from the named JSON. Keep null distinct from
// absence, especially when a bear leaves a chase or finishes a hit.
delete resting.targetId;
delete resting.followUp;
delete resting.logHitBy;

/**
 * @param {import('../types.js').WorldBear} bear
 * @returns {Partial<import('../types.js').WorldBear>}
 */
function changes(bear){
  /** @type {Partial<import('../types.js').WorldBear>} */
  const fields={};
  for(const key in bear)if(bear[key]!==resting[key])fields[key]=bear[key];
  return fields;
}

const logFields=['netId','kind','basePrice','multiplier','radius','x','y','height',
  'rotation','falling','inFlight','carrierId'];

// Keep the original absolute precision and reliable ownership events. The
// tuple only removes repeated property names from a stack of moving logs.
/**
 * @param {import('../types.js').WorldLog} log
 * @returns {import('../types.js').WorldLog | import('../types.js').WorldLogTuple}
 */
function tuple(log){
  const values=[];
  for(const field of logFields){
    if(log[field]===undefined)return log;
    values.push(log[field]);
  }
  return Object.keys(log).length===values.length?/** @type {import('../types.js').WorldLogTuple} */(values):log;
}

/**
 * @param {import('../types.js').WorldMessage} msg
 * @returns {import('../types.js').WorldWireMessage}
 */
export function encodeWorld(msg){
  return {...msg,wire:worldVersion,logs:msg.logs.map(tuple),bears:msg.bears.map(changes)};
}

/**
 * @param {import('../types.js').WorldWireMessage} msg
 * @returns {import('../types.js').WorldMessage | undefined}
 */
export function decodeWorld(msg){
  if(msg.type!=='world_delta'&&msg.type!=='world_tick')return;
  if(msg.wire!==worldVersion||!Array.isArray(msg.logs)||!Array.isArray(msg.bears))return;
  const {wire,...decoded}=msg;
  /** @type {import('../types.js').WorldLog[]} */
  const logs=[];
  for(const pose of msg.logs){
    if(!Array.isArray(pose)){
      if(!pose||typeof pose.netId!=='string')return;
      logs.push(pose);
      continue;
    }
    if(pose.length!==logFields.length)return;
    /** @type {Record<string, unknown>} */
    const log={};
    for(let i=0;i<pose.length;i++)log[logFields[i]]=pose[i];
    logs.push(/** @type {import('../types.js').WorldLog} */(log));
  }
  /** @type {import('../types.js').WorldBear[]} */
  const bears=[];
  for(const state of msg.bears){
    if(!state||typeof state!=='object'||Array.isArray(state))return;
    bears.push({...resting,...state});
  }
  return {...decoded,logs,bears};
}

/**
 * @param {import('../types.js').OwnerPoseInput} entry
 * @returns {import('../types.js').OwnerLogPose}
 */
export function ownerPose({netId,x,y,height,rotation,load,loose}){
  // Preserve the stable ID for per-log routing and packet inspection.
  return {logId:netId,pose:[x,y,height,rotation,load,loose]};
}

// Decode shape only. The room still validates the sender, load state,
// rotation, position and ownership of each item before moving a body.
/**
 * @param {{type?:string,wire?:number,logs?:unknown}} msg
 * @returns {import('../types.js').LogBatchMessage | undefined}
 */
export function decodeBatch(msg){
  if(msg.type!=='log_batch'||msg.wire!==worldVersion||!Array.isArray(msg.logs)||msg.logs.length>maxLogBatch)return;
  /** @type {import('../types.js').LogBatchRow[]} */
  const logs=[];
  for(const row of msg.logs){
    if(typeof row?.logId!=='string'||!Array.isArray(row.pose)||row.pose.length!==6)return;
    const [x,y,height,rotation,load,loose]=row.pose;
    logs.push({logId:row.logId,x,y,height,rotation,load,loose});
  }
  return {type:'log_batch',logs};
}

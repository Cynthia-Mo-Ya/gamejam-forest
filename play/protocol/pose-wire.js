// Versioned, lossless JSON on the existing ordered socket. Only negotiate this
// with peers which also support full baselines and explicit nulls in patches.
// The room owns the last field. A client never supplies the passenger slot.
export const poseVersion=1;
const names=[
  'x','y','yaw','pitch','air','vertical','speed','hp','paused','defeat','rescue',
  'jumpVelocity','onBed','onRock','trick','flip','carve','impacts','swingId',
  'previousPunch','swingPoint','toolTime','toolIdle','approach','heldTree','stopCut',
  'stroke','reaction','bearRecoil','playerGuard','rideHome','mapOpen','riderYaw',
  'skating','skateSpeed','skateYaw','driving','loaded','running','axe','pet',
  'deliveryChase','deliveryPace','petPose','petWork','jeans','swing','swingTool',
  'swingDuration','punchSide','snapTime','repelSkill','repelTime','repelYaw',
  'shakeTime','clampReach','springReach','gasLeft','dodge','dodgeYaw','carryingKind',
  'throwTime','carryingRadius','face','strap','truck','skateboard','passenger'
];
const indices=new Map(names.map((name,i)=>[name,i]));
/** @type {Record<string, string[]>} */
const tuples={
  truck:['ride','x','y','yaw','speed','tailgate','bend','lean'],
  petPose:['x','y','yaw','speed'],
  petWork:['id','index','elapsed'],
  rideHome:['elapsed','progress']
};

// [full or patch, precise capture time, sender (0 on uplink), ...values].
// Fall back to the named form for new fields, partial legacy keyframes and
// alternate nested shapes. Never silently truncate a gameplay change.
/**
 * @param {import('../types.js').PoseMessage} message
 * @returns {import('../types.js').PoseMessage | import('../types.js').PoseTuple}
 */
export function encodePose(message){
  const {id=0,state,at,type}=message;
  const patch=type==='state_delta'||type==='player_state_delta';
  /** @type {import('../types.js').PoseTuple} */
  const frame=[patch?1:0,at,id];
  const size=id?names.length:names.length-1;
  let count=0;
  for(const name in state){
    const i=indices.get(name);
    if(i===undefined||i>=size||state[name]===undefined)return message;
    let value=state[name];
    const fields=tuples[name];
    if(fields&&value!==null){
      const obj=/** @type {Record<string, unknown>|null} */(value);
      if(!obj||Object.keys(obj).length!==fields.length||fields.some(k=>obj[k]===undefined))return message;
      value=fields.map(k=>obj[k]);
    }
    if(patch)frame.push(i,value);
    else frame[3+i]=value;
    count++;
  }
  return patch||count===size?frame:message;
}

/**
 * @param {import('../types.js').PoseTuple} frame
 * @param {boolean} downstream
 * @returns {import('../types.js').PoseMessage | undefined}
 */
export function decodePose(frame,downstream){
  const [patch,at,id]=frame;
  if((patch!==0&&patch!==1)||!Number.isFinite(at)||
    (downstream?typeof id!=='string':id!==0))return;
  const size=downstream?names.length:names.length-1;
  const length=frame.length-3;
  if(patch?length%2||length>size*2:length!==size)return;
  /** @type {import('../types.js').PoseState} */
  const state={};
  for(let offset=3;offset<frame.length;offset++){
    const index=patch?/** @type {number} */(frame[offset++]):offset-3;
    if(!Number.isInteger(index)||index<0||index>=size)return;
    const key=names[index];
    if(patch&&Object.hasOwn(state,key))return;
    const value=frame[offset],fields=tuples[key];
    if(fields&&value!==null){
      if(!Array.isArray(value)||value.length!==fields.length)return;
      /** @type {Record<string, unknown>} */
      const obj={};
      state[key]=obj;
      for(let i=0;i<fields.length;i++)obj[fields[i]]=value[i];
    }else state[key]=value;
  }
  return downstream?{type:patch?'player_state_delta':'player_state',id:/** @type {string} */(id),at,state}
    :{type:patch?'state_delta':'state',at,state};
}

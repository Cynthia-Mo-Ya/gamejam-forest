import {glove} from './snap.js';

// Asset ids are stable even though electric (7) was added after gas (4).
export const damageByTool=[1,3,9,15,32,52,65,20];
export const noiseByTool=[1,.85,1,.70,1.25,1.10,1.10,1];
// Time in seconds, blade contact as a fraction of the stroke, and
// working distance from the bark in metres. Ids follow the tool assets.
export const lockRange=5.5;
export const canFell=tree=>!!tree&&!tree.cut&&!tree.protected;
export const treeDurability=tree=>tree.wood.name+" · 耐久 "+(tree.wood.hp-tree.hits)+"/"+tree.wood.hp;
export const strokes={
  2:{duration:.44,contact:.43,reach:.86},
  3:{saw:true,duration:.42,contact:.39,reach:.87},
  7:{saw:true,duration:.38,contact:.41,reach:.96},
  4:{saw:true,duration:.42,contact:.41,reach:1.02},
  5:{duration:.35,contact:.42,reach:.82},
  6:{duration:.36,contact:.43,reach:.72}
};
export const isSaw=level=>!!strokes[level]?.saw;
export const sawHoldTime=.16,sawReleaseTime=.15;
// Shared by the tree mesh, fixed stump and free rigid body.
export const stumpHeight=tree=>.36+.045*Math.sin((tree.index??0)*13);
export const stumpTop=tree=>stumpHeight(tree)+(tree.rootOffset??0);
export const timber={
  birch:{name:"白桦",value:10,noise:.36,hp:50,radius:.235},
  oak:{name:"橡树",value:16,noise:.44,hp:100,radius:.272},
  pine:{name:"云杉",value:24,noise:.52,hp:160,radius:.302},
  maple:{name:"红枫",value:36,noise:.69,hp:250,radius:.28}
};

// The prediction and the actual strike share durability, bonuses and noise.
export const yellowLine=.6,redLine=.8,quietDelay=1.05,cooling=.30;
export function noiseWarning({noise,chase}){
  if(noise>=redLine)return chase?"红区！停手躲熊":"已进红区，停手降噪";
  if(noise>=yellowLine)return chase?"黄区！停手躲熊":"黄区可能惊熊，停手降噪";
  return "";
}

// One roll per noisy spell. Waiting in yellow or running a saw at a higher
// frame rate cannot create additional rolls.
export function alarmThreshold(random){
  const roll=random();
  return roll<.2?yellowLine+(redLine-yellowLine)*roll/.2:redLine+(.97-redLine)*(roll-.2)/.8;
}
// A new click can shorten recovery. Holding keeps the normal cycle, and
// blades must still reach their original contact frame before another cut.
const tools=[
  ['空手','出拳',.10],['剪刀','合剪',.12],['短柄斧','劈砍',.28],['手锯','推拉'],
  ['油锯','连锯'],['机械臂','冲压',.22],[glove.name,'出拳',.23],['电锯','连锯']
].map(([name,action,tapInterval],id)=>({name,action,tapInterval,cycle:strokes[id]?.duration??.23}));
export const equipped=s=>tools[s.axe]??tools[0];
// Store order covers every authored tool id, including the free initial hand.
export const catalog=[
  ['空手','工具忘带了？拳头还在，慢慢捶吧。',0,0],
  ['剪刀','给树修刘海，咔嚓咔嚓，动静小。',30,1],
  ['短柄斧','告别修刘海，抡圆了直接给树剃光头。',140,2],
  ['手锯','按住来回拉，锯得起劲，熊还在打呼噜。',270,3],
  ['电锯','按住别松手，锯子干活，你负责扶稳。',460,7],
  ['油锯','下嘴快，嗓门大，隔壁的熊都听见了。',660,4],
  ['机械臂','铁拳落下，白桦当场躺平。',950,5],
  [glove.name,'打个响指，附近的树集体请病假。',1450,glove.level]
];
export function nextHit(s,tree,petDamage){
  // A pet's own contact uses its own damage, even while the player is
  // operating a different tool on a second tree.
  const power=petDamage??(damageByTool[s.axe]+(s.pet==='beaver'?1:0));
  const left=tree.wood.hp-tree.hits,damage=Math.min(left,power);
  const sameTree=s.petWork?.index===tree.index&&s.petWork?.id==='Maodie';
  const quiet=s.pet==='cat'?.52:sameTree?.75:1;
  const factor=petDamage==null?noiseByTool[s.axe]:1;
  const noise=tree.wood.noise*3*damage/tree.wood.hp*quiet*factor;
  return {treeIndex:tree.index,hits:tree.hits+damage,remaining:power?Math.ceil(left/power):0,
    level:Math.min(1,s.noise+noise),noise};
}

// Prepare at most one tree per update. The solver and the renderer run at
// different rates, so each advances independently through the same selection.
// Call after processing contact so the final update can still use the buffers.
export function fellingPreview(prepare,clear){
  let current=null,cursor=0;
  return state=>{
    const snap=state?.pendingSnap,stroke=state?.stroke;
    const action=snap??(stroke&&!stroke.landed?stroke:null);
    if(current!==action){
      if(cursor)clear();
      current=action;cursor=0;
    }
    if(!action)return;
    if(snap){
      while(cursor<snap.length&&!canFell(snap[cursor]))cursor++;
      if(cursor<snap.length)prepare(snap[cursor++]);
    }else if(!cursor){
      const tree=state.trees[stroke.treeIndex];
      if(canFell(tree)&&nextHit(state,tree).hits>=tree.wood.hp){
        cursor++;
        prepare(tree);
      }
    }
  };
}

// Merge one confirmed contact into the bark, including simultaneous strikes.
export function addMark(tree,mark,damage){
  if(!mark)return;
  const {x,y,z}=mark;
  const previous=tree.marks.findIndex(p=>Math.hypot(p.x-x,p.y-y,p.z-z)<.055);
  const prior=previous<0?0:tree.marks.splice(previous,1)[0].damage;
  tree.marks.push({x,y,z,damage:damage+prior});
  if(tree.marks.length>12)tree.marks.shift();
}

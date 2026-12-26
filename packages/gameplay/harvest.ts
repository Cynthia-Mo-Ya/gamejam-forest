import {toolsById, strokes, type Timber} from './catalog.ts';
export {timber, catalog, strokes} from './catalog.ts';

type Trunk = {cut?: boolean; protected?: boolean; index?: number; rootOffset?: number};
type Target = Trunk & {index: number; wood: Timber; hits: number};
type Swing = {axe: number; noise: number; pet?: string; petWork?: {index: number; id: string|number}|null};
type Mark = {x: number; y: number; z: number};

export const damageByTool=toolsById.map(t=>t.damage);
export const noiseByTool=toolsById.map(t=>t.noise);
// Time in seconds, blade contact as a fraction of the stroke, and
// working distance from the bark in metres. Ids follow the tool assets.
export const lockRange=5.5;
export const canFell=(tree?: Trunk | null)=>!!tree&&!tree.cut&&!tree.protected;
export const treeDurability=(tree: Target)=>tree.wood.name+" · 耐久 "+(tree.wood.hp-tree.hits)+"/"+tree.wood.hp;
export const isSaw=(level: number)=>!!strokes[level]?.saw;
export const sawHoldTime=.16,sawReleaseTime=.15;
// Shared by the tree mesh, fixed stump and free rigid body.
export const stumpHeight=(tree: Trunk)=>.36+.045*Math.sin((tree.index??0)*13);
export const stumpTop=(tree: Trunk)=>stumpHeight(tree)+(tree.rootOffset??0);
// The prediction and the actual strike share durability, bonuses and noise.
export const yellowLine=.6,redLine=.8,quietDelay=1.05,cooling=.30;
export function noiseWarning({noise,chase}: {noise: number; chase?: boolean}){
  if(noise>=redLine)return chase?"红区！停手躲熊":"已进红区，停手降噪";
  if(noise>=yellowLine)return chase?"黄区！停手躲熊":"黄区可能惊熊，停手降噪";
  return "";
}

// One roll per noisy spell. Waiting in yellow or running a saw at a higher
// frame rate cannot create additional rolls.
export function alarmThreshold(random: () => number){
  const roll=random();
  return roll<.2?yellowLine+(redLine-yellowLine)*roll/.2:redLine+(.97-redLine)*(roll-.2)/.8;
}
// A new click can shorten recovery. Holding keeps the normal cycle, and
// blades must still reach their original contact frame before another cut.
const tools=toolsById.map(({name,action,tapInterval,stroke})=>({
  name,action,tapInterval,cycle:stroke?.duration??.23
}));
export const equipped=(s: {axe: number})=>tools[s.axe]??tools[0];

export function nextHit(s: Swing,tree: Target,petDamage?: number){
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
export type PreviewState<T>=Swing & {trees:T[];pendingSnap?:T[]|null;stroke?:{landed:boolean;treeIndex:number}|null};
export function fellingPreview<T extends Target>(prepare: (tree: T) => void, clear: () => void){
  let current: object | null=null,cursor=0;
  return (state:PreviewState<T>|null)=>{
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
    }else if(state&&stroke&&!cursor){
      const tree=state.trees[stroke.treeIndex];
      if(canFell(tree)&&nextHit(state,tree).hits>=tree.wood.hp){
        cursor++;
        prepare(tree);
      }
    }
  };
}

// Merge one confirmed contact into the bark, including simultaneous strikes.
export function addMark(tree: {marks: (Mark & {damage:number})[]},mark: Mark | null,damage: number){
  if(!mark)return;
  const {x,y,z}=mark;
  const previous=tree.marks.findIndex(p=>Math.hypot(p.x-x,p.y-y,p.z-z)<.055);
  const prior=previous<0?0:tree.marks.splice(previous,1)[0].damage;
  tree.marks.push({x,y,z,damage:damage+prior});
  if(tree.marks.length>12)tree.marks.shift();
}

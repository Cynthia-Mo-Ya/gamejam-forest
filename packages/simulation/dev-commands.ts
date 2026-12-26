import type {Point} from '../core/math.ts';
import {canFell} from '../gameplay/harvest.ts';
import {maxHp} from '../gameplay/health.ts';

import type {Offer,Inventory} from '../gameplay/market.ts';
interface Sandbox {
  state: {
    passenger: unknown; driving: boolean; rideHome: unknown; carrying: unknown;
    defeat: unknown; rescue: unknown; reaction: unknown;
    skating: boolean; skateboard: Point | null;
    hp: number; regenWait?: number | null; devInvincible?: boolean;
    snapCooldown: number; dodgeReady: number; denimReady: number;
    axe: number; jeans: number; pet: string; petWork?: unknown;
    offers: Offer[];
    owned: Inventory;
  };
  layout: {nodes?: Record<string, Point>};
  canWalk(x: number, y: number): boolean;
  homeReset(why: string): void;
}

export function teleport(sim: Sandbox, node: Point) {
  const s=sim.state;
  if (s.passenger || s.driving || s.rideHome || s.carrying || s.defeat || s.rescue || s.reaction) return false;
  // A named marker may be inside a trunk or wall. Pick the first open place.
  for (let r=0; r<=8; r+=.5) for (let i=0; i<16; i++) {
    const x=node.x+r*Math.cos(i*Math.PI/8), y=node.y+r*Math.sin(i*Math.PI/8);
    if (!sim.canWalk(x,y)) continue;
    Object.assign(s,{x,y,air:0,vertical:0,skateSpeed:0,onBed:false,onRock:false,lockedTree:-1,
      approach:null,stroke:null,petWork:null,sawHold:null,heldTree:-1,autoMoving:false});
    if (s.skating && s.skateboard) Object.assign(s.skateboard,{x,y});
    return true;
  }
  return false;
}

// Shared by the development menu and a development room only. Resolve names
// against the server's catalog and map, including for an optimistic preview.
export function editPlayer(sim: Sandbox, action: string, value?: unknown): boolean {
  const s=sim.state;
  switch (action) {
    case 'teleport': {
      const {nodes}=sim.layout;
      return !!nodes && typeof value==='string' && Object.hasOwn(nodes,value) && teleport(sim,nodes[value]);
    }
    case 'guard':
      if (typeof value!=='boolean') return false;
      s.devInvincible=value;
      return true;
    case 'heal':
      if (s.defeat) sim.homeReset('已回木屋复活');
      s.hp=maxHp;
      s.regenWait=null;
      return true;
    case 'cooldown':
      s.snapCooldown=s.dodgeReady=s.denimReady=0;
      return true;
    case 'unlock':
      for (const {shop,id} of s.offers) if (!s.owned[shop].includes(id)) s.owned[shop].push(id);
      return true;
    case 'axe':
    case 'jeans':
    case 'pet': {
      const shop=action==='axe'?'L':action==='jeans'?'I':'Y';
      const empty=action==='pet'?'':0;
      if (typeof value!==typeof empty) return false;
      if (value!==empty) {
        const offer=s.offers.find(item=>item.shop===shop && item.id===value);
        if (!offer) return false;
        if (!s.owned[shop].includes(offer.id)) s.owned[shop].push(offer.id);
      }
      if (action==='pet') s.petWork=null;
      Object.assign(s,{[action]:value});
      return true;
    }
    default:
      return false;
  }
}

export interface DevChange {action:string; value?:string|number|boolean; index?:number}
export interface EditableTree extends Point {
  index:number;
  cut:boolean;
  protected?:boolean;
  hits:number;
  wood:{hp:number; name:string};
  marks:unknown[];
}
export type LocalSandbox=Sandbox & {
  state:Point & {coins:number; lockedTree:number; trees:EditableTree[]};
  treeHealth(tree:EditableTree):void;
};

// Local changes have one implementation, regardless of which thread owns
// the simulation. A browser view never decides tree durability for a room.
export function editLocal(sim:LocalSandbox,{action,value,index}:DevChange):boolean{
  if(action==='coins'){
    if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>999999)return false;
    sim.state.coins=value;
    return true;
  }
  if(action==='tree'){
    const tree=index===undefined?undefined:sim.state.trees[index];
    if(!tree||!canFell(tree)||typeof value!=='number'||!Number.isInteger(value)||value<1||value>tree.wood.hp)return false;
    tree.hits=tree.wood.hp-value;
    tree.marks.length=0;
    sim.treeHealth(tree);
    return true;
  }
  return editPlayer(sim,action,value);
}

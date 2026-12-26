import type {Context} from './context.ts';
import type {Point} from '../core/math.ts';
import type {createTown} from './sim-town.ts';
import type {cabinMirror} from '../gameplay/cabin-mirror.ts';
import type {Destination} from './state.ts';
import {near,d2} from '../core/math.ts';
import {canFell,treeDurability,nextHit} from '../gameplay/harvest.ts';
import {lookAtStock,verb} from '../gameplay/market.ts';
import {nearLift} from '../gameplay/commute.ts';
import {createHints} from './hints.ts';
import {rides} from '../gameplay/fleet.ts';
import {findPassengerSeat,passengerStopped} from '../gameplay/passenger.ts';
import {facingMirror} from '../gameplay/cabin-mirror.ts';
import {canStakeAll} from '../gameplay/casino.ts';

export function createTargeting({layout,state,nodes,trees,roads,learned,collision}:Context,
  harvest:Context['harvest'],combat:Context['combat'],town:ReturnType<typeof createTown>,
  table:Context['table'],mirror:ReturnType<typeof cabinMirror>){
  const {obstructed,nearTruck:atTruck}=collision;
  const starterTrees=trees.filter(tree=>tree.grove==="A");
  const east=Math.max(...(layout.river_axis??[[131]]).map(p=>p[0]))+7;
  const lesson=createHints({layout,learned,table,nearDisplay:town.nearDisplay,atTruck,scissors:town.scissors,near});

  return function updateTarget(){
    if(state.passenger){
      const s=state;
      s.action=s.boardAction="下车";
      s.shop=s.tradeAction=s.woodAction=s.cableAction="";
      s.target=s.prediction=s.offer=null;
      s.atMirror=s.canCut=false;
      s.hint=(s.ride===3?"后座":"副驾")+" · "+(passengerStopped(s.passengerTruck)?"F 下车":"停稳后按 F 下车");
      return;
    }
    const s=state,tree=harvest.focus();
    const loaded=!!(s.carrying||s.cargo.length),atMill=nodes.T&&near(s,nodes.T,6.2);
    const deliverable=s.carrying||s.cargo.length&&s.truck&&nodes.T&&near(s.truck,nodes.T,6.2);
    const drop=!s.carrying&&!s.driving&&town.reachableLog(),shop=town.shopAtPlayer()??'';
    const loose=(!tree||s.tutorial)&&!s.driving&&harvest.nearest(s.drops,24);
    const boardable=town.nearestTruck();
    const driver=findPassengerSeat(s,state.remotePeers,obstructed);
    const nearbyBoard=!s.skating&&!s.driving&&town.nearBoard();
    s.boardAction=driver?"搭车":s.skating?(s.onBed||s.onRock?"":"下板"):s.driving?"下车":nearbyBoard?"上板":boardable?"上车":"";
    const go=(pos:Point|null|undefined,label:string,stage:number,key=stage+':'+label)=>{
      if(!pos){s.target=null;return}
      // A route is semantic, not a fresh nearest-object query every frame.
      // Keep its object while its coordinates update (for a parked board or
      // truck), so looking aside cannot make the dotted line hop.
      const target:Destination=s.target?.key===key?s.target:{key,x:pos.x,y:pos.y,label,stage};
      Object.assign(target,{x:pos.x,y:pos.y,label,stage});
      s.target=target;
      if(pos===nodes.L)target.scissors=town.suggestScissors();
    };
    s.cableAction=nearLift(layout,s)?"回家":"";
    if(s.cableAction)go(nodes.O,"山顶双缆站",6);
    else if(s.driving&&!roads.safe(s)&&(s.chase||s.x>nodes.Q?.x)&&!loaded)go(nodes.T,"山腰收木场",4);
    else if(atMill&&deliverable||s.driving&&s.cargo.length)
      go(nodes.T,"山腰收木场",4);
    else if(shop==="Z"&&s.x>=nodes.Z.x)go(nodes.Z,nodes.Z.name,5);
    else if(s.carrying&&s.onBed)go((s.displayId!=null?s.displayBeds[s.displayId]:null)??s.truck,"摆好木头再放下",2);
    else if(s.carrying&&!s.skating&&!s.deliveryChase&&s.skateboard&&(!nodes.T||d2(s,s.skateboard)<d2(s,nodes.T))){
      go(nearbyBoard||s.skateboard,s.boardAction==="上板"?"扛木上板":"扛木去找滑板",3,'carry-board');
      if(s.target)s.target.board=true;
    }else if(s.carrying)go(nodes.T,!s.skating?"送到收木场":s.x<east?"踩滑板送到收木场":"滑到山腰收木场",3);
    else if(s.cargo.length)go(s.truck,"上车运木",3);
    else if(drop)go(drop,"抬起原木",2);
    else if(loose&&!shop)go(loose,"靠近原木",2);
    else if(shop)go(nodes[shop],nodes[shop].name,5);
    else if(atMill&&town.suggestScissors())go(nodes.L,"工具铺",5);
    else if(atMill&&town.needsScissors())go(harvest.nearestTree()??nodes.H,"回林里砍树",1);
    else if(roads.safe(s)){
      const store=roads.stores(s);
      if(nodes.O&&(s.lastShop==="Z"||near(s,nodes.O,24)))go(nodes.O,"山顶双缆站",6);
      else if(store)go(store.destination,store.destination.name??'商店',5);
    }else if(s.truck&&!s.driving&&s.x>east)go(s.truck,"返回停车处",3);
    else{
      const key=s.target?.key;
      const pinned=s.tutorial&&key?.startsWith('tree:')?trees[Number(key.slice(5))]:undefined;
      const t=canFell(pinned)?pinned:tree||(s.x<=42&&harvest.nearest(starterTrees,999,canFell))||harvest.nearestTree();
      if(t)go(t,tree?treeDurability(tree):s.axe?"砍一棵树":"空手捶倒一棵树",1,'tree:'+t.index);
      else go(nodes.H,"回木屋",6);
    }
    s.woodAction=drop?"抬起":s.carrying?"放下":"";
    s.shop=shop||"";
    if(shop)s.lastShop=shop;
    s.offer=lookAtStock(s,shop,s.offers);
    const intent=verb(s,s.offer);
    s.tradeAction=atMill&&deliverable?"交货":intent==="已装备"?"":intent;
    if(shop==="Z"){
      const {logs,mine,by,bet,round,near,settling}=s.roulette;
      s.tradeAction="";
      if(near&&!round?.rolling){
        if(drop&&logs.includes(drop))s.woodAction="取回";
        if(!s.carrying&&!settling&&(!s.serverWorld||by===s.playerId)&&canStakeAll(mine??logs,bet))s.tradeAction="转动";
      }
    }
    s.atMirror=facingMirror(s,mirror);
    if(s.atMirror)s.tradeAction="换装";
    s.rescueTarget=combat.rescueTarget(s.rescueTargets);
    if(s.rescueTarget?.ready)s.tradeAction="救援";
    s.action=s.tradeAction||s.woodAction||s.boardAction||"";
    s.canCut=!!tree&&!s.driving&&!s.carrying&&!s.snapTime;
    s.prediction=s.canCut&&tree?nextHit(s,tree):null;
    s.leftHome=learned.has("walk");
    const otherTruck=boardable&&'id' in boardable?boardable.target?.truck:null;
    s.hint=driver?.target.truck?"F 搭车 · "+rides[driver.target.truck.ride].name+(driver.target.truck.ride===3?"后座":"副驾"):
      otherTruck&&!nearbyBoard?"F 上车 · "+rides[otherTruck.ride].name:
      s.atMirror?"E 换装 · 打开表情屋":lesson(s,tree,shop,roads.safe(s),east);
    if(!driver&&!s.chase&&!shop&&!s.driving&&!s.carrying&&!s.approach&&s.canCut&&tree&&!s.stroke&&
      (s.pet==="Naiwa"||s.pet==="Raccoon"&&tree.hits>=tree.wood.hp/2)&&!s.petWork){
      s.hint+=(s.hint?" · ":"")+"P 派工";
    }
  }

}

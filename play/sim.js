import { sellLog, vehicleHandling, stepHive } from "../scene/logic/timber.mjs";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (a, b, r) => d2(a, b) <= r;
const point = (n) => ({ x: n.x, y: n.y });
const HIVE_HOSTS = [15, 19, 88, 92, 201, 244];

/** A deliberately small, renderer-agnostic first playable simulation. */
export function createSim(layout) {
  const nodes = layout.nodes ?? {};
  const home = { x: 22, y: 95 };
  const trees = (layout.trees ?? []).map((tree, index) => ({ ...tree, index, cut: false, hits: 0 }));
  const bears = (layout.bears ?? []).map(bear => ({ ...bear, homeX: bear.x, homeY: bear.y, yaw: 0, chasing: false, stun: 0, lost: 0, walking: false }));
  // Keep the attack points on the six branches authored in scene/src/hives.py.
  const bees = HIVE_HOSTS.filter(index => trees[index]).map(index => {
    const diagonal = [15,19,88].includes(index);
    const x = trees[index].x + (diagonal ? 1.0605 : 0);
    const y = trees[index].y + (diagonal ? 1.0605 : 1.5);
    return {index,x,y,home:[x,y,0],active:false,cooldown:0,swarm:{mode:"home"}};
  });
  let now = 0;
  const disturb = (bee,id) => {
    bee.swarm = stepHive(bee.swarm,{type:"attack",target:"hive",attacker:{id},now},{hivePosition:bee.home});
    bee.active = true;
  };
  const resting = bee => !bee.active && !bee.cooldown && !trees[bee.index].cut;
  const state = {
    x: home.x, y: home.y, yaw: 0, pitch: 0, coins: 0, hp: 3, tickets: 0,
    axe: 1, jeans: 1, pet: "", ride: 5, belt: 0, shop: "", driving: false, engineAlert: false,
    truck: { x: 39, y: 84, yaw: 0, speed: 0 }, cargo: [], capacity: 3,
    carrying: null, trees, bears, bees, drops: [], chase: false, noise: 0,
    target: { x: nodes.E?.x ?? 42, y: nodes.E?.y ?? 82, label: "沿路去白桦林" },
    action: "", hint: "去白桦林 · 靠近树干按 E 三次", toast: "从木屋出发", swing: 0,
  };
  let toastTime = 0, actCooldown = 0, attackCooldown = 0;

  const say = (text, seconds = 2.2) => { state.toast = text; toastTime = seconds; };
  const homeReset = (why = "被熊撞回家") => {
    if (state.carrying) state.drops.push({ x: state.x, y: state.y, ...state.carrying });
    state.carrying = null; state.driving = false; state.truck.speed = 0;
    state.x = home.x; state.y = home.y; state.yaw = state.pitch = state.noise = 0; state.hp = 3; state.chase = false;
    for (const bear of bears) { bear.chasing = false; bear.walking = true; }
    say(why);
  };
  const segmentDistance = (x, y, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy), 0, 1);
    return Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t));
  };
  const riverAxis = layout.river_axis ?? [[131, -6], [131, 134]];
  const crossing = (x, y, driving) => {
    const north = Math.abs(y - 51) <= 3;
    const middle = Math.abs(y - 72) <= 1.4 && !driving;
    const south = Math.abs(y - 101) <= 4;
    return north || middle || south;
  };
  const blocked = (x, y, ignoreTree = false) => {
    if (x < 1 || y < 1 || x > (layout.width ?? 192) - 1 || y > (layout.height ?? 128) - 1) return true;
    const river = riverAxis.slice(1).some((b, i) => segmentDistance(x, y, riverAxis[i], b) < 6.8) && !crossing(x, y, state.driving);
    if (river) return true;
    for (const [key, r] of Object.entries(layout.buildings_minxy_maxxy ?? {})) {
      if (key === "cabin" && !state.driving && ((x>14&&x<26&&y>89.7&&y<100.3) || (x>=26&&Math.abs(y-95)<.86))) continue;
      if (x > r[0] - .55 && x < r[2] + .55 && y > r[1] - .55 && y < r[3] + .55) return true;
    }
    return !ignoreTree && trees.some(tree => !tree.cut && Math.hypot(x - tree.x, y - tree.y) < .78);
  };
  const move = (entity, amount, yaw) => {
    const nx = entity.x + Math.cos(yaw) * amount;
    const ny = entity.y + Math.sin(yaw) * amount;
    if (!blocked(nx, ny, false)) { entity.x = nx; entity.y = ny; return true; }
    if (!state.driving) {
      if(!blocked(nx,entity.y)){entity.x=nx; return true}
      if(!blocked(entity.x,ny)){entity.y=ny; return true}
    }
    return false;
  };
  const blockedSight = (a, b) => trees.some(tree => !tree.cut && segmentDistance(tree.x, tree.y, [a.x, a.y], [b.x, b.y]) < .72);
  const surface = (x, y) => ({
    height: (x >= 60 && x <= 90 && y < 100 ? .75 : 0) + (x >= 99 && x <= 125 && y < 101 ? .45 : 0),
    hazard: (x >= 68 && x <= 84 && y >=94 && y < 99) || (x >= 111 && x <= 117 && y >= 97 && y < 101),
  });
  const nearest = (items, range, filter = () => true) => {
    let result = null, best = range;
    for (const item of items) if (filter(item) && d2(state, item) < best) { result = item; best = d2(state, item); }
    return result;
  };
  const cutTree = () => {
    if(state.driving||state.carrying||state.swing>.15)return;
    const tree = nearest(trees, 2.45, t => !t.cut && t.grove);
    const bee = nearest(bees, 2.25, resting);
    if (bee && (!tree || d2(state, bee) < d2(state, tree))) {
      state.swing = .32; disturb(bee,"player"); say("蜂窝被击中，蜜蜂只追你"); return;
    }
    if (!tree) { say("靠近树干再动手"); return; }
    state.swing = .32; tree.hits += state.axe + (state.pet === "beaver" ? 1 : 0);
    // Every chop emits sound. Red-maple/high-price timber reaches the alert
    // threshold sooner, while common birch remains the teaching-safe choice.
    const strikeNoise = (tree.grove === "C" ? .65 : tree.grove === "B" ? .46 : .32) * (state.pet === "cat" ? .52 : 1);
    state.noise = clamp(state.noise + strikeNoise, 0, 3);
    const alertAt = tree.grove === "C" ? .75 : tree.grove === "B" ? .95 : .9;
    if (state.noise >= alertAt) {
      const bear = nearest(bears, 80);
      if (bear) { bear.chasing = true; bear.lost = 0; bear.walking = false; state.chase = true; }
    }
    if (tree.hits < 3) { say(`砍树 ${tree.hits}/3`); return; }
    tree.cut = true;
    const log = { integrity: 100, basePrice: tree.grove === "C" ? 18 : tree.grove === "B" ? 14 : 10 };
    if (!state.carrying) state.carrying = log;
    else state.drops.push({ x: tree.x, y: tree.y, ...log });
    state.target = { x: nodes.T?.x ?? 154, y: nodes.T?.y ?? 72, label: "把木头送到收木场" };
    state.hint = "靠近车按 E 装车";
    say(state.carrying ? "扛起一根木头，快去装车或卖掉" : "木头掉在地上");
  };
  const attack = () => {
    const mode = state.jeans;
    const range = [0,3.1,2.7,4.5,6][mode];
    const targets = bears.filter(b => b.chasing && near(state,b,range)).sort((a,b) => d2(a,state)-d2(b,state));
    if (!targets.length) { cutTree(); return; }
    if (mode <= 2) targets.length = 1;
    for (const bear of targets) {
      const away = Math.atan2(bear.y-state.y,bear.x-state.x);
      const push = [0,4,.25,3.2,2][mode];
      bear.x += Math.cos(away)*push; bear.y += Math.sin(away)*push;
      bear.stun = [0,1.25,3.4,1.7,2.2][mode];
      bear.chasing = false; bear.walking = true;
    }
    state.chase = bears.some(b => b.chasing);
    say(["","把熊弹开了","夹住了熊，趁机快跑","回旋扫开周围的熊","臭气赶走了追兵"][mode]);
  };
  const sell = () => {
    if (state.cargo.length && (!nodes.T || d2(state.truck, nodes.T) > 6.2)) { say("把车开到收木场再卖车货"); return; }
    const logs = [...state.cargo];
    if (state.carrying) logs.push(state.carrying);
    if (state.chase) { say("先摆脱护林熊，才可交货"); return; }
    if (!logs.length) { say("没有木头可交货"); return; }
    const paid=logs.reduce((total, log) => total + sellLog(log.basePrice, log.integrity), 0);
    state.coins+=paid;state.trips=(state.trips||0)+1;
    state.cargo = []; state.carrying = null; state.tickets += 1;
    state.hint = "去工具铺升级，或回林里继续砍";
    say("整单交货  +"+paid+" 金币   +1 奖券");
  };
  const interact = () => {
    const truck = state.truck;
    const tree = nearest(trees, 2.45, t => !t.cut && t.grove);
    const hive = nearest(bees,2.25,resting);
    if ((tree || hive) && !near(state,truck,3) && !state.carrying && !state.driving) { cutTree(); return; }
    const drop = nearest(state.drops, 2.2);
    if (!state.driving && !state.carrying && drop) { state.carrying = { integrity: drop.integrity, basePrice: drop.basePrice }; state.drops.splice(state.drops.indexOf(drop), 1); say("夹住掉落木材"); return; }
    if (state.carrying && near(state, truck, 3.1) && state.cargo.length < state.capacity) { state.cargo.push(state.carrying); state.carrying = null; say("木头装上车了"); return; }
    if (nodes.T && near(state, nodes.T, 6.2) && (state.cargo.length || state.carrying)) { sell(); return; }
    for (const node of ["L", "Y", "I", "V", "Z"]) if (nodes[node] && near(state, nodes[node], 6.4)) {
      state.shop = node; say(`打开${nodes[node].name ?? node}`); return;
    }
    if (!state.driving && near(state, truck, 3.0)) {
      state.driving = true; state.engineAlert = true; state.yaw=truck.yaw;state.pitch=0; state.x = truck.x; state.y = truck.y;
      const bear = nearest(bears, 999); if (bear) { bear.chasing = true; bear.lost = 0; state.chase = true; }
      say("上车了，护林熊听见发动机"); return;
    }
    if (state.driving && Math.abs(state.truck.speed) < .4) { state.driving = false; for (const a of [1.57,-1.57,0,3.14]){
        const x=truck.x+2.3*Math.cos(a+truck.yaw),y=truck.y+2.3*Math.sin(a+truck.yaw);
        if(!blocked(x,y)){state.x=x;state.y=y;break}
      } say("下车了"); return; }
  };
  const updateTarget = () => {
    const t=nearest(trees,999,b=>!b.cut&&b.grove), loaded=state.carrying||state.cargo.length;
    const shop=['L','Y','I','V','Z'].find(k=>nodes[k]&&near(state,nodes[k],6.4));
    const nearby=near(state,state.truck,3.1), atMarket=nodes.T&&near(state,nodes.T,6.2);
    const go=(p,label)=>{if(p)state.target={x:p.x,y:p.y,label}};
    if(state.carrying)go(state.truck,'把木材装上车');
    else if(state.cargo.length&&!state.driving)go(state.truck,'出发运木');
    else if(loaded&&state.driving){
      if(state.x<136&&state.y>77)go(nodes.S,'南浅滩 · 减速过坡');
      else if(state.x<143&&state.y<=77)go(nodes.U,'走北货桥');
      else go(nodes.T,'收木场交货');
    }else if(state.trips&&state.x>137)go(nodes.H,'逛商店或回家');
    else if(t)go(t,'砍一棵树');
    const hive=nearest(bees,2.25,resting);
    state.action=state.carrying&&nearby&&state.cargo.length<state.capacity?'装车':atMarket&&loaded?'交货':
      shop?'进店':state.driving?'下车':nearby?'上车':nearest(state.drops,2.2)?'捡木':
      hive&&!state.carrying&&(!t||d2(state,hive)<d2(state,t))?'打蜂窝':
      t&&near(state,t,2.45)&&!state.carrying?'砍树':'交互';
    state.hint=state.chase?'熊来了！绕树躲藏或按空格弹开':
      state.action==='打蜂窝'?'打蜂窝会招蜂 · 把熊引来撞窝也行':
      state.action==='进店'?'E 进入'+nodes[shop].name:
      state.action==='交货'?'按 E 交货，领取金币和奖券':
      state.driving?'前进加速 · 左右转向 · 停车按 E 下车':
      state.carrying?'靠近车按 E 装车，也能直接扛到镇上':
      nearby?'按 E 上车 · 南浅滩和北桥通车':
      state.x>138?'靠近店门按 E 购买 · R 回木屋':
      state.x<27?'从前门出发，到林口找金色标记':'靠近树干按 E 砍树 · 空格弹熊';
  };
  const step = (dt, controls = {}) => {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, .12);
    if (controls.reset) homeReset("回到木屋");
    state.yaw += Number(controls.turn) || 0;
    state.pitch = clamp(state.pitch + (Number(controls.pitch) || 0), -.75, .75);
    if (state.driving) {
      const handling = vehicleHandling(state.cargo.length, Math.abs(state.truck.speed),{
        emptyTopSpeed:[0,6,8,10,9,13,15][state.ride], maxLoad: state.capacity,
      });
      if (!state.engineAlert) {
        const bear = nearest(bears, 999); if (bear) { bear.chasing = true; bear.lost = 0; state.chase = true; }
        state.engineAlert = true;
      }
      const throttle=clamp(Number(controls.forward)||0,-1,1);
      const desired=throttle*(throttle<0?4:handling.topSpeed);
      const brake=Math.abs(desired)<Math.abs(state.truck.speed)||state.truck.speed*desired<0;
      const limit=dt*(brake?15/(1+.18*state.cargo.length):handling.launch);
      state.truck.speed+=clamp(desired-state.truck.speed,-limit,limit);
      state.truck.yaw += (Number(controls.turn) || 0) * .7 + (Number(controls.right) || 0) * 1.45 * dt;
      state.yaw=state.truck.yaw; const old = { x: state.truck.x, y: state.truck.y };
      const rough = surface(state.truck.x, state.truck.y);
      const hitWall=!move(state.truck,state.truck.speed*dt,state.truck.yaw);
      const speed=Math.abs(state.truck.speed);
      if(hitWall)state.truck.speed*=-.1;
      if((hitWall&&speed>3||rough.hazard&&speed>5.2)&&state.cargo.length&&!(state.shock>0)){
        state.shock=1.6;
        const guarded=state.belt>0||state.pet==='raccoon';
        if(state.belt>0)state.belt--;
        for(const log of state.cargo)log.integrity=Math.max(0,log.integrity-(guarded?2:Math.round(speed*1.7)));
        if(speed>8&&!guarded){state.drops.push({...old,...state.cargo.pop()});say('冲击太大！停车捡回木头')}
        else say(guarded?'护住了木头':'颠簸损坏了木料，试试减速');
      }
      state.shock=Math.max(0,(state.shock||0)-dt);
      state.x = state.truck.x; state.y = state.truck.y;
    } else {
      const forward = Number(controls.forward) || 0, right = Number(controls.right) || 0;
      const mag = Math.hypot(forward, right);
      if (mag) { const angle = state.yaw + Math.atan2(right, forward); move(state, Math.min(1, mag) * (state.carrying ? 3.8 : 5) * dt, angle); }
    }
    if (controls.act && actCooldown <= 0) { interact(); actCooldown = .16; }
    if (controls.attack && attackCooldown <= 0) { attack(); attackCooldown = .18; }
    for (const bear of bears) {
      bear.stun = Math.max(0, bear.stun - dt);
      if (bear.chasing && !bear.stun) {
        const distance = d2(state, bear);
        bear.lost = distance > 19 || blockedSight(bear, state) ? bear.lost + dt : 0;
        if (bear.lost >= 2) { bear.chasing = false; bear.walking = true; continue; }
        const angle = Math.atan2(state.y - bear.y, state.x - bear.x); bear.yaw = angle;
        bear.x += Math.cos(angle) * 4.25 * dt; bear.y += Math.sin(angle) * 4.25 * dt;
        if (state.pet==="dog"&&near(state,bear,3)){bear.chasing=false;bear.stun=3;bear.walking=true;say("牧羊犬扑开了熊")}
        else if (near(state, bear, 1.45)) homeReset("被护林熊抓住，回到木屋复活");
      } else if (bear.walking && !bear.stun) {
        const angle = Math.atan2(bear.homeY - bear.y, bear.homeX - bear.x);
        bear.yaw = angle;
        bear.x += Math.cos(angle) * 1.35 * dt; bear.y += Math.sin(angle) * 1.35 * dt;
        if (Math.hypot(bear.homeX - bear.x, bear.homeY - bear.y) < .5) bear.walking = false;
      }
    }
    now += dt*1000;
    for (const bee of bees) {
      bee.cooldown = Math.max(0,bee.cooldown-dt);
      if (resting(bee)) {
        const hitter = bears.find(b => b.chasing && !b.stun && near(bee,b,1.1));
        if (hitter) disturb(bee,hitter.id);
      }
      if (!bee.active) continue;
      const target = bee.swarm.targetId === "player" ? state : bears.find(b => b.id === bee.swarm.targetId);
      bee.swarm = stepHive(bee.swarm,{type:"tick", now, targetPosition:target && [target.x,target.y,0]});
      if (bee.swarm.mode === "swarm") {
        const travel = Math.min(1,dt*6.8/Math.max(.01,d2(bee,target)));
        bee.x += (target.x-bee.x)*travel;
        bee.y += (target.y-bee.y)*travel;
        if (!near(bee,target,.6)) continue;
        if (target === state) {
          state.hp--; say("被蜜蜂蜇了");
          if (!state.hp) homeReset("被蜂群赶回家");
        } else {
          target.chasing=false; target.walking=true; target.stun=3;
          say("护林熊撞到蜂窝了，快跑！");
        }
      }
      bee.active=false; bee.swarm={mode:"home"}; bee.cooldown=4;
      [bee.x,bee.y]=bee.home;
    }
    state.chase = bears.some(b => b.chasing); state.noise = Math.max(0, state.noise - dt * .12);
    actCooldown = Math.max(0, actCooldown - dt); attackCooldown = Math.max(0, attackCooldown - dt);
    state.swing = Math.max(0, state.swing - dt); toastTime -= dt; if (toastTime <= 0) state.toast = "";
    updateTarget();
    return state;
  };
  return { state, step, ground: (x, y) => surface(x, y).height, surface };
}

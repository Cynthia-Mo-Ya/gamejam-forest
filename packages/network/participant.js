// Every LAN player consumes the same server world, including the room creator.
import {createWorldReplica} from './lan-world.js';
import {createPoseSender} from './lan-pose.js';
import {newTable} from '../gameplay/casino.ts';
import {peerBody} from '../physics/collision.ts';
import {maxHp} from '../gameplay/health.ts';
import {syncBears} from './bear-sync.js';
import {tickForestTracks} from '../gameplay/forest-sync.ts';
import {createRoomClock,queuePose,renderPeer} from './player-sync.js';

export function createParticipant(sim, makeTransport, onChange = () => {}, onPeerTreeHit) {
  const s = sim.state;
  const physics = sim.physics;
  const socket=makeTransport(handleServerMessage,leaveRoom,getInfo);
  const {send,connect,disconnect,traffic}=socket;
  // A server pilot is already on the room clock and uses the latest pose.
  // Only a rendered client needs interpolation, clock probes and UI changes.
  const local=socket.local===true;
  let connected = false;
  let playerId = null;
  let roomCode = '';
  let hostId = null;
  let isHost = false;
  let dayOrigin = 0;
  let myName = '';
  let myColor = 0xffde34;
  let spendSeq = 1;
  let pendingPurchase = null;
  // 远程玩家表: id -> { id, name, color, isHost, target, current }
  const peers = new Map();
  // Show seats immediately. Clients promising an initial pose become
  // interactive only when their position and parked deck arrive. Older
  // clients can wait for a room event before sending their first pose.
  const roster = new Map();
  let clock,nextProbe;
  const bears = syncBears(sim);
  const poses=createPoseSender(s,socket);
  const {sendPose}=poses;
  const world=createWorldReplica(sim,peers,bears,send,sendPose,onPeerTreeHit);

  function emitChange() {
    if(!local)onChange(getInfo());
  }

  function getInfo() {
    return {
      connected, serverWorld:connected,
      playerId,
      room: roomCode,
      hostId,
      isHost,
      name: myName,
      color: myColor,
      coins: s.coins,
      players: [
        ...(connected ? [{ id: playerId, name: myName, color: myColor, isHost, self: true }] : []),
        ...[...roster.values()].map(p => ({ id: p.id, name: p.name, color: p.color, isHost: p.isHost, self: false })),
      ],
    };
  }

  function createPeerEntry(info) {
    const base = {
      x: 18, y: 97, yaw: 0, pitch: 0, air: 0, vertical: 0, riderYaw: 0,
      skating: false, driving: false, passenger: null, running: false, hp: maxHp, defeat: null, rescue: null,
      axe: 0, jeans: 1, swing: 0, swingTool: -1, snapTime: 0,
      repelTime: 0, repelSkill: 0, repelYaw: 0, dodge: 0, dodgeYaw: 0,
      shakeTime: 0,
      clampReach: 2.25, springReach: 1.45, gasLeft: 0,
      carryingKind: null, carryingRadius: 0.21,
      face: null,
      truck: null, skateboard: null, speed: 0,
    };
    const st = info.state ? { ...base, ...info.state } : base;
    const peer = {
      frames: [],
      playAt: -Infinity,
      id: info.id,
      boardSlot: info.boardSlot,
      truckSlot: info.truckSlot,
      name: info.name || '伐木工',
      color: info.color ?? 0x58c4ff,
      isHost: !!info.isHost,
      target: { ...st },
      current: { ...st },
      lastSeen: info.state ? performance.now() : null,
    };
    if (info.state&&!local) queuePose(peer, info.at ?? clock.now(performance.now()), peer.target);
    return peer;
  }

  function registerPeer(info) {
    const peer=createPeerEntry(info);
    roster.set(info.id,peer);
    if(info.state||!info.awaitingPose)peers.set(info.id,peer);
  }

  function probeClock(now) {
    send({ type: 'clock', sent: now });
    nextProbe = now + 3000;
  }

  function leaveRoom(unexpected) {
    const notify=unexpected&&connected;
    if (connected) {
      bears.leave();
      // The room sends the barrier's owner but not the bear's drag plan.
      // Mirror bearTactics.cancel so local AI can clear it once the road is safe.
      for (const barrier of s.bearBarriers) {
        if (barrier.owner == null) continue;
        barrier.owner = null;
        barrier.ttl = 9;
      }
      Object.assign(s.roulette,newTable());
      // The last snapshot may be airborne. Let it fall locally once its
      // original authority is gone, without awarding a second impact.
      for (const log of s.drops) {
        if (log.carrierId) physics.setLogPose(log, {x:log.x, y:log.y, carrierId:null, height:sim.ground(log.x,log.y)+1}, false);
        else physics.setLogPose(log, {}, false);
      }
    }
    connected = isHost = false;
    playerId = hostId = null;
    roomCode = myName = '';
    myColor = 0xffde34;
    world.reset();
    pendingPurchase = null;
    sim.setNet(null);
    peers.clear();
    roster.clear();
    if(notify)sim.say('已与局域网房间断开连接，切换回本地游玩', 3);
    emitChange();
  }

  function changeTrucks(msg) {
    let revision = msg.revision;
    for (const {id, slot, truck, cargo, revision: next} of msg.changes || []) {
      if (id === playerId) {
        hooks.truckSlot = slot;
        revision = next;
        world.changeTruck(truck,cargo);
      } else {
        const peer = peers.get(id);
        if (!peer) continue;
        peer.truckSlot = slot;
        const driving = id === msg.driverId;
        const patch = {truck, driving, loaded:driving && cargo.length > 0, strap:null};
        if (driving) Object.assign(patch, {x:truck.x, y:truck.y, yaw:truck.yaw});
        peer.target = {...peer.target, ...patch};
        Object.assign(peer.current, patch);
        peer.body = peer.target;
        peer.frames.length = 0;
      }
    }
    for (const {id, driverId} of msg.seats || []) {
      if (id === playerId) {
        s.passenger = driverId;
        sim.syncPassenger();
      } else {
        const peer = peers.get(id);
        if (!peer) continue;
        peer.target = {...peer.target, passenger:driverId};
        peer.current.passenger = driverId;
        peer.body = peer.target;
        peer.frames.length = 0;
      }
    }
    if (msg.driverId === playerId) sim.confirmDriver();
    if (revision) {
      send({type:'truck_ack', revision});
      poses.refresh();
    }
  }

  function handleServerMessage(msg, initialWorld) {
    switch (msg.type) {
      case 'clock':
        clock?.observe(msg.sent, performance.now(), msg.serverTime);
        break;
      case 'welcome': {
        const now = performance.now();
        clock = createRoomClock(msg.serverTime, now);
        // Opening the face studio blocks the main thread. Start probing on the
        // first game tick so loading time isn't mistaken for network latency.
        nextProbe = now;
        connected = true;
        playerId = msg.playerId;
        roomCode = msg.room;
        hostId = msg.hostId;
        isHost = !!msg.isHost;
        dayOrigin = Number.isFinite(msg.dayOrigin) ? msg.dayOrigin : 0;
        s.dayTime = (clock.now(now) - dayOrigin) / 1000;
        world.reset(msg);
        physics.reset();
        Object.assign(s.roulette,newTable());
        s.roulette.unavailable = !msg.roomWheel;
        for (const b of s.bears) b.heartDamage = b.heartStage = b.heartTime = 0;
        myName = msg.name;
        myColor = msg.color;
        if (!s.characterFace) s.characterColor = myColor;
        if (typeof msg.coins === 'number') s.coins = msg.coins;
        s.bestOrder = msg.bestOrder ?? 0;
        peers.clear();
        roster.clear();
        for (const p of msg.players || []) {
          if (p.id !== playerId) registerPeer(p);
        }
        hooks.sharedTrucks = msg.sharedTrucks === true;
        hooks.truckSlot = playerId;
        hooks.boardSlot = msg.boardSlot;
        hooks.freeBoards = msg.freeBoards === true;
        sim.setNet(hooks);
        if(initialWorld)world.applyWorldSnapshot(initialWorld);
        poses.reset(msg,clock);
        sim.say(isHost ? `已创建房间 ${roomCode}（你是房主）` : `已加入房间 ${roomCode}`, 3);
        emitChange();
        break;
      }
      case 'player_join': {
        const p = msg.player;
        if (!p || p.id === playerId) return;
        registerPeer(p);
        sim.say(`${p.name} 加入了林场`, 2.4);
        emitChange();
        break;
      }
      case 'player_leave': {
        const p = roster.get(msg.playerId);
        if (s.passenger === msg.playerId) sim.setPassenger(null);
        peers.delete(msg.playerId);
        roster.delete(msg.playerId);
        if (p) sim.say(`${p.name} 离开了林场`, 2.2);
        emitChange();
        break;
      }
      case 'host_change': {
        hostId = msg.hostId;
        isHost = hostId === playerId;
        for (const p of roster.values()) p.isHost = p.id === hostId;
        sim.say(isHost ? '你成为了新房主' : msg.hostName + ' 成为了新房主', 2.4);
        emitChange();
        break;
      }
      case 'world_snapshot': {
        world.applyWorldSnapshot(msg);
        break;
      }
      case 'world_delta':
      case 'world_tick': {
        world.applyWorldTick(msg);
        break;
      }
      case 'player_state_delta':
      case 'player_state': {
        const peer = roster.get(msg.id);
        if (!peer || !msg.state) return;
        if(local){
          const previous=peer.lastSeen==null?null:peer.target;
          peer.target=peer.current={...msg.state};
          if(msg.state.defeat)peer.current.defeat={...msg.state.defeat};
          peer.body=peerBody(s,previous,peer.target);
          peer.lastSeen=performance.now();
          if(!previous)peers.set(msg.id,peer);
          return;
        }
        const previous = peer.lastSeen == null ? null : peer.target;
        if (!previous && msg.type === 'player_state_delta') return;
        const now = performance.now();
        const target = { ...peer.target, ...msg.state };
        const received = clock.now(now);
        const at = msg.at ?? received;
        if (!queuePose(peer, at, target, received)) return;
        if(!previous)peers.set(msg.id,peer);
        // The attacker has already played contact locally. Other observers
        // see both the swing and its result on the normal buffered timeline.
        if (!previous?.reaction && target.reaction?.by === playerId) {
          peer.playAt = Math.max(peer.playAt, at);
          // Wait for the victim's confirmation in case they dodged during transit.
          if (target.reaction.kind === 'log') sim.confirmLogHit(peer.name);
        }
        peer.target = target;
        peer.body = peerBody(s, previous, target);
        peer.lastSeen = now;
        break;
      }
      case 'truck_slot':
        if (msg.id === playerId) hooks.truckSlot = msg.slot;
        else if (peers.has(msg.id)) peers.get(msg.id).truckSlot = msg.slot;
        break;
      case 'truck_change':
        changeTrucks(msg);
        break;
      case 'truck_denied':
        s.seatPending = false;
        sim.say('车辆已被开走或不在附近', 1.5);
        break;
      case 'board_choice': {
        for (const { id, board } of msg.boards) {
          if (id === playerId) {
            sim.setStartingBoard(board);
            sendPose();
          } else {
            const peer = peers.get(id);
            if (!peer) continue;
            // A buffered pre-swap pose must not put the deck back.
            peer.target = { ...peer.target, skateboard: board };
            peer.current.skateboard = board;
            peer.frames.length = 0;
          }
        }
        break;
      }
      case 'board_taken':
        s.seatPending = false;
        sim.say('这块滑板已被选走，试试旁边的', 1.5);
        break;
      case 'passenger_change': {
        if (msg.id === playerId) {
          // A late reply must not pull the player back after a timeout.
          if (msg.driverId && (!s.seatPending || s.defeat || s.reaction)) {
            s.seatPending = false;
            hooks.requestPassenger(null, true);
            break;
          }
          sim.setPassenger(msg.driverId);
          sendPose();
        } else {
          const peer = peers.get(msg.id);
          if (!peer) break;
          if (msg.driverId === playerId) sim.say(peer.name + ' 上车了', 1.8);
          else if (peer.target.passenger === playerId) sim.say(peer.name + ' 下车了', 1.4);
          // A server seat change supersedes all buffered walking frames.
          peer.target = { ...peer.target, passenger: msg.driverId };
          Object.assign(peer.current, peer.target);
          peer.body = peer.target;
          peer.frames.length = 0;
        }
        break;
      }
      case 'passenger_denied':
        s.seatPending = false;
        sim.say(s.passenger ? '等车停稳再下车' : '没有空座，或车辆已开动', 1.6);
        break;
      case 'player_hit': {
        const peer = peers.get(msg.by);
        if (peer && sim.receivePlayerHit(peer, msg.action, msg.impact)) {
          // The victim reacts now. Advance the attacker to contact so the
          // fist cannot visibly trail the knockback on the victim's screen.
          if (Number.isFinite(msg.at)) peer.playAt = Math.max(peer.playAt, msg.at);
          sendPose();
        }
        break;
      }
      case 'log_hit': {
        if (msg.by !== playerId && peers.has(msg.by) &&
            sim.receiveLogHit(msg.by, msg.yaw)) sendPose();
        break;
      }
      case 'player_rescue': {
        const peer = peers.get(msg.by);
        const ok = !!peer && sim.revive(peer, msg.defeatId);
        send({ type: 'rescued', by: msg.by, ok });
        sendPose();
        break;
      }
      case 'rescued': {
        const peer = peers.get(msg.id);
        if (peer) sim.say('你救起了' + peer.name + '！');
        break;
      }
      case 'tree_alarm':
        sim.treeAlarm();
        break;
      case 'bear_vehicle':
        if (s.driving && s.bears[msg.index]) {
          s.strikeCargo(s.bears[msg.index],msg.kind);
          if (msg.kind === 'ram') {s.truck.speed *= .57;s.ramShake = .5;}
        }
        break;
      case 'tree_state':
      case 'tree_regrow':
      case 'log_denied':
      case 'log_claimed':
      case 'wheel_state':
      case 'log_wager_lost':
      case 'log_sold':
        return world.receive(msg);
      case 'team_coins': {
        if (Number.isSafeInteger(msg.trips)) s.trips=msg.trips;
        if (msg.dev) sim.say(msg.byName + ' 将团队金币设为 ' + msg.coins);
        if (typeof msg.coins === 'number') s.coins = msg.coins;
        if (typeof msg.bestOrder === 'number') s.bestOrder = Math.max(s.bestOrder, msg.bestOrder);
        if (msg.byId && msg.byId !== playerId && msg.delta) {
          const sign = msg.delta > 0 ? `+${msg.delta}` : `${msg.delta}`;
          sim.say(`${msg.byName} ${msg.reason || ''} ${sign} 金币 · 团队 ◎${s.coins}`, 2.6);
        }
        emitChange();
        break;
      }
      case 'input_confirmed':
        // Reliable spend receipts precede the correction for their tick.
        // If an input was dropped or out of reach, no receipt will follow.
        if(pendingPurchase && pendingPurchase.reqId<=msg.seq)pendingPurchase=null;
        if(msg.held!==undefined)world.reconcileCarry(msg.held);
        break;
      case 'spend_result': {
        if (typeof msg.coins === 'number') s.coins = msg.coins;
        if (pendingPurchase && pendingPurchase.reqId === msg.reqId) {
          const { equip, itemName } = pendingPurchase;
          pendingPurchase = null;
          if (msg.ok && (!msg.itemName || itemName===msg.itemName)) equip();
        }
        if (!msg.ok) sim.say('团队金币不足', 1.8);
        emitChange();
        break;
      }
      default:
        break;
    }
  }

  const hooks = {
    peers,
    get playerId() { return playerId; },
    isClient: true,
    sendState() {
      // The stop pose can immediately return a borrowed load to its owner.
      if (!s.driving) world.flush(performance.now());
      sendPose();
    },
    requestTruck(peer) {
      sendPose();
      world.flush(performance.now());
      send({type:'truck_request', slot:peer?.truckSlot ?? hooks.truckSlot, ride:(peer?.target ?? s).truck.ride});
    },
    requestBoard(starter) {
      sendPose();
      send({ type: 'board_request', starter });
    },
    requestPassenger(driverId, reset = false) {
      sendPose();
      send({ type: 'passenger_request', driverId, reset });
    },
    onRescue(targetId, defeatId) {
      sendPose();
      send({ type: 'player_rescue', targetId, defeatId });
    },
    onPlayerHit(targetId, action) {
      // Flush the contact frame before the event, even between 20 Hz ticks.
      sendPose();
      send({ type: 'player_hit', targetId, action });
    },
    onTreeHit(index, mark, pet, loud) {
      sendPose();
      send({ type: 'tree_hit', index, mark, pet, loud });
    },
    onSnapTrees(indices) {
      sendPose();
      send({ type: 'snap_trees', indices });
    },
    onLogPick:world.onLogPick,
    onLogDrop:world.onLogDrop,
    onWheel(bet,stakes) {
      sendPose();
      send({type:stakes?'wheel_spin':'wheel_choose',bet,logIds:stakes?.map(log=>log.netId)});
    },
    onForestBell() {
      sendPose();
      send({type:'forest_bell'});
    },
    onSell:world.onSell,
    get purchasePending() { return !!pendingPurchase; },
    onSpend(cost, itemName, equip) {
      const reqId = socket.nextInput ?? spendSeq++;
      if (equip) pendingPurchase = { reqId, itemName, equip };
      send({
        type: 'coins_spend',
        cost,
        reqId,
        itemName,
      });
    },
    onBearRepel(bearIndex, mode) {
      sendPose();
      send({ type: 'bear_repel', bearIndex, mode });
    },
    tickClientBears: bears.tick,
  };

  function tick(dt, paused = false, frameDt = dt) {
    if (!connected) return;
    if(paused)socket.flush?.();
    const now = performance.now();
    if (!local && now >= nextProbe) probeClock(now);
    const roomTime = clock.now(now);
    // This continues while the local simulation is paused, so opening a menu
    // never makes a player fall behind the room's day/night cycle.
    s.dayTime = (roomTime - dayOrigin) / 1000;
    s.bellTime = Math.max(0,s.bellTime-dt);
    tickForestTracks(s,dt);
    if(!local)for (const peer of peers.values()) {
      if (peer.frames.length) peer.current = renderPeer(peer, s, roomTime, frameDt);
    }
    if (s.passenger) sim.syncPassenger();
    // The helper and the body must use the exact same sampled impact time.
    attachRescue(s.rescue);
    for (const {current} of peers.values()) attachRescue(current.rescue);

    poses.tick(dt,paused,frameDt,now,world);
  }

  function attachRescue(r) {
    if (!r) return;
    const fall = peers.get(r.targetId)?.current.defeat;
    if (fall && fall.id === r.defeatId) fall.rescuer = r;
  }

  return {
    input:socket.input,
    get confirmedInput(){return socket.confirmedInput ?? 0;},
    connect,
    disconnect,
    devChange(action, value, index) {
      if (!connected) return;
      socket.flush?.();
      send({type:'dev_change', action, value, index});
    },
    tick,
    traffic,
    peers,
    getInfo,
    get connected() { return connected; },
    get isHost() { return isHost; },
  };
}

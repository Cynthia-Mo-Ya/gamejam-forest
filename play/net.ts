import type {Simulation} from '../packages/simulation/sim.ts';
import type {RoomInfo} from '../packages/network/participant.ts';
import type {TreeHit} from '../packages/network/lan-world.ts';
import {createRoomSocket} from './lan/lan-socket.ts';
import {createParticipant} from '../packages/network/participant.ts';

export function createLanNet(sim:Simulation,onChange?:(info:RoomInfo)=>void,onPeerTreeHit?:TreeHit) {
  return createParticipant(sim,(receive,leave,getInfo)=>
    createRoomSocket(receive,leave,getInfo,sim),onChange,onPeerTreeHit);
}

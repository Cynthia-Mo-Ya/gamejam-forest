import {createRoomSocket} from './lan/lan-socket.ts';
import {createParticipant} from '../packages/network/participant.js';

export function createLanNet(sim,onChange,onPeerTreeHit) {
  return createParticipant(sim,(receive,leave,getInfo)=>
    createRoomSocket(receive,leave,getInfo,sim),onChange,onPeerTreeHit);
}

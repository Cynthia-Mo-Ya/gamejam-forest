import {Bean, Star} from './room-art.tsx';

import type {RoomInfo} from '../protocol/rooms.ts';

export function Roster({members}:{members:RoomInfo['players']}){
  return members.map(player=>
    <li key={player.id}>
      <Bean color={'#'+((player.color??0xffde34)&0xffffff).toString(16).padStart(6,'0')}/>
      <b>{player.name}</b>
      {player.self&&<small>我</small>}
      {player.isHost&&<span><Star/>房主</span>}
    </li>
  );
}

import {createRoot} from 'react-dom/client';
import {Bean, Star} from './room-art.tsx';

interface Member {id:string; name:string; color?:number; isHost:boolean; self:boolean}

export function mountRoster(list:HTMLElement){
  const root=createRoot(list);
  return (members:Member[])=>root.render(members.map(player=>
    <li key={player.id}>
      <Bean color={'#'+((player.color??0xffde34)&0xffffff).toString(16).padStart(6,'0')}/>
      <b>{player.name}</b>
      {player.self&&<small>我</small>}
      {player.isHost&&<span><Star/>房主</span>}
    </li>
  ));
}

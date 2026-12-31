import type {RoomListing} from '../../packages/protocol/rooms.ts';

export type Inbound =
  | {type:'data'; id:string; raw:string}
  | {type:'pressure'; id:string; blocked:boolean}
  | {type:'recover'; id:string; state:'pause'|'resume'}
  | {type:'leave'; id:string}
  | {type:'stop'};

export type Outbound =
  | {type:'ready'}
  | {type:'rooms'; rooms:RoomListing[]}
  | {type:'accepted'|'reject'; id:string}
  | {type:'frames'; frames:Array<[string,object]>};

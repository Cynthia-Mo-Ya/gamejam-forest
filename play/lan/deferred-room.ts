import type {Controls} from '../../packages/core/controls.ts';
import type {Admission} from '../../packages/protocol/rooms.ts';

type Client = typeof import('./room-client.ts');
interface Participant {
  readonly connected:boolean;
  readonly recovering?:boolean;
  traffic:{sent:number;received:number;enabled:boolean};
  connect(attempt:Admission,progress?:(message:string)=>void):Promise<unknown>;
  disconnect():void;
  tick(dt:number,paused:boolean,elapsed?:number):void;
  input?(control:Controls):void;
  devChange(action:string,value?:number|string|boolean,index?:number):void;
}

// Loading a module is shared between attempts. Only the current dialog may
// use the result to start a connection. Closing it never starts a late join.
export function deferredRoom(create:(client:Client)=>Participant, load=()=>import('./room-client.ts')){
  let participant:Participant|undefined, client:Client|undefined;
  let pending:Promise<Client>|undefined;
  let attempt=0;
  const traffic={sent:0,received:0,enabled:false};
  function prepare(){
    return pending??=load().then(module=>client=module).catch(error=>{
      pending=undefined;
      throw new Error('联机组件加载失败，请检查网络，必要时刷新页面。',{cause:error});
    });
  }
  function ready(){
    if(!client)throw Error('绘制队友前需要加载联机组件');
    return client;
  }
  const createRemotePlayers:Client['createRemotePlayers']=options=>ready().createRemotePlayers(options);
  return {
    // Rendering remote actors and opening a socket have separate lifetimes.
    async prepareViews(){await prepare();},
    preload(){void prepare().catch(()=>{});},
    createTeamHud(...args:Parameters<Client['createTeamHud']>){return ready().createTeamHud(...args);},
    createRemotePlayers,
    net:{
      get recovering(){return participant?.recovering??false;},
      get connected(){return participant?.connected??false;},
      get traffic(){return participant?.traffic??traffic;},
      async connect(options:Admission,progress?:(message:string)=>void){
        const epoch=++attempt;
        const loaded=await prepare();
        if(epoch!==attempt)throw Error('已取消进房');
        if(!participant){
          participant=create(loaded);
          participant.traffic.enabled=traffic.enabled;
        }
        await participant.connect(options,progress);
        if(epoch!==attempt)throw Error('已取消进房');
      },
      disconnect(){attempt++;participant?.disconnect();},
      input(input:Controls){participant?.input?.(input);},
      tick(dt:number,paused:boolean,elapsed?:number){participant?.tick(dt,paused,elapsed);},
      devChange(action:string,value?:number|string|boolean,index?:number){participant?.devChange(action,value,index);}
    }
  };
}

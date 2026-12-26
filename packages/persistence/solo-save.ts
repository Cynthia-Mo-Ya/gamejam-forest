import {snapshot,valid,apply,saveVersion,type SoloSimulation} from './solo-record.ts';

export const soloKey='timber-valley.solo.v'+saveVersion;

interface SaveHost {
  localStorage:{getItem(key:string):string|null;setItem(key:string,value:string):void};
  performance?:{timeOrigin:number};
  document?:{hidden:boolean;addEventListener(name:string,fn:()=>void):void;removeEventListener(name:string,fn:()=>void):void};
  setInterval(fn:()=>void,ms:number):number;
  clearInterval(timer:number):void;
  addEventListener(name:string,fn:()=>void):void;
  removeEventListener(name:string,fn:()=>void):void;
}

export function soloSave(sim:SoloSimulation,scope:SaveHost){
  const {layout,state:s}=sim;
  const map=`valley:${layout.width}:${layout.height}:${s.trees.length}`;
  // Published maps also carry sceneDraft. Only editor previews are private.
  const preview=layout.playtest??!!layout.sceneDraft;
  const solo=()=>!disposed&&!layout.fullProgress&&!preview&&!s.remotePeers&&s.playerId==null;
  let started=false,restored=false,disposed=false;
  let last:string|null|undefined;
  let timer:number|undefined;
  function visibility(){if(scope.document?.hidden)save()}
  function dispose(){
    if(disposed)return;
    disposed=true;
    if(!started||!scope.document)return;
    if(timer!==undefined)scope.clearInterval(timer);
    scope.document.removeEventListener('visibilitychange',visibility);
    scope.removeEventListener('pagehide',save);
  }
  function read(){
    if(started||restored||!solo())return;
    try{
      const text=scope.localStorage.getItem(soloKey);
      if(!text)return;
      const data:unknown=JSON.parse(text);
      if(valid(data,sim,map))return {data,text};
    }catch{} // Storage can be unavailable even to read.
  }
  function restore(){
    const slot=read();
    if(!slot)return false;
    apply(sim,slot.data);
    // A different tab can save during the film, before start() runs.
    last=slot.text;
    restored=true;
    return true;
  }
  function save(){
    if(!started||!solo())return false;
    try{
      const storage=scope.localStorage,previous=storage.getItem(soloKey);
      // A newer game in another tab owns the slot now.
      if(last===undefined)last=previous;
      if(previous!==last)return false;
      const data=snapshot(s,map);
      if(!valid(data,sim,map))return false;
      // Two newly started games can otherwise have byte-identical state.
      data.session=scope.performance?.timeOrigin;
      const text=JSON.stringify(data);
      if(text!==last)storage.setItem(soloKey,text);
      last=text;
      return true;
    }catch{return false}
  }
  function start(){
    if(started||!solo())return false;
    started=true;
    const saved=save();
    if(scope.document){
      timer=scope.setInterval(save,5000);
      scope.document.addEventListener('visibilitychange',visibility);
      scope.addEventListener('pagehide',save);
    }
    return saved;
  }
  return {get available(){return !!read()},restore,start,flush:save,dispose};
}

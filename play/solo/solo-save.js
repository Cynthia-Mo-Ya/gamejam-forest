import {snapshot,valid,apply} from './solo-record.js';

const key='timber-valley.solo.v1';

export function soloSave(sim,scope=globalThis){
  const {layout,state:s}=sim;
  const map=`valley:${layout.width}:${layout.height}:${s.trees.length}`;
  // Published maps also carry sceneDraft. Only editor previews are private.
  const preview=layout.playtest??!!layout.sceneDraft;
  const solo=()=>!disposed&&!layout.fullProgress&&!preview&&!s.remotePeers&&s.playerId==null;
  let started=false,restored=false,last,timer,disposed=false;
  function visibility(){if(scope.document.hidden)save()}
  function dispose(){
    if(disposed)return;
    disposed=true;
    if(!started||!scope.document)return;
    scope.clearInterval(timer);
    scope.document.removeEventListener('visibilitychange',visibility);
    scope.removeEventListener('pagehide',save);
  }
  function read(){
    if(started||restored||!solo())return;
    try{
      const text=scope.localStorage.getItem(key);
      const data=JSON.parse(text);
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
      const storage=scope.localStorage,previous=storage.getItem(key);
      // A newer game in another tab owns the slot now.
      if(last===undefined)last=previous;
      if(previous!==last)return false;
      const data=snapshot(s,map);
      if(!valid(data,sim,map))return false;
      // Two newly started games can otherwise have byte-identical state.
      data.session=scope.performance?.timeOrigin;
      const text=JSON.stringify(data);
      if(text!==last)storage.setItem(key,text);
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

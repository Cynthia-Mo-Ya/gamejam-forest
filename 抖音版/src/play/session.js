// Normal builds end a run by unloading the document. The embedded player
// can start another run in the same document and must release external roots.
let cleanup;
export function startSession(){
  if(cleanup)throw Error('上一局尚未结束');
  const tasks=cleanup=[];
  return ()=>{
    if(tasks!==cleanup)return;
    cleanup=null;
    for(const release of tasks.reverse()){
      try{release()}catch(error){console.warn('清理场景失败',error)}
    }
    tasks.length=0;
  };
}
export function onSessionEnd(release){
  cleanup?.push(release);
}
export function listen(target,event,handler,options){
  target.addEventListener(event,handler,options);
  cleanup?.push(()=>target.removeEventListener(event,handler,options));
}

// Normal builds end a run by unloading the document. The embedded player
// can start another run in the same document and must release external roots.
type Release = () => void;
let cleanup: Release[] | null = null;
export function startSession(){
  if(cleanup)throw Error('上一局尚未结束');
  const tasks: Release[]=[];
  cleanup=tasks;
  return ()=>{
    if(tasks!==cleanup)return;
    cleanup=null;
    for(const release of tasks.reverse()){
      try{release()}catch(error){console.warn('清理场景失败',error)}
    }
    tasks.length=0;
  };
}
export function onSessionEnd(release: Release){
  cleanup?.push(release);
}
type Source = Window | Document | MediaQueryList;
type Events<T> = T extends Window ? WindowEventMap :
  T extends Document ? DocumentEventMap : MediaQueryListEventMap;

export function listen<T extends Source, K extends keyof Events<T> & string>(
  target:T, event:K, handler:(event:Events<T>[K])=>void, options?:boolean | AddEventListenerOptions,
){
  const listener=handler as EventListener;
  target.addEventListener(event,listener,options);
  cleanup?.push(()=>target.removeEventListener(event,listener,options));
}

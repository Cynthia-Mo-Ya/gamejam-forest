import {createPortal,flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {GuideRow} from './guide-data.ts';

type Panels = Record<string, HTMLElement>;
type Caption = (element:HTMLElement, text:string)=>void;

// The tab containers keep native focus and scroll positions. React owns the
// content, including current tutorial progress. Ink is shared with the HUD.
export function mountGuide(panels:Panels, pages:Record<string,GuideRow[]>,touch:boolean,caption:Caption){
  const root=createRoot(document.createDocumentFragment());
  const ink=(text:string)=>(element:HTMLElement|null)=>{if(element)caption(element,text);};
  let current:number|undefined;
  function render(stage?:number){
    flushSync(()=>root.render(Object.entries(panels).map(([name,panel])=>
      createPortal(<ul>
        {pages[name].map(([title,key,button,detail,step])=>
          <li key={title} aria-current={step!==undefined&&step===stage?'step':undefined}>
            <b>{title}</b>
            <span ref={ink(touch?button:key)}/>
            <p ref={ink(detail)}/>
          </li>
        )}
      </ul>,panel,name)
    )));
  }
  render();
  return (stage?:number)=>{
    if(current===stage)return;
    current=stage;
    render(stage);
  };
}

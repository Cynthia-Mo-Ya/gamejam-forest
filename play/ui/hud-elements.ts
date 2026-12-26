import {coinSign} from './ink-digits.ts';
import {keycap} from './combat-icons.ts';

// Check the shared templates once as the HUD mounts. The embedded version
// omits some controls and opts out of those views at build time.
export function element<T extends Element=HTMLElement>(scope:ParentNode,selector:string){
  const node=scope.querySelector<T>(selector);
  if(!node)throw Error('找不到界面元素 '+selector);
  return node;
}

// Reassigning hidden=true still writes an attribute on every frame.
export function setHidden(node:HTMLElement,hidden:boolean){
  if(node.hidden!==hidden)node.hidden=hidden;
}

export type Caption = (node:HTMLElement,text:string)=>void;
export function createCaption(touch:boolean): Caption {
  return (node,text)=>{
    if(node.dataset.caption===text)return;
    node.dataset.caption=text;
    node.replaceChildren();
    for(const token of text.split(/(◎\s*\d+|Shift|Esc|Tab|空格|左键|右键|[A-Z]|[1-4](?= (?:攻击|施放)))/)){
      if(!token)continue;
      if(/^◎\s*\d+$/.test(token))node.append(coinSign(),token.slice(1).trimStart());
      else if(!touch&&/^(Shift|Esc|Tab|空格|左键|右键|[A-Z]|[1-4])$/.test(token)){
        node.append(keycap(token));
      }else node.append(document.createTextNode(token));
    }
  };
}

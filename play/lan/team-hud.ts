import type {FacePainter as Art} from '../studio/face-art.ts';
import type {Face} from '../../packages/gameplay/face-config.ts';
import type {Peer,GameState} from '../../packages/simulation/state.ts';
import {onSessionEnd} from '../runtime/session.ts';
import {keycap} from '../ui/combat-icons.ts';
import {healthPoints,isLowHealth,maxHp} from '../../packages/gameplay/health.ts';
import {normalizeFace,skinColor} from '../../packages/gameplay/face-config.ts';
import {rescueWindow} from '../../packages/gameplay/rescue.ts';

const maxPerPage=4;

interface Row {
  row:HTMLLIElement;avatar:HTMLCanvasElement;name:HTMLElement;id:HTMLElement;bar:HTMLElement;out:HTMLElement;
  peer?:Peer;face?:unknown;key?:string;hp?:number;left?:number;
}

// Reuse the same ink projection as the 3D rig, cropped around the eyes and mouth.
function portrait(canvas:HTMLCanvasElement,face:Face,art:Art,sheet:HTMLCanvasElement){
  art.drawFace(sheet,face);
  const ctx=canvas.getContext('2d')!;
  ctx.imageSmoothingQuality='high';
  ctx.fillStyle=skinColor(face);
  ctx.fillRect(0,0,96,96);
  ctx.drawImage(sheet,114,0,284,284,0,0,96,96);
}

export function createTeamHud(root:HTMLElement,faceArt:Art,onPage?:(page:number)=>void){
  const panel=document.createElement('aside'),sheet=document.createElement('canvas');
  panel.className='rg-team';
  panel.setAttribute('aria-label','队友');
  panel.hidden=true;
  panel.innerHTML=`<ul></ul>
    <button class="rg-team-next" type="button" aria-keyshortcuts="ArrowDown" hidden>
      <span class="rg-team-pending"></span><span class="rg-team-page"></span>
    </button>`;
  const list=panel.querySelector('ul')!,next=panel.querySelector('button')!;
  const [pending,label]=next.children;
  next.append(keycap('↓'));
  root.querySelector('.rg-top')!.append(panel);
  const rows:Row[]=[];
  let peers:GameState['remotePeers'],page=0,pages=0,capacity=maxPerPage,pagedCapacity=maxPerPage;

  // A short screen may fit two rows alone but only one plus the touch target.
  function fit(){
    const css=getComputedStyle(panel);
    const px=(key:string)=>parseFloat(css.getPropertyValue(key));
    const gap=px('--gap'),step=px('--face')+4+gap;
    const room=parseFloat(css.maxHeight)+gap;
    const count=(h:number)=>Number.isFinite(h/step)?Math.max(1,Math.min(maxPerPage,Math.floor(h/step))):maxPerPage;
    capacity=count(room);
    pagedCapacity=count(room-px('--pager'));
  }
  const resize=new ResizeObserver(()=>{
    if(!panel.hidden){fit();render()}
  });
  onSessionEnd(()=>resize.disconnect());
  for(const el of [root,root.querySelector('.rg-guide'),root.querySelector('.rg-stick')]){
    if(el)resize.observe(el);
  }

  function add(){
    const row=document.createElement('li');
    row.innerHTML=`<canvas width="96" height="96" aria-hidden="true"></canvas>
      <b></b><small></small>
      <div class="rg-team-hp" role="meter" aria-label="生命值" aria-valuemin="0" aria-valuemax="${maxHp}"><i></i></div>
      <div class="rg-team-out"><strong>OUT</strong><span></span></div>`;
    const avatar=row.querySelector('canvas')!,name=row.querySelector('b')!,id=row.querySelector('small')!;
    const [bar,out]=row.querySelectorAll('div');
    list.append(row);
    const view={row,avatar,name,id,bar,out};
    rows.push(view);
    return view;
  }

  function show(view:Row,peer:Peer){
    if(view.peer!==peer){
      view.peer=peer;
      view.name.textContent=peer.name;
      view.id.textContent=peer.id;
    }
    const {face,defeat}=peer.current;
    const hp=healthPoints(peer.current.hp??maxHp);
    // The network replaces the face object each packet, even when unchanged.
    if(view.face!==face||!view.key){
      view.face=face;
      const config=normalizeFace(face),key=JSON.stringify(config);
      if(view.key!==key){
        portrait(view.avatar,config,faceArt,sheet);
        view.key=key;
      }
    }
    if(view.hp!==hp){
      view.hp=hp;
      view.bar.setAttribute('aria-valuenow',String(hp));
      view.bar.classList.toggle('low',isLowHealth(hp));
      view.bar.querySelector('i')!.style.width=hp+'%';
      view.bar.hidden=!hp;
      view.out.hidden=!!hp;
    }
    if(!hp){
      const left=Math.max(0,Math.ceil(rescueWindow-(defeat&&'elapsed' in defeat?defeat.elapsed:0)));
      if(view.left!==left){
        view.left=left;
        view.out.lastElementChild!.textContent=left+' 秒';
      }
    }
  }

  function render(){
    if(!peers?.size){
      if(!panel.hidden){
        panel.hidden=next.hidden=true;
        list.replaceChildren();
        rows.length=page=pages=0;
      }
      return;
    }
    if(panel.hidden){panel.hidden=false;fit()}
    const size=peers.size<=capacity?capacity:pagedCapacity;
    pages=Math.ceil(peers.size/size);
    page=Math.min(page,pages-1);
    // Keep join order stable. Only render portraits for the visible page.
    let slot=-page*size,down=0;
    for(const peer of peers.values()){
      if(slot>=0&&slot<size)show(rows[slot]??add(),peer);
      else if(peer.current.hp===0)down++;
      slot++;
    }
    while(rows.length>Math.min(size,slot))rows.pop()!.row.remove();
    if(next.hidden!==(pages===1))next.hidden=pages===1;
    if(next.hidden)return;
    const text=(page+1)+'/'+pages,alert=down?'待救 '+down:'';
    if(label.textContent!==text||pending.textContent!==alert){
      label.textContent=text;
      pending.textContent=alert;
      next.setAttribute('aria-label',`队友第 ${page+1} 页，共 ${pages} 页。${down?'其他页有 '+down+' 人待救。':''}查看下一页`);
    }
  }

  function update(state:GameState){
    peers=state.remotePeers;
    render();
  }
  update.nextPage=()=>{
    if(pages<=1)return false;
    page=(page+1)%pages;
    onPage?.(page);
    render();
    return true;
  };
  next.onclick=()=>{update.nextPage();next.blur()};
  // A second finger can turn the page while the first holds the joystick.
  next.addEventListener('pointerup',event=>{
    if(event.pointerType==='touch'&&!event.isPrimary&&next.contains(document.elementFromPoint(event.clientX,event.clientY)))next.click();
  });
  return Object.defineProperty(update,'canPage',{get:()=>pages>1}) as typeof update & {readonly canPage:boolean};
}

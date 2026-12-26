import type {GameState} from '../../packages/simulation/state.ts';
import {element,setHidden,type Caption} from './hud-elements.ts';
import {clamp} from '../../packages/core/math.ts';
import {yellowLine,redLine} from '../../packages/gameplay/harvest.ts';
import {drawDigits} from './ink-digits.ts';
import {keycap} from './combat-icons.ts';
import {updateHealth} from './health-meter.ts';
import {landTime} from '../../packages/gameplay/defeat.ts';
import {rescueWindow} from '../../packages/gameplay/rescue.ts';
import {priceLabel,prerequisite} from '../../packages/gameplay/market.ts';

// Animate only the readout. A strike still alerts bears on its contact frame.
export function noiseReadout(){
  let shown=0,from=0,target=0,elapsed=0;
  return (level:number,dt:number)=>{
    if(level<=shown){
      shown=target=level;
      return shown;
    }
    if(level>target){
      from=shown;
      // Let zero become visible during the fade. Later hits continue in place.
      elapsed=target===0?-.06:0;
    }else elapsed+=dt;
    target=level;
    const duration=.12+.30*(target-from);
    const t=clamp(elapsed/duration,0,1);
    shown=t===1?target:from+(target-from)*t*t*(3-2*t);
    return shown;
  };
}

export function createNoiseMeter(root:HTMLElement) {
  const gauge=element(root,".rg-noise");
  const meter=element(gauge,".rg-meter");
  const empty=element<SVGElement>(gauge,".rg-noise-empty");
  const pointer=element<SVGElement>(gauge,".rg-noise-pointer");
  const amount=element<SVGSVGElement>(gauge,".rg-noise-amount");
  const displayNoise=noiseReadout();
  let lastLevel=-1;
  return (s:GameState,dt:number)=>{
    const level=s.chopNoiseActive?clamp(s.noise??0,0,1):0;
    const shown=displayNoise(level,dt);
    const visible=level>0&&!(s.driving||s.passenger||s.chase&&!(s.alarm>0)||s.mapOpen);
    // Pick the free side as the gauge appears and keep it there between taps.
    if(visible&&!gauge.classList.contains("is-visible"))
      gauge.classList.toggle("is-left",s.petWork?.flank===1);
    gauge.classList.toggle("is-visible",visible);
    if(!visible)return;
    // Warn on contact, even while the animated percentage is catching up.
    gauge.classList.toggle("is-warning",level>=yellowLine&&level<redLine);
    gauge.classList.toggle("is-danger",level>=redLine);
    const value=Math.floor(100*shown+.00001);
    if(value===lastLevel)return;
    // The ink rim runs from y=154 to y=4 in the SVG's viewBox.
    const move='translate(0 '+(154-1.5*value)+')';
    empty.setAttribute("transform",move);
    pointer.setAttribute("transform",move);
    meter.setAttribute("aria-valuenow",String(value));
    drawDigits(amount,value+'%');
    lastLevel=value;
  };
}

export function createRescueView(root:HTMLElement,touch:boolean) {
  const wait=document.createElement('div');
  wait.className='rg-rescue-wait';
  wait.hidden=true;
  const countdown=document.createElement('span');
  const timer=document.createElement('b'),returnButton=document.createElement('button');
  countdown.append(timer,' 秒后回木屋复活');
  wait.append(document.createElement('strong'),countdown);
  returnButton.type='button';
  returnButton.hidden=true;
  returnButton.setAttribute('aria-keyshortcuts','R');
  if(!touch)returnButton.append(keycap('R'));
  returnButton.append('直接回木屋');
  wait.append(returnButton);
  root.append(wait);
  const labelText=wait.firstElementChild!;
  function update(state:GameState) {
    const fall=state.defeat;
    const waiting=fall?.multiplayer&&!state.hp&&!fall.returning&&fall.elapsed>=landTime;
    const canReturn=waiting&&!fall.rescuer;
    setHidden(wait,!waiting);
    setHidden(returnButton,!canReturn);
    if(waiting){
      const label=fall.rescuer?'正在进行心肺复苏':'等待队友救援';
      const seconds=String(Math.max(0,Math.ceil(rescueWindow-fall.elapsed)));
      if(labelText.textContent!==label)labelText.textContent=label;
      if(timer.textContent!==seconds)timer.textContent=seconds;
    }
    if(fall){
      // A slow frame can contain several simulation ticks across the cut.
      const cut=state.hp&&root.classList.contains("is-falling");
      root.classList.toggle("is-falling",!state.hp);
      root.style.setProperty("--blackout",String(cut?1:fall.black));
      // The stamp hits with the body, even when the frame rate drops.
      if(!state.hp)root.style.setProperty("--out-press",String(clamp(1+(fall.elapsed-landTime)/.11,0,1)));
      else root.style.removeProperty("--out-press");
    }
  }
  return {returnButton,update};
}

export function createOffer(root:HTMLElement,touch:boolean,caption:Caption) {
  const offer=element(root,".rg-offer");
  const price=element(offer,".rg-price");
  const itemDetail=element(offer,"span"),purchase=element(offer,"b");
  return (state:GameState)=>{
    const item=state.rescue||state.rescueTarget?.ready?null:state.offer;
    setHidden(offer,!item);
    if(item){
      const verb=state.tradeAction,required=prerequisite(state,item);
      caption(price,priceLabel(state,item));
      const shortcut=!touch&&item.shop==="I"?"第 "+item.id+" 招 · ":"";
      const description=shortcut+item.detail;
      if(itemDetail.textContent!==description)itemDetail.textContent=description;
      caption(purchase,required?"先买"+required:verb?(touch?"点「"+verb+"」":"E "+verb):"已装备");
    }
    return !!item;
  };
}

export function createWallet(root:HTMLElement){
  const top=element(root,'.rg-top'),coin=element(top,'.rg-coin'),heart=element(top,'.rg-heart');
  const display=element<SVGSVGElement>(coin,'.rg-coin-count');
  return (state:GameState)=>{
    const coins=String(Math.max(0,Math.floor(state.coins||0)));
    if(coin.dataset.amount!==coins){
      coin.dataset.amount=coins;
      coin.setAttribute('aria-label',coins+' 豆豆币');
      drawDigits(display,'◎'+coins);
    }
    updateHealth(heart,state);
  };
}

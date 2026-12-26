import type {ScreenMarkers} from '../runtime/screen-markers.ts';
// Fixed pen strokes keep the ink still as the cue follows the player.
// Single keys share the same 48-unit drawing in the HUD and at full size.
const letters:Record<string,string>={
  A:'M13 36 Q18 20 24 11 L26 12 Q31 25 35 35 M17 28 L31 27',
  D:'M16 12 Q17 24 16 36 M15 12 C39 9 39 35 17 36',
  E:'M32 12 L16 13 Q17 24 16 36 L33 35 M17 24 L29 23',
  F:'M17 36 Q18 24 17 13 L34 12 M17 24 L29 23',
  H:'M15 12 Q16 23 15 36 M33 11 L32 36 M15 25 Q21 23 33 23',
  M:'M11 36 L14 12 Q19 19 24 28 L34 11 L36 36',
  N:'M14 36 L15 12 Q25 24 33 36 L34 11',
  P:'M16 36 L16 13 C39 6 38 29 17 26',
  R:'M16 36 L16 13 C37 7 39 28 17 25 M24 25 L34 36',
  S:'M32 15 C26 8 14 12 15 18 C15 24 33 22 33 29 C33 37 19 39 14 33',
  T:'M12 13 Q23 12 36 12 M24 13 L23 36',
  V:'M13 12 Q17 24 23 36 L35 11',
  W:'M10 12 L16 36 L24 17 Q28 28 31 36 L38 11',
  X:'M14 12 L34 36 M34 11 Q25 25 14 36',
  1:'M17 18 L25 12 L24 36 M17 36 L31 36',
  2:'M15 18 C18 7 37 11 31 21 Q28 27 15 35 L34 35',
  3:'M15 15 C29 6 42 15 22 23 C40 21 34 43 15 34',
  4:'M26 11 L13 28 L36 27 M30 15 L29 37',
};
const frame='M8 5 Q20 4 37 4 Q44 4 43 10 L44 37 Q44 43 39 43 Q25 42 10 44 Q4 44 5 38 L4 12 Q4 5 10 5 L16 5';
const retrace='M5 28 L6 39 Q6 43 12 42 L21 42 M28 6 L39 5 Q42 5 42 10 L42 17';
const wide='M11 5 Q41 3 82 4 Q88 4 87 12 L88 37 Q88 43 82 43 Q51 42 11 44 Q4 44 5 37 L4 12 Q4 4 12 5 L22 5';
const words:Record<string,string>={
  Shift:'M26 15 C20 9 11 13 12 18 C12 23 28 22 27 30 C26 37 16 37 11 33 M33 12 L32 36 Q34 20 42 21 Q46 22 44 35 M51 20 L50 35 M51 13 L51 14 M58 36 L59 18 Q59 11 65 12 M55 22 L65 21 M73 14 L72 30 Q72 38 80 34 M68 21 L80 20',
  Esc:'M35 12 L19 13 L18 36 L35 35 M19 24 L32 23 M54 21 C49 16 40 18 41 23 C42 27 55 26 55 31 C55 36 46 38 40 34 M74 20 C64 14 56 35 68 35 Q71 36 75 32',
};
function inkKey(label:string){
  const long=label.length>1,d=long?words[label]:letters[label];
  return `<svg viewBox="0 0 ${long?92:48} 48" preserveAspectRatio="none" aria-hidden="true"
    stroke="#fff" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path stroke-width="3.5" d="${long?wide:frame}"/>
    <path stroke-width="1.3" d="${retrace}"/>
    ${d?`<path stroke-width="${long?3.4:4.6}" d="${d}"/>`:''}
  </svg>`.replace(/>\s+</g,'><');
}

// Only the local pen strokes above and below enter this parser. Reuse
// a detached SVG for repeated labels instead of parsing on each HUD update.
const stamps=new Map<number|string,Element>();
function stamp(id:number|string,markup:()=>string){
  if(!stamps.has(id)){
    const sheet=new DOMParser().parseFromString(markup(),'text/html');
    stamps.set(id,sheet.body.firstElementChild!);
  }
  return stamps.get(id)!.cloneNode(true);
}
export function keycap(label:string){
  const key=document.createElement('kbd');
  key.textContent=label; // Keep the real key name for assistive technology.
  if(letters[label]||words[label])key.className='rg-letter';
  if(label.length>1)key.classList.add('rg-wide');
  key.append(stamp(label,()=>inkKey(label)));
  return key;
}

// The bear has one heart. The notch grows into a lightning-shaped
// fracture, then the two red halves separate along that same line.
const outline='M36 17 C23 0 2 10 6 28 Q8 40 35 58 C51 48 65 37 66 23 C68 8 48 1 36 17 Z';
const crack=['M36 17 L30 24 38 26 35 32','M36 17 L29 25 39 28 31 38 40 40 35 50'];
const slashLeft='M11 26 L24 13 M13 33 L29 17 M16 38 L27 27 M21 43 L31 32 M26 48 L30 44';
const slashRight='M43 22 L54 11 M43 32 L61 15 M44 40 L63 21 M43 48 L60 31';
function redPencil(d:string,hatching:string,detail:string){
  return `<path d="${d}" stroke="#fff" stroke-width="7"/>
    <path class="heart-depth" d="${d}" transform="translate(0 2)" stroke="#542a22" stroke-width="3.3" fill="#ad3141"/>
    <path d="${d}" stroke="#542a22" stroke-width="3.3" fill="#ed5241"/>
    <path d="${hatching}" stroke="#b91f24" stroke-width="2.6"/>
    <path d="${detail}" stroke="#ffedc2" stroke-width="3.1"/>`;
}
export function brokenHeart(stage:number){
  const split=stage===3;
  const body=split?`
    <g class="heart-left" transform="translate(-3 0) rotate(-13 20 30)">
      ${redPencil('M35 17 C23 0 2 10 6 28 Q8 40 34 58 L39 41 30 38 38 28 28 25Z',slashLeft,'M12 23 Q13 15 21 14')}
    </g>
    <g class="heart-right" transform="translate(3 0) rotate(13 52 30)">
      ${redPencil('M37 17 C48 1 68 8 66 23 C65 37 51 48 36 58 L41 40 32 37 40 27 31 24Z',slashRight,'M50 13 Q55 11 58 16')}
    </g>
    <path d="M31 7 L28 1 M40 6 L44 1 M-4 13 L-8 9 M76 35 L81 31" stroke="white" stroke-width="3.1"/>`:
    `${redPencil(outline,slashLeft+' '+slashRight,'M12 23 Q13 15 21 14 M50 13 L55 14')}
     <path class="${stage===1?'heart-nick':'heart-lightning'}" d="${crack[stage-1]}" stroke="#552620" stroke-width="6.7"/>
     <path d="${crack[stage-1]}" stroke="#fff4de" stroke-width="2.7"/>`;
  return `<svg class="rg-broken-heart" viewBox="-9 -2 90 68" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
}

interface Heart {name:string;heartTime:number;heartStage:number}
export function heartOverlays(root:HTMLElement,markers:ScreenMarkers){
  const views=new Map<Heart,HTMLDivElement>();
  return (bears:Heart[]=[],visible:boolean)=>{
    for(const b of bears){
      const p=markers.get(b);
      let el=views.get(b);
      if(!visible||!p||!b.heartTime||!b.heartStage){
        if(el&&!el.hidden)el.hidden=true;
        continue;
      }
      if(!el){
        el=document.createElement('div');el.className='rg-heart-hit';
        el.setAttribute('role','img');
        root.append(el);views.set(b,el);
      }
      if(el.hidden)el.hidden=false;
      if(el.dataset.stage!==String(b.heartStage)){
        el.dataset.stage=String(b.heartStage);
        el.setAttribute('aria-label',b.name+['','的心出现裂口','的心裂纹加深','的心碎开，正在逃跑'][b.heartStage]);
        el.replaceChildren(stamp(b.heartStage,()=>brokenHeart(b.heartStage)));
      }
      const t=1-b.heartTime/1.1;
      el.style.setProperty('--pin-x',100*p.x+'%');el.style.setProperty('--pin-y',100*p.y+'%');
      el.style.opacity=String(Math.min(1,b.heartTime/.25));
      const size=.96+Math.sin(Math.min(1,t*5)*Math.PI)*.25;
      el.style.transform=`translate(-50%,-${90+t*58}%) scale(${size})`;
    }
  };
}

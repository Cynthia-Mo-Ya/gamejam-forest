// Key and touch share a short, winged brass keycap. Its outline stays
// readable against both tree shadows and bright ground.
export function springBadge(touch){
  const glyph=touch?
    '<path d="M34 35 43 25l8 9m-8-8v17M34 24l9-9 8 9" stroke="#203c35" stroke-width="4.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>':
    '<g fill="none" stroke="#20392e" stroke-width="4.8"><ellipse cx="42" cy="29" rx="8.3" ry="10.4"/><path d="m45 35 7 7" stroke-linecap="round"/></g>';
  return `<svg viewBox="0 0 86 62" aria-hidden="true">
    <defs>
      <linearGradient id="rg-key" x2="0" y2="1"><stop stop-color="#fff7ba"/><stop offset=".62" stop-color="#ffda4a"/><stop offset="1" stop-color="#ffac2e"/></linearGradient>
      <g id="rg-fin" stroke-linejoin="round">
        <path d="M24 26 4 18Q4 26 13 31l-5-1q2 9 13 10l-5 1q5 6 14 3" stroke="#183e33" stroke-width="4" fill="#fff4cd"/>
        <path d="m13 30 9 3m-4 7 6-1" stroke="#b48b4e" stroke-width="2"/>
      </g>
    </defs>
    <use href="#rg-fin"/><use href="#rg-fin" transform="translate(86 0) scale(-1 1)"/>
    <rect x="21" y="8" width="44" height="46" rx="15" fill="#ce691e" stroke="#14372f" stroke-width="4"/>
    <rect x="23" y="9" width="40" height="39" rx="13" fill="url(#rg-key)" stroke="#fff9cd" stroke-width="2.8"/>
    ${glyph}<path fill="white" d="M62 1l2.5 6L71 9l-6.5 2.3L62 18l-2.6-6.7L53 9l6.4-2z"/>
  </svg>`;
}

// The first nick grows into a zigzag, then the two halves pull apart.
// Each stage is an independent silhouette so the gap shows the world.
const cracks=[
  'M36 17 31 24 37 26 35 33 43 24 37 22 40 16',
  'M36 17 28 27 37 31 30 41 40 43 35 52 46 39 37 37 45 28 36 25 41 16'
];
export function brokenHeart(stage){
  const fill=stage===3?'#fb555d':'#ff5662';
  const edge='stroke="#562732" stroke-width="3" stroke-linejoin="round"';
  const body=stage<3?
    `<path d="M36 17C23 0 4 9 5 25Q6 41 36 59Q66 41 67 25C68 9 49 0 36 17Z" fill="${fill}" ${edge}/>
     <path d="${cracks[stage-1]}Z" fill="#57232d"/>`:
    `<path class="shard-left" d="M32 17C19 1 0 10 2 26Q4 42 29 58L34 43 23 40 31 29 23 26Z" fill="${fill}" ${edge}/>
     <path class="shard-right" d="M42 14C57 0 73 12 70 28Q66 42 37 59L43 40 33 37 42 26 34 23Z" fill="${fill}" ${edge}/>`;
  return `<svg viewBox="-6 0 84 68" aria-hidden="true">${body}
    <path d="M${stage===3?10:13} 23q2-8 10-8" stroke="#fff4d5" stroke-width="4.8" stroke-linecap="round" fill="none"/>
    <path d="M47 45q9-5 13-14" stroke="#b22443" stroke-width="4" stroke-linecap="round" fill="none"/>
  </svg>`;
}

export function heartOverlays(root){
  const views=new Map();
  return (bears=[],visible)=>{
    for(const b of bears){
      const p=b.heartScreen;
      let el=views.get(b);
      if(!visible||!p||!b.heartTime||!b.heartStage){
        if(el)el.hidden=true;
        continue;
      }
      if(!el){
        el=document.createElement('div');el.className='rg-heart-hit';
        root.append(el);views.set(b,el);
      }
      el.hidden=false;
      if(el.dataset.stage!==String(b.heartStage)){
        el.dataset.stage=String(b.heartStage);
        el.innerHTML=brokenHeart(b.heartStage);
      }
      // Move in simulation time so the last hit follows the fleeing bear
      // even on a slow frame or with the pause menu open.
      const t=1-b.heartTime/1.1;
      el.style.left=100*p.x+'%';el.style.top=100*p.y+'%';
      el.style.opacity=Math.min(1,b.heartTime/.25);
      const size=.96+Math.sin(Math.min(1,t*5)*Math.PI)*.25;
      el.style.transform=`translate(-50%,-${90+t*58}%) scale(${size})`;
    }
  };
}

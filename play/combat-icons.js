const heart=`M32 54C14 44 8 35 8 24c0-8 5-13 12-13 5 0 9 3 12 7 3-4 7-7 12-7 7 0 12 5 12 13 0 11-6 20-24 30Z`;
const body=`<path class="heart-depth" d="${heart}" transform="translate(0 2)"/><path class="heart-body" d="${heart}"/><path class="heart-glint" d="M17 20q4-5 9-2"/>`;

// The original pencil note is followed literally: one nick, one lightning
// split, then two genuinely separated halves rather than extra crack lines.
export function brokenHeart(stage){
  if(stage===3)return `<svg class="rg-broken-heart" viewBox="0 0 64 64" aria-hidden="true">
    <path class="heart-piece heart-depth heart-left" transform="translate(-3 2)" d="M29 54C14 44 8 35 8 24c0-8 5-13 12-13 5 0 8 3 11 7l-4 9 6 4-5 10 5 4Z"/>
    <path class="heart-piece heart-left" transform="translate(-3 0)" d="M29 54C14 44 8 35 8 24c0-8 5-13 12-13 5 0 8 3 11 7l-4 9 6 4-5 10 5 4Z"/>
    <path class="heart-piece heart-depth heart-right" transform="translate(3 2)" d="M35 54c15-10 21-19 21-30 0-8-5-13-12-13-5 0-8 3-11 7l4 8-6 6 5 7-5 10Z"/>
    <path class="heart-piece heart-right" transform="translate(3 0)" d="M35 54c15-10 21-19 21-30 0-8-5-13-12-13-5 0-8 3-11 7l4 8-6 6 5 7-5 10Z"/>
    <path class="heart-glint" transform="translate(-3 0)" d="M17 20q4-5 9-2"/>
  </svg>`;
  const notch=stage===1?'<path class="heart-nick" d="m32 17-3 7 4 3-3 5 7-8-4-3 3-4Z"/>':
    '<path class="heart-lightning" d="m32 17-6 12 7 4-6 12 12-15-7-4 6-9Z"/>';
  return `<svg class="rg-broken-heart" viewBox="0 0 64 64" aria-hidden="true">
    ${body}${notch}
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
      const t=1-b.heartTime/1.1;
      el.style.left=100*p.x+'%';el.style.top=100*p.y+'%';
      el.style.opacity=Math.min(1,b.heartTime/.25);
      const size=.96+Math.sin(Math.min(1,t*5)*Math.PI)*.25;
      el.style.transform=`translate(-50%,-${90+t*58}%) scale(${size})`;
    }
  };
}

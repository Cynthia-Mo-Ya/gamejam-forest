// Paper-map combat marks: compact hand-drawn layers keep their shape against
// both grass and shadow without reverting to glossy game-button chrome.
export function springBadge(touch){
  const glyph=touch?
    `<path class="push-hand" d="M25 45c-6 0-10-4-10-10V27c0-3 4-3 5-1l3 4V19c0-3 4-3 4 0v10V16c0-3 4-3 4 0v13V19c0-3 4-3 4 0v12l3-4c2-2 5 0 3 3l-7 9v1c0 3-3 5-7 5Z"/>`:
    `<text class="key-q" x="32" y="43">Q</text>`;
  return `<svg class="rg-combat-badge" viewBox="0 0 64 64" aria-hidden="true">
    <rect class="badge-outline" x="5" y="5" width="54" height="54" rx="16"/>
    <rect class="badge-cream" x="6.7" y="6.7" width="50.6" height="50.6" rx="14"/>
    <path class="badge-base" d="M8.5 20Q8.5 8.5 20 8.5h24Q55.5 8.5 55.5 20v25Q55.5 55.5 44 55.5H20Q8.5 55.5 8.5 45Z"/>
    <path class="badge-lip" d="M8.5 43Q19 46 32 45t23.5-2v2Q55.5 55.5 44 55.5H20Q8.5 55.5 8.5 45Z"/>
    <path class="badge-glint" d="M15 17q5-5 11-4"/>
    ${glyph}
  </svg>`;
}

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

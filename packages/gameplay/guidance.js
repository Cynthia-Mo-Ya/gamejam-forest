import {yellowLine,noiseWarning} from './harvest.ts';
// Horizontal bearing, measured clockwise from the camera's actual view.
// The player can turn around, change shoulders or look out a side window.
export function bearing(east,south,yaw,width,height,touch=false){
  const right=south*Math.cos(yaw)-east*Math.sin(yaw);
  const forward=east*Math.cos(yaw)+south*Math.sin(yaw);
  const angle=Math.atan2(right,forward);
  const dx=Math.sin(angle),dy=-Math.cos(angle);
  const mx=width/2,my=height/2;
  const side=touch?36:43;
  const top=height<460?73:91;
  const bottom=height<460?58:82;
  const a=Math.max(1,mx-side)/Math.max(1e-8,Math.abs(dx));
  const b=Math.max(1,my-(dy<0?top:bottom))/Math.max(1e-8,Math.abs(dy));
  const radius=Math.min(a,b);
  const edge=a<b?(dx<0?'left':'right'):(dy<0?'top':'bottom');
  let x=mx+dx*radius,y=my+dy*radius;
  // Thumb controls occupy the two lower corners. Slide the small badge along
  // the safe edge rather than covering steering, jump or drop.
  if(touch&&y>height-142){
    if(edge==='right'||edge==='left')y=Math.min(y,Math.max(my,height-153));
    else if(edge==='bottom')x=Math.min(width-Math.min(198,mx-10),Math.max(Math.min(156,mx),x));
  }
  return {x,y,angle,edge};
}

// Skipping the lesson only affects the current game.
export function needsIntro(profile,customScene){
  return !customScene&&profile!=='#full-progress';
}

export const inTutorial=s=>s.tutorial&&!s.trips;
const leavingCabin=s=>!s.leftHome&&!s.canCut;
const tripArt=['exit','fell','lift','haul','sell'];

export function objective(s,touch){
  if(!inTutorial(s)||s.rescueTarget||s.rescue||s.defeat||s.passenger||s.boardAction==='搭车')return;
  const stage=s.target?.stage;
  if(!stage||stage>4||s.shop||s.cableAction||s.onBed||s.axe===6)return;
  // The dotted route always reads state.target; keep the action text steady.
  const show=(n,title,keys,finger=keys)=>[n,title,touch?finger:keys];
  const find=(n,title,place)=>show(n,title,'跟着地面虚线靠近'+place);
  if(s.atMirror){
    // A fresh, empty-handed player starts facing the glass after editing.
    if(stage===1&&!s.leftHome&&!s.axe)return show(1,'走出木屋','移动鼠标转身，按 W 沿虚线出门','右侧滑动转身，推左摇杆出门');
    return;
  }
  if(s.tradeAction==='交货')return show(4,'交出第一根木头','按 E 卖给收木场','点「交货」卖给收木场');
  if(s.carrying||s.cargo.length){
    const title='运到收木场';
    if(s.carrying&&s.boardAction==='上板')return show(3,title,'按 F 扛木上板','点「上板」扛木滑行');
    if(!s.carrying&&!s.driving&&s.boardAction==='上车')return show(3,title,'按 F 上车','点「上车」');
    return find(3,title,s.target.board?'滑板':!s.carrying&&!s.driving?'货车':'收木场');
  }
  if(stage===2){
    const title='扛起原木';
    if(s.woodAction==='抬起')return show(2,title,'按右键抬起','点「抬起」');
    if(s.drops.some(d=>d.falling))return show(2,title,'退后一步，等树倒稳');
    return find(2,title,'原木');
  }
  if(stage!==1||s.driving)return;
  if(leavingCabin(s))return show(1,'走出木屋','按 W 前进，移动鼠标环视','推左摇杆前进，右侧拖动环视');
  const title='砍倒第一棵树';
  if(s.canCut){
    if(s.skating)return show(1,title,'按 F 下板','点「下板」');
    const warning=noiseWarning(s);
    if(warning)return show(1,title,warning);
    if(s.stopCut||s.prediction?.level>=yellowLine&&s.noise>0)
      return show(1,title,'先停手，等噪声降低');
    return show(1,title,'按住左键，连点更快','按住「出拳」，连点更快');
  }
  if(s.tryAttack)return show(1,title,'按 1 攻击 · 沿虚线找树','点「顶开」· 沿虚线找树');
  return find(1,title,'树干');
}

export function guidance(root,touch,caption){
  const popup=root.querySelector('.rg-guide'),label=popup.querySelector('small');
  const illustration=popup.querySelector('.rg-badge use');
  const title=popup.querySelector('strong'),message=popup.querySelector('p');
  const steps=popup.querySelectorAll('i');
  const markers=[root.querySelector('.rg-bearing')];
  const team=root.querySelector('.rg-team');
  function edgeMarker(dx,dy,yaw){
    const p=bearing(dx,dy,yaw,root.clientWidth,root.clientHeight,touch);
    if(team&&!team.hidden){
      // Slide the marker clear of a tall roster without changing its bearing.
      const right=team.parentNode.offsetLeft+team.offsetWidth;
      const bottom=team.parentNode.offsetTop+team.offsetTop+team.offsetHeight;
      if(p.y<bottom+32&&p.x<right+46)p.x=Math.min(root.clientWidth/2,right+46);
    }
    return p;
  }
  function showRescues(s,yaw){
    let count=0;
    if(s.rescueTarget){
      const bounds=root.getBoundingClientRect();
      for(const target of s.rescueTargets){
        // Only the current interaction target gets an off-screen arrow.
        if(!target.screen&&target!==s.rescueTarget)continue;
        const dx=target.x-s.x,dy=target.y-s.y;
        let p;
        if(target.screen){
          // The canvas fills the viewport, while the HUD respects safe insets.
          const x=Math.max(46,Math.min(bounds.width-46,target.screen.x*innerWidth-bounds.left));
          const y=target.screen.y*innerHeight-bounds.top;
          p=y<90?{x,y:Math.max(0,y)+42,angle:0,edge:'top'}:{x,y,angle:Math.PI,edge:'head'};
        }else p=edgeMarker(dx,dy,yaw);
        if(count===markers.length){
          const next=markers[0].cloneNode(true);
          markers[0].after(next);
          markers.push(next);
        }
        const marker=markers[count++],range=marker.querySelector('span');
        if(marker.hidden)marker.hidden=false;
        marker.style.left=p.x+'px';
        marker.style.top=p.y+'px';
        marker.style.setProperty('--bearing',p.angle+'rad');
        if(marker.dataset.edge!==p.edge)marker.dataset.edge=p.edge;
        const text='救援 '+Math.round(Math.hypot(dx,dy))+' 米';
        if(range.textContent!==text)range.textContent=text;
      }
    }
    for(let i=count;i<markers.length;i++)if(!markers[i].hidden)markers[i].hidden=true;
  }
  let current='';
  return (s,yaw)=>{
    const step=objective(s,touch);
    if(popup.hidden===!!step)popup.hidden=!step;
    if(step){
      const [stage,heading,action]=step;
      if(current!==heading){
        current=heading;
        // Leaving the cabin and finding the first tree share step one.
        illustration.setAttribute('href','#trip-'+tripArt[stage===1&&leavingCabin(s)?0:stage]);
        label.textContent='首趟运木　'+stage+' / 4';
        steps.forEach((bar,i)=>bar.classList.toggle('on',i<stage));
        title.textContent=heading;
      }
      caption(message,action);
    }
    showRescues(s,yaw);
    return !!step;
  };
}

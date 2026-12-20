import {yellowLine} from './harvest.js';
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

export function objective(s,touch){
  if(s.rescueTarget||s.rescue||s.defeat||s.passenger||s.boardAction==="搭车")return;
  // The final hit ends the chase immediately. Leave the air above the
  // fleeing bear clear until its split-heart animation finishes.
  if(s.atMirror||s.bears?.some(b=>b.heartStage===3&&b.heartTime>0))return;
  const stage=s.target?.stage;
  if(!stage||s.trips||stage>4||s.driving||s.chase||s.shop||s.cableAction||s.trick||s.onBed||s.repelTime>0)return;
  const show=(title,keys,finger)=>[stage,title,touch?finger:keys];
  if(s.trialTime>0&&stage===1&&!s.beacon&&!s.carrying)return show('试试屁屁攻击','按 1 攻击','点「顶开」试一试');
  const find=(title,place)=>s.beacon?null:show(title,'按 T 点亮'+place+'的光柱','设置里点「光柱」找'+place);
  if(s.tradeAction==='交货')return show('交出第一根木头','按 E 卖给收木场','点「交货」卖给收木场');
  if(s.carrying){
    if(s.woodAction==='装车')return;
    if(s.boardAction==='上板')return show('带着木头上滑板','按 F 上板','点「上板」');
    if(s.target.board)return find('扛着木头去找滑板','滑板');
    return find('把木头送到山腰','收木场');
  }
  if(stage===2){
    if(s.drops.some(d=>d.falling))return show('等树倒下','先离树干远一点','先离树干远一点');
    if(s.woodAction==='抬起')return show('扛起原木','按右键抬起','点「抬起」');
    return find('靠近倒下的木头','原木');
  }
  if(s.canCut&&!s.skating){
    if(s.stopCut||s.noise>=yellowLine||s.prediction?.level>=yellowLine&&s.noise>0)
      return show('停手，别惊动熊','松开按键，等噪声降低','松开手指，等噪声降低');
    return show('砍倒第一棵树','按住左键，连点更快','按住「出拳」，连点更快');
  }
  if(s.boardAction==='上板'||s.skating||s.axe===6||s.drops.some(d=>d.falling))return;
  if(!s.leftHome&&!s.beacon)return show('走出木屋','按 W 前进，移动鼠标环视','推左摇杆前进，右侧拖动环视');
  return find('去砍第一棵树','树旁');
}

export function guidance(root,touch,caption){
  const popup=root.querySelector('.rg-guide'),label=popup.querySelector('small');
  const title=popup.querySelector('strong'),message=popup.querySelector('p');
  const steps=popup.querySelectorAll('i');
  const marker=root.querySelector('.rg-bearing'),range=marker.querySelector('span');
  const team=root.querySelector('.rg-team');
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let current='',animation;
  return (s,yaw)=>{
    const rescue=s.rescueTarget;
    const light=rescue||s.beacon;
    const distance=light?Math.hypot(light.x-s.x,light.y-s.y):0;
    marker.hidden=rescue?rescue.ready||distance<1.5:
      !!s.rescue||!light||distance<1.8||s.canCut&&light.stage===1&&distance<2.6||
      s.boardAction==='上板'&&!!light.board||s.tradeAction==='交货';
    if(!marker.hidden){
      marker.classList.toggle('to-rescue',!!rescue);
      const p=bearing(light.x-s.x,light.y-s.y,yaw,root.clientWidth,root.clientHeight,touch);
      if(rescue&&team&&!team.hidden){
        // Slide the marker clear of a tall roster without changing its bearing.
        const right=team.parentNode.offsetLeft+team.offsetWidth;
        const bottom=team.parentNode.offsetTop+team.offsetTop+team.offsetHeight;
        if(p.y<bottom+32&&p.x<right+46)p.x=Math.min(root.clientWidth/2,right+46);
      }
      marker.style.left=p.x+'px';
      marker.style.top=p.y+'px';
      marker.style.setProperty('--bearing',p.angle+'rad');
      marker.dataset.edge=p.edge;
      const text=(rescue?'救援 ':'')+Math.round(distance)+' 米';
      if(range.textContent!==text)range.textContent=text;
    }
    const step=objective(s,touch);
    popup.hidden=!step;
    if(!step){current='';return false}
    const [stage,heading,action]=step;
    if(current!==heading){
      current=heading;
      label.textContent='首趟运木　'+stage+' / 4';
      steps.forEach((bar,i)=>bar.classList.toggle('on',i<stage));
      title.textContent=heading;
      caption(message,action);
      animation?.cancel();
      if(!motion.matches){
        animation=popup.animate([
          {opacity:0,translate:'0 3px'},
          {opacity:1,translate:'0 0'}
        ],{duration:160,easing:'ease-out'});
      }
    }
    return true;
  };
}

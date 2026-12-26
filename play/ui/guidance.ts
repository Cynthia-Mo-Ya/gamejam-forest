import type {ScreenMarkers} from '../runtime/screen-markers.ts';
import type {Point} from '../../packages/core/math.ts';
import {objective,leavingCabin,type GuideState} from '../../packages/gameplay/guidance.ts';

interface HudState extends GuideState,Point {
  rescueTarget:Point|null;
  rescueTargets:Point[];
}
const tripArt=['exit','fell','lift','haul','sell'];

// Horizontal bearing, measured clockwise from the camera's actual view.
// The player can turn around, change shoulders or look out a side window.
export function bearing(east:number,south:number,yaw:number,width:number,height:number,touch=false){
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

export function guidance(root:HTMLElement,touch:boolean,caption:(element:HTMLElement,action:string)=>void,projections:ScreenMarkers){
  const popup=root.querySelector<HTMLElement>('.rg-guide')!,label=popup.querySelector('small')!;
  const illustration=popup.querySelector('.rg-badge use')!;
  const title=popup.querySelector('strong')!,message=popup.querySelector('p')!;
  const steps=popup.querySelectorAll('i');
  const markers=[root.querySelector<HTMLElement>('.rg-bearing')!];
  const team=root.querySelector<HTMLElement>('.rg-team');
  function edgeMarker(dx:number,dy:number,yaw:number){
    const p=bearing(dx,dy,yaw,root.clientWidth,root.clientHeight,touch);
    if(team?.parentElement&&!team.hidden){
      // Slide the marker clear of a tall roster without changing its bearing.
      const right=team.parentElement.offsetLeft+team.offsetWidth;
      const bottom=team.parentElement.offsetTop+team.offsetTop+team.offsetHeight;
      if(p.y<bottom+32&&p.x<right+46)p.x=Math.min(root.clientWidth/2,right+46);
    }
    return p;
  }
  function showRescues(s:HudState,yaw:number){
    let count=0;
    if(s.rescueTarget){
      const bounds=root.getBoundingClientRect();
      for(const target of s.rescueTargets){
        // Only the current interaction target gets an off-screen arrow.
        const projected=projections.get(target);
        if(!projected&&target!==s.rescueTarget)continue;
        const dx=target.x-s.x,dy=target.y-s.y;
        let p;
        if(projected){
          // The canvas fills the viewport, while the HUD respects safe insets.
          const x=Math.max(46,Math.min(bounds.width-46,projected.x*innerWidth-bounds.left));
          const y=projected.y*innerHeight-bounds.top;
          p=y<90?{x,y:Math.max(0,y)+42,angle:0,edge:'top'}:{x,y,angle:Math.PI,edge:'head'};
        }else p=edgeMarker(dx,dy,yaw);
        if(count===markers.length){
          const next=markers[0].cloneNode(true) as HTMLElement;
          markers[0].after(next);
          markers.push(next);
        }
        const marker=markers[count++],range=marker.querySelector('span')!;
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
  return (s:HudState,yaw:number)=>{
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

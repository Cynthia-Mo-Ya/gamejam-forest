import type {Ground} from '../../../packages/core/geography.ts';
import {random} from '../random.ts';
import {rect,white,whiteUV,type RoadBatch} from './roadside-batch.ts';
import {baleCenters,baleRise} from '../../../packages/world/roadside-collision.ts';

const {sin,cos,PI,abs}=Math,tau=2*PI;
// Bevels and rope grooves are part of the roll's silhouette. Only the loose
// strands are culled when the camera moves out of walking distance.
export function rolls(b:RoadBatch,detail:RoadBatch,ground:Ground){
  const r=random(813),n=32,palette=[0xffd153,0xffe6a3,0xffb92b,0xe38722];
  for(const [k,x] of baleCenters.entries()){
    // Match the longitudinal pitch of the bank without shifting either end.
    const h=ground(x,92)+.93,rise=baleRise(ground,x);
    const point=(a:number,d:number,z:number)=>{
      const radius=d*(1+.018*sin(5*a+k)+.013*cos(8*a)+.014*sin(3*a+2*z+k));
      return [x+radius*cos(a),h+rise*z+radius*sin(a),92+z];
    };
    const light=(a:number)=>.75+.24*sin(a);
    const bands=[[-1,.94],[-.93,1.025],[-.8,1.061],[-.69,1.03],[-.61,.99],[-.53,1.034],[-.41,1.067],
      [0,1.077],[.41,1.067],[.53,1.034],[.61,.99],[.69,1.03],[.8,1.061],[.93,1.025],[1,.94]];
    function wrap(profile:number[][],rope:boolean){
      for(let i=0;i<n;i++){
        const a=i*tau/n,u=(i+1)*tau/n;
        for(let j=1;j<profile.length;j++){
          const [s,rs]=profile[j-1],[t,rt,col]=profile[j];
          const patch=rope?whiteUV:rect(16+(1+s)*238,533+(n-i-1)*404/n,(t-s)*238,404/n);
          b.face([point(a,rs,s),point(a,rt,t),point(u,rt,t),point(u,rs,s)],col||white,patch,
            light(a)*(rope?1:.98-(rs<1?.18:0)));
        }
      }
    }
    wrap(bands,false);
    for(const sign of [-1,1]){
      const z=.61*sign,angle=1.86*k+sign*1.2;
      // A dark strap with two rolled hems and a braided centre.
      wrap([[-.086,1.024],[-.066,1.067,0x69361e],[-.047,1.076,0xf8ac58],
        [-.034,1.06,0x63351c],[.036,1.06,0x924924],[.048,1.076,0xe48832],[.067,1.067,0xf6b961],
        [.086,1.024,0x69361e]].map(([v,d,col])=>[v+z,d,col]),true);
      for(let j=0;j<68;j++){
        const a=j*tau/68;
        detail.face([point(a,1.064,z-.033),point(a+.031,1.064,z+.033),point(a+.065,1.064,z+.033),point(a+.035,1.064,z-.033)],0xd79242);
      }
      // Crossing knot and two free ends draped down the outside of the roll.
      const knotA=PI-.32-.08*sign-.16*k;
      function cord(points:number[][],radius:number){
        let prev;
        for(const [u,v,d] of points){
          const ring=[];
          for(let j=0;j<6;j++){
            const a=tau*j/6;
            ring.push(point(knotA+u,d+radius*cos(a),z+v+radius*sin(a)));
          }
          for(let j=0;prev&&j<6;j++){
            const l=(j+1)%6;
            detail.face([prev[j],prev[l],ring[l],ring[j]],j===1?0xd38935:0xa3622b);
          }
          prev=ring;
        }
        if(prev)detail.face(prev,0xfbd17a,Array<number[]>(6).fill(whiteUV[0]));
      }
      for(const side of [-1,1]){
        const ring=[];
        for(let j=0;j<=14;j++){
          const a=tau*j/14;
          ring.push([sin(a)*.078,side*(1-cos(a))*.101,1.11+.035*cos(a)+side*.032*sin(a)]);
        }
        cord(ring,.028);
        cord([[0,0,1.145],[.14,.07*side,1.14],[.29,.08*side,1.11],[.45+.058*side,.122*side,1.15]],.025);
      }
      // Corrugated binding, softened rim, and a slightly recessed core.
      const radial=[[0,.969],[.15,1.004],[.21,.989],[.32,1.009],[.4,.994],[.54,1.01],
        [.61,.994],[.72,1.01],[.79,.995],[.89,1.009],[.94,1]];
      const endPoint=(a:number,d:number,v:number)=>point(a,d,sign*(v+.013*sin(5*a+k)*d));
      const uv=(a:number,d:number)=>[256+250*cos(a+angle)*d,256+250*sin(a+angle)*d];
      for(let i=0;i<n;i++){
        const a=i*tau/n,u=(i+1)*tau/n;
        for(let j=1;j<radial.length;j++){
          const [d,v]=radial[j-1],[e,w]=radial[j];
          b.face([endPoint(a,d,v),endPoint(a,e,w),endPoint(u,e,w),endPoint(u,d,v)],white,
            [uv(a,d),uv(a,e),uv(u,e),uv(u,d)],.91+.15*e*sin(a));
        }
      }
      for(let j=0;j<112;j++){
        const a=tau*r(),d=j<52?.89+.06*r():.18+.7*r();
        const u=a+(.035+r()*.14)/d,drift=r()*.09-.02;
        const start=endPoint(a,d,.997),mid=endPoint((a+u)*.5,d+.5*drift,1.038);
        const edge=endPoint((a+u)*.5,d+.5*drift+.015+r()*.022,1.038);
        const tip=endPoint(u,d+drift,1.022+r()*.06);
        detail.face([start,mid,edge],palette[j%4]);detail.face([edge,mid,tip],palette[j%4]);
      }
    }
    // Tufts break the contour at both rolled edges and between the ties.
    for(let j=0;j<134;j++){
      const a=r()*tau,u=a+.045+r()*.17,z=(r()-.5)*1.93;
      if(abs(abs(z)-.61)<.105)continue;
      const d=abs(z)>.89?1.024:1.061;
      detail.face([point(a,d-.026,z),point(a+.07,d+.04,z+.027),point(u,d+.066,z+r()*.063),point(a+.07,d+.04,z)],palette[j%4]);
    }
  }
}

// Turned timber, painted collars, and cut ends use a common stepped profile.

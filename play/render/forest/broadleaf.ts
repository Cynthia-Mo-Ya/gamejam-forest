import type {TreeShape,TreeSurface} from './tree-model.ts';
import type {paint} from './needles.ts';
import * as T from '../../vendor/three.module.min.js';

const {sin,cos,PI}=Math;

// The first two quarters paint the leafy heart of a bough. The last two
// retain sky between open sprays and the smaller, hanging branch tips.
export function broadMap(kind:string,paintTexture:typeof paint) {
  return paintTexture(512,(ctx,rand,stroke,gray)=>{
    const maple=kind==='maple', birch=kind==='birch';
    function leaf(x:number,y:number,angle:number,length:number,value:number) {
      ctx.save(); ctx.translate(x,y); ctx.rotate(angle);
      ctx.scale(length*(.88+rand()*.24),length);
      // Draw the two sides separately, like two brushstrokes along a fold.
      for(const side of [-1,1]) {
        ctx.save(); ctx.scale(side,1);
        ctx.beginPath(); ctx.moveTo(0,0);
        if(maple) {
          ctx.lineTo(.4,-.05); ctx.lineTo(.32,-.2);
          ctx.lineTo(.61,-.48); ctx.lineTo(.45,-.47);
          ctx.lineTo(.47,-.66); ctx.lineTo(.17,-.49);
          ctx.lineTo(.22,-.84); ctx.lineTo(.12,-.8);
          ctx.lineTo(0,-1);
        } else if(birch) {
          ctx.bezierCurveTo(.26,-.06,.4,-.23,.32,-.43);
          ctx.lineTo(.29,-.4); ctx.lineTo(.25,-.64);
          ctx.lineTo(.22,-.59); ctx.lineTo(0,-1);
        } else {
          ctx.bezierCurveTo(.05,-.3,.33,-.12,.28,-.36);
          ctx.bezierCurveTo(.12,-.46,.41,-.4,.36,-.61);
          ctx.bezierCurveTo(.34,-.74,.19,-.64,.17,-.73);
          ctx.bezierCurveTo(.24,-.91,.11,-1,0,-1);
        }
        ctx.lineTo(-.016,-.46); ctx.closePath();
        ctx.fillStyle=gray(value-side*10); ctx.fill();
        ctx.restore();
      }
      if(rand()<.48) stroke(-.03,-.07,.015,-.57,.069,value+27);
      ctx.restore();
    }

    for(let tile=0;tile<4;tile++) {
      ctx.save();
      ctx.translate(128+256*(tile%2),128+256*(tile>>1));
      if(tile<2) {
        // Overlap the marks towards the centre, with larger broken shapes
        // around the outline. Leave a margin for texture minification.
        ctx.beginPath(); ctx.ellipse(0,0,59,55,.3,0,2*PI);
        ctx.fillStyle=gray(185); ctx.fill();
        for(let j=0;j<38;j++) {
          const a=j*2.4+rand()*.38,t=j/37;
          const d=(.81+rand()*.29)*(64-56*t);
          const y=-cos(a)*d, size=36+rand()*21;
          leaf(sin(a)*d,y,a+(rand()-.5)*1.2,size,179+rand()*47+t*13-y*.16);
        }
      } else {
        // Each outlying spray follows a real fork and tapers to one terminal leaf.
        for(let j=0;j<3;j++) {
          const dx=(j-1)*(59+rand()*9),dy=j===1?-145:-86-rand()*35;
          const x=(j-1)*3,y=84, a=Math.atan2(dx,-dy);
          ctx.lineCap='round'; ctx.lineWidth=4.25;
          ctx.strokeStyle=gray(137);
          ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+dx,y+dy); ctx.stroke();
          for(let k=0;k<5;k++) {
            const side=k%2?1:-1, t=.24+k*.155;
            const length=(41+rand()*19)*(1-.13*t);
            leaf(x+dx*t,y+dy*t,a+side*(.74+rand()*.58),length,173+rand()*54+18*t);
          }
          leaf(x+dx*.96,y+dy*.96,a,38+rand()*15,218+rand()*26);
        }
      }
      ctx.restore();
    }
  });
}

function radial(a:number,r:number,y:number) { return new T.Vector3(cos(a)*r,y,sin(a)*r); }

// Anchor each clump to a fork of the woody mesh. Spread the painted sprays
// over an ellipsoidal volume, curving the corners back into the foliage.
export function broadCrown(kind:string,spec:TreeShape,mesh:TreeSurface,seeded:(value:number)=>()=>number,distant=false) {
  const birch=kind==='birch', maple=kind==='maple', h=spec.height;
  const rand=seeded(birch?91:maple?73:306);
  const palette=spec.leaves.map(c=>new T.Color(c));
  function clump(center:T.Vector3,angle:number,size:number) {
    const radius=birch?1.25:maple?1.48:1.65;
    const stretch=new T.Vector3(radius,birch ? 1.13 : maple ? .98 : .8,radius*.95).multiplyScalar(size);
    const level=(center.y-4)/(h-4), base=palette[rand()<.45?0:1].clone();
    base.lerp(palette[2],.12+.26*level);
    const offset=angle+rand()*PI;
    function spray(a:number,elevation:number,roll:number,tip:boolean) {
      const normal=radial(a,cos(elevation),sin(elevation));
      const across=radial(a+PI/2,1,0), vertical=radial(a,-sin(elevation),cos(elevation));
      across.applyAxisAngle(normal,roll); vertical.applyAxisAngle(normal,roll);
      const tile=(tip?2:0)+(rand()<.5?1:0),rows=tip||distant?2:3,cols=distant?2:3;
      const scale=tip ? .63+rand()*.13 : .76+rand()*.21;
      const color=base.clone().lerp(palette[Math.floor(rand()*4)],.57);
      if(maple) color.g*=tip?1.03:.78;
      const tone=(.91+level*.39)*(.88+rand()*.28);
      for(let j=0;j<rows;j++) {
        const head=mesh.vertices.length/3, v=j/(rows-1), y=2*v-1;
        for(let i=0;i<cols;i++) {
          const u=i/(cols-1),x=2*u-1;
          // At long range a single card fits the mean curve of the spray.
          // Preserve every painted tip, atlas tile and seeded fork.
          const depth=tip ? .66+.34*y-(distant?.105:.21*x*x) : distant?.38:.58-.20*(x*x+y*y);
          const point=normal.clone().multiplyScalar(depth)
            .addScaledVector(across,x*scale).addScaledVector(vertical,y*scale*(tip?1.19:.96));
          const n=point.clone().addScaledVector(normal,.23).normalize();
          const light=1.07+.18*n.y+(tip ? .17 : 0);
          n.y+=.76; n.normalize();
          point.multiply(stretch).add(center);
          point.y=Math.max(2.89,point.y);
          mesh.point(point,n,color,tone*light,(u+tile%2)/2,(v+1-(tile>>1))/2);
        }
        if(j) mesh.strip(head-cols,cols);
      }
    }
    // Interleave upper and lower surfaces and close the two poles. Outlying
    // twigs droop on a birch and turn towards the sky on a maple or an oak.
    for(let i=0;i<5;i++) {
      spray(offset+i*PI*.4+(rand()-.5)*.34,(i%2?1:-1)*(.12+rand()*.48),rand()*PI*2,false);
    }
    spray(offset,1.34,rand()*PI*2,false);
    spray(offset+.8,-1.23,rand()*PI*2,false);
    for(let i=0;i<7;i++) {
      const down=birch||i%2===0;
      spray(angle+(i-3)*.91,(down?-.82:-.14)+rand()*.57,(down?PI:0)+(rand()-.5)*2.23,true);
    }
  }
  const top=h*.84;
  for(let j=0;j<7;j++) {
    const a=j*2.4-.13, y=2.92+j*(top-3.65)/7+1.59;
    clump(radial(a,1.38+rand()*.34,y+(rand()-.5)*.28),a,.82+.37*rand());
  }
  clump(radial(0,.12,5.4),.19,1.19);
  for(let j=0;j<3;j++) {
    const a=.85+j*2*PI/3;
    clump(radial(a,.59+rand()*.44,h-1.34+rand()*.44),a,.85+rand()*.22);
  }
  clump(radial(.2,.31,h-.64),.27,birch ? .79 : 1);
  return mesh.geometry();
}

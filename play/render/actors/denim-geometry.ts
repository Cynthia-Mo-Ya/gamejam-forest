import * as T from '../../vendor/three.module.min.js';
import {ease} from '../../../packages/gameplay/denim-action.ts';

const {sin,cos,PI}=Math;

// All avatars have identical local-space cuts. Keep one set of rigid
// geometry for the life of the page, like the mittens in hands.js. Each
// actor still owns its materials, instance matrices and motion state.
function makePieces(){
  return {...clampGeometry(),...sweepGeometry(),arcs:windGeometry(),ray:new T.ConeGeometry(.063,.43,5)};
}
let pieces:ReturnType<typeof makePieces>|undefined;
export function denimGeometry(){
  return pieces??=makePieces();
}

// The clamp is a pair of flat, padded panels. The bevel and inset piping
// follow the same outline so the rim stays put as the panels compress.
function clampGeometry(){
  const shape=new T.Shape();
  shape.moveTo(-.32,-.46).lineTo(.32,-.46);
  shape.quadraticCurveTo(.45,-.46,.45,-.33).lineTo(.45,.17);
  shape.bezierCurveTo(.66,.34,.43,.57,0,.53);
  shape.bezierCurveTo(-.43,.57,-.66,.34,-.45,.17);
  shape.lineTo(-.45,-.33).quadraticCurveTo(-.45,-.46,-.32,-.46);
  const panel=new T.ExtrudeGeometry(shape,{depth:.09,bevelSegments:4,bevelThickness:.06,bevelSize:.052,curveSegments:10});
  panel.translate(0,0,-.045);
  const border=shape.getSpacedPoints(64).slice(0,-1).map(p=>new T.Vector3(p.x*.91,p.y*.91,.104));
  const piping=new T.TubeGeometry(new T.CatmullRomCurve3(border,true),72,.014,6,true);
  // The wide end sits inside the belt, tapering only at the moving pad.
  const fold=new T.CylinderGeometry(1,.46,1,24).rotateX(PI/2);
  const pocket=new T.Shape();
  pocket.moveTo(-.21,.12).lineTo(.21,.12).lineTo(.2,-.14).lineTo(0,-.24).lineTo(-.2,-.14).closePath();
  const patch=new T.ShapeGeometry(pocket).translate(0,0,.106);
  const hem=new T.BoxGeometry(.42,.025,.018).translate(0,.11,.11);
  return {panel,piping,fold,patch,hem};
}

// A single broad-rooted baton with a tapered tip. The four bias-cut seams
// share its surface profile and rotate with it throughout the sweep.
function sweepGeometry(){
  // A continuous section through the waistband. Only the outer tip
  // tapers away, so the root has no secondary neck at full extension.
  const radius=(u:number)=>(.278+.078*u+.028*(1-ease(u,0,.24)))*Math.sqrt(1-u**10);
  const profile=Array.from({length:49},(_,i)=>{
    const u=(1-cos(PI*i/48))/2;
    return new T.Vector2(radius(u),u);
  });
  profile.unshift(new T.Vector2(0,-.012));
  const geo=new T.LatheGeometry(profile,32);
  geo.rotateX(-PI/2);
  const points=geo.attributes.position,colors=[];
  for(let k=0;k<points.count;k++){
    // Tuck the root under the waistband without shifting the outer tip.
    const join=1-ease(-points.getZ(k),0,.2);
    points.setY(k,points.getY(k)+.093*join);
    points.setZ(k,points.getZ(k)+.025*join);
    const fade=.76+.72*ease(points.getY(k),-.13,.3);
    colors.push(fade,fade,fade);
  }
  geo.computeVertexNormals();
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const seams=[];
  for(let i=0;i<4;i++){
    const strip=new T.PlaneGeometry(1,1,20,2),p=strip.attributes.position;
    for(let k=0;k<p.count;k++){
      const u=k%21/20,a=(u-.5)*2.24;
      const z=.206+.185*i+.12*u+.014*sin(PI*u)*p.getY(k)*2;
      const r=radius(z)+.004;
      p.setXYZ(k,r*sin(a),r*cos(a),-z);
    }
    strip.computeVertexNormals();
    seams.push(strip);
  }
  return {baton:geo,seams};
}

function windGeometry(){
  const arcs=[];
  for(let i=0;i<3;i++){
    const geo=new T.PlaneGeometry(1,1,30,1),p=geo.attributes.position;
    for(let k=0;k<p.count;k++){
      const u=k%31/30,a=.19+u*(1.65-.35*i)+i*.21;
      const r=3.81-.32*i-.58*u+(k<31?.07:-.07)*sin(PI*u);
      p.setXYZ(k,-r*sin(a),.87+i*.27+u*.14,-r*cos(a));
    }
    arcs.push(geo);
  }
  return arcs;
}

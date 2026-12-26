import * as T from '../../vendor/three.module.min.js';

// Broken shafts of warm light between the trunks. The ribbons follow the
// direction of the key light and are occluded by real branches and actors.
export function canopyLight(props,direction){
  const haze=new T.Group();
  props.add(haze);
  const sheet=document.createElement('canvas');
  sheet.width=512;sheet.height=128;
  const ctx=sheet.getContext('2d');
  const gradient=ctx.createLinearGradient(0,0,0,128);
  for(const [point,opacity] of [[0,0],[.2,.98],[.61,.64],[1,0]])
    gradient.addColorStop(point,'rgba(255,255,255,'+opacity+')');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,512,128);
  ctx.globalCompositeOperation='destination-in';
  const rays=ctx.createLinearGradient(0,0,512,0);
  for(let i=0;i<=96;i++){
    const x=i/96;
    const opacity=Math.sin(Math.PI*x)**2*(.57+.21*Math.sin(26*x)+.16*Math.cos(47*x)+.06*Math.sin(95*x));
    rays.addColorStop(x,'rgba(255,255,255,'+opacity+')');
  }
  ctx.fillStyle=rays;
  ctx.fillRect(0,0,512,128);
  const map=new T.CanvasTexture(sheet);
  // A flat ribbon has no back layer to sort ahead of its front.
  const material=new T.MeshBasicMaterial({color:0xffdf9f,map,transparent:true,opacity:.19,
    depthWrite:false,fog:false,side:T.DoubleSide,forceSinglePass:true,blending:T.AdditiveBlending});
  const plane=new T.PlaneGeometry(1,1);
  const across=new T.Vector3(direction.y,-direction.x,0).normalize();
  const rotation=new T.Matrix4().makeBasis(across,direction,new T.Vector3().crossVectors(across,direction));
  for(const [x,z,width] of [[-1.65,1.5,2.2],[.42,-2.8,3.8],[4.8,.3,2.65],[8.3,-5,4.1]]){
    const streak=new T.Mesh(plane,material);
    streak.position.set(x,-.38,z).addScaledVector(direction,6.1);
    streak.setRotationFromMatrix(rotation);
    streak.scale.set(width,12.2,1);
    haze.add(streak);
  }
  const mote=document.createElement('canvas');
  mote.width=mote.height=64;
  const pen=mote.getContext('2d'),point=pen.createRadialGradient(32,32,0,32,32,32);
  point.addColorStop(0,'white');point.addColorStop(.22,'#fff9ce9c');point.addColorStop(1,'#fff4b800');
  pen.fillStyle=point;pen.fillRect(0,0,64,64);
  const flecks=new T.InstancedMesh(plane,new T.MeshBasicMaterial({
    map:new T.CanvasTexture(mote),transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }),52);
  flecks.frustumCulled=false;
  haze.add(flecks);
  const dot=new T.Object3D();
  return {
    hide(){haze.visible=false},
    move(t){
      if(!haze.visible)return;
      material.opacity=.26+.024*Math.sin(.8*t);
      for(let i=0;i<flecks.count;i++){
        const a=i*2.17+t*.45;
        dot.position.set(i*3.172%14-7+.33*Math.sin(a),.35+i*1.532%3.9+.27*Math.cos(1.8*a),i*2.362%8-5);
        dot.scale.setScalar((.036+(i*.057)%.054)*(.55+.45*Math.sin(2*a)));
        dot.updateMatrix();
        flecks.setMatrixAt(i,dot.matrix);
      }
      flecks.instanceMatrix.needsUpdate=true;
    }
  };
}

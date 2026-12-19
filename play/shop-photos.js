import * as T from './vendor/three.module.min.js';
import {copySkin} from './copy-skin.js';

const {PI,cos,sin}=Math;

// Render each store card once from the same geometry used in town.
// Preserve the valley canvas and use a small fixed-size offscreen buffer.
export function shopPhotos(renderer,vehicles,pets){
  const photos=new Map();
  const angles={1:[-26,17],3:[-17,15],4:[-33,19],5:[-36,23],6:[24,17]};
  return function get(id){
    if(photos.has(id))return photos.get(id);
    const pet=pets?.[id];
    const W=400,H=pet?360:252;
    const view=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,100);
    const light=new T.DirectionalLight(0xfff3de,2.34);
    light.position.set(3,6,-4);
    const back=new T.DirectionalLight(0xfff9ed,1.34);back.position.set(-4,5,2);
    const model=pet?copySkin(pet.scene):vehicles[id].clone(true);
    if(pet){
      // Pose a private skeleton. The display in the room must keep its own phase.
      model.visible=true;model.position.set(0,0,0);model.rotation.set(0,0,0);model.scale.setScalar(1);
      const mixer=new T.AnimationMixer(model);
      mixer.clipAction(pet.animations.find(c=>c.name==='Idle')).play();
      mixer.setTime(id==='Woodpecker'?.14:0);
      light.position.set(-3,6,5);light.intensity=1.55;back.position.set(4,4,-5);back.intensity=1.05;
    }
    view.add(model,new T.HemisphereLight(0xfffcf4,0xe2dbd2,pet?1.02:1.96),light,back);
    const [a,e]=(pet?[id==='Raccoon'?-34:id==='Naiwa'?-25:-18,9]:angles[id]).map(n=>n*PI/180);
    cam.position.set(sin(a)*cos(e),sin(e),(pet?1:-1)*cos(a)*cos(e)).multiplyScalar(25);
    cam.lookAt(0,0,0);cam.updateMatrixWorld();
    model.updateMatrixWorld(true);
    const box=new T.Box3(), p=new T.Vector3(), inv=new T.Matrix4();
    model.traverse(o=>{
      if(!o.isMesh)return;
      inv.multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld);
      const pos=o.geometry.getAttribute('position');
      for(let j=0;j<pos.count;j++)box.expandByPoint(o.getVertexPosition(j,p).applyMatrix4(inv));
    });
    const span=box.getSize(p),half=Math.max(span.x*H/W,span.y)*(pet?.575:.47/.89);
    box.getCenter(p);
    Object.assign(cam,{left:p.x-half*W/H,right:p.x+half*W/H,top:p.y+half,bottom:p.y-half});
    cam.updateProjectionMatrix();
    const rt=new T.WebGLRenderTarget(W,H,{samples:4});
    rt.texture.colorSpace=T.SRGBColorSpace;
    const old=renderer.getRenderTarget(), oldColor=renderer.getClearColor(new T.Color()), oldAlpha=renderer.getClearAlpha();
    const pixels=new Uint8Array(W*H*4);
    try{
      renderer.setRenderTarget(rt);renderer.setClearColor(0xfff4d8,1);renderer.render(view,cam);
      renderer.readRenderTargetPixels(rt,0,0,W,H,pixels);
    }finally{
      renderer.setRenderTarget(old);renderer.setClearColor(oldColor,oldAlpha);rt.dispose();
      if(pet)model.traverse(o=>o.skeleton?.dispose());
    }
    const c=document.createElement('canvas');c.width=W;c.height=H;c.setAttribute('aria-hidden','true');
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer),W,H),0,0);
    photos.set(id,c);return c;
  };
}

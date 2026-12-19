import {elevation} from './mountain.js';
import * as T from './vendor/three.module.min.js';
import {batchRigid} from './batch.js';

const {PI,cos,sin}=Math;
export function vehicleModel(vehicles,id){
  const cart=vehicles[id].clone(true);
  cart.updateMatrixWorld(true);
  const wheels=[];
  cart.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=true;
    if(o.name.startsWith('Wheel_'))wheels.push({part:o,radius:o.getWorldPosition(new T.Vector3()).y});
  });
  const anchor=name=>cart.getObjectByName(name)?.getWorldPosition(new T.Vector3()).toArray();
  const bed=anchor('Bed')||anchor('Pillion');
  const seat=anchor('Seat')||anchor('Stand');
  const trailer=cart.getObjectByName('Trailer');
  const gate=cart.getObjectByName('Tailgate');
  if(bed&&trailer)bed[1]-=trailer.position.y;
  cart.userData={seat,bed,deck:trailer,
    update(truck,dt,loaded){
      for(const wheel of wheels)wheel.part.rotation.z-=truck.speed*dt/wheel.radius;
      if(trailer)trailer.rotation.y=truck.bend||0;
      if(gate&&id===4)gate.rotation.z=loaded?PI/2:0;
    }
  };
  return cart;
}

// Place the logs in the actual open well, or across the rear cushion.
// These poses are visual only, preserving the demo's cargo accounting.
export function placeCargo(o,cart,id,i){
  const [x,y,z]=cart.userData.bed;
  o.scale.setScalar(.8);
  const side=i%2?.185:-.185;
  o.position.set(x,y+.175+.344*Math.floor(i/2),z+side);
  if(id===3){
    o.rotation.y=PI/2;
    o.position.set(x,y+.17+i*.33,z);
  }else if(id===4)o.position.x-=.295;
  else if(id===6){
    o.position.x+=i<2?2.25:i<4?0:-2.25;
    o.position.y=y+.17;
  }
}

// Render each store card once from the same geometry used on the road.
// Preserve the valley canvas and use a small fixed-size offscreen buffer.
export function vehiclePhotos(renderer,vehicles){
  const photos=new Map();
  const angles={1:[-26,17],3:[-17,15],4:[-33,19],5:[-36,23],6:[24,17]};
  return function get(id){
    if(photos.has(id))return photos.get(id);
    const W=400,H=252;
    const view=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,100);
    const light=new T.DirectionalLight(0xfff3de,2.34);
    light.position.set(3,6,-4);
    const back=new T.DirectionalLight(0xfff9ed,1.34);back.position.set(-4,5,2);
    const model=vehicles[id].clone(true);
    view.add(model,new T.HemisphereLight(0xfffcf4,0xe2dbd2,1.96),light,back);
    const [a,e]=angles[id].map(n=>n*PI/180);
    cam.position.set(sin(a)*cos(e),sin(e),-cos(a)*cos(e)).multiplyScalar(25);
    cam.lookAt(0,0,0);cam.updateMatrixWorld();
    model.updateMatrixWorld(true);
    const box=new T.Box3(), p=new T.Vector3(), inv=new T.Matrix4();
    model.traverse(o=>{
      if(!o.isMesh)return;
      inv.multiplyMatrices(cam.matrixWorldInverse,o.matrixWorld);
      const pos=o.geometry.getAttribute('position');
      for(let j=0;j<pos.count;j++)box.expandByPoint(p.fromBufferAttribute(pos,j).applyMatrix4(inv));
    });
    const span=box.getSize(p),half=Math.max(span.x*H/W,span.y)*.47/.89;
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
    }
    const c=document.createElement('canvas');c.width=W;c.height=H;c.setAttribute('aria-hidden','true');
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer),W,H),0,0);
    photos.set(id,c);return c;
  };
}

// A low wooden counter keeps the skateboard visible at eye level. The other
// four exhibits sit on the pavement, with painted corners instead of walls.
export function displayFleet(scene,vehicles,stands,contact){
  const lot=new T.Group();
  lot.name='Garage_Forecourt';
  scene.add(lot);
  const cube=new T.BoxGeometry(),materials=new Map();
  function piece(parent,color,x,y,z,w,h,d){
    if(!materials.has(color))materials.set(color,new T.MeshLambertMaterial({color}));
    const o=new T.Mesh(cube,materials.get(color));o.position.set(x,y,z);
    o.scale.set(w,h,d);o.castShadow=h>.04;o.receiveShadow=true;parent.add(o);
    return o;
  }
  const shade=new T.MeshBasicMaterial({map:contact,color:0x291604,transparent:true,opacity:.69,depthWrite:false});
  const plane=new T.PlaneGeometry(1,1);
  const finishes=new Map();
  for(const {id,x,y,yaw,length,width,offset,lift=0} of stands){
    const base=new T.Group();lot.add(base);
    base.position.set(x-96,elevation(x,y)+.004,y-64);base.rotation.y=-yaw;
    const model=vehicles[id].clone(true);
    // Lift the painted surfaces under the awning without changing the
    // material shared by the road model and the store thumbnails.
    model.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=o.receiveShadow=true;
      if(!finishes.has(o.material)){
        const finish=o.material.clone();
        finish.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * .24;');
        };
        finishes.set(o.material,finish);
      }
      o.material=finishes.get(o.material);
    });
    model.position.y=lift;base.add(model);
    const shadow=new T.Mesh(plane,shade);shadow.rotation.x=-PI/2;
    shadow.position.set(offset,.005,0);shadow.scale.set(length*1.33,width*1.85,1);base.add(shadow);
    const trim=new T.Group();base.add(trim);
    if(lift){
      piece(trim,0x604332,0,.35,0,1.1,.64,.52);
      for(const side of [-1,1]){
        for(let i=0;i<4;i++)piece(trim,i%2?0xb36b3c:0xc58145,0,.133+i*.15,side*.26,1.05,.142,.032);
        for(const end of [-1,1])piece(trim,0x225343,.54*end,.34,.243*side,.08,.68,.086);
      }
      piece(trim,0x225343,0,.058,0,1.23,.10,.61);
      piece(trim,0xedb961,0,.662,0,1.25,.046,.64);
      piece(trim,0x245749,0,.707,0,1.26,.046,.64);
      batchRigid(trim);continue;
    }
    for(const end of [-1,1])for(const side of [-1,1]){
      const a=offset+end*(length/2+.16),b=side*(width/2+.19);
      piece(trim,0xffe3a0,a-end*.20,.003,b,.47,.007,.07);
      piece(trim,0xffe3a0,a,.003,b-side*.16,.07,.007,.26);
    }
    batchRigid(trim);
  }
  return s=>{lot.visible=Math.hypot(s.x-stands[0].x,s.y-stands[0].y)<78};
}

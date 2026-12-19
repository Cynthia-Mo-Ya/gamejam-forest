import * as T from '../../play/vendor/three.module.min.js';
import {GLTFLoader} from '../../play/vendor/GLTFLoader.js';
const $=q=>document.querySelector(q), canvas=$('canvas'), area=$('#stage'), D=Math.PI/180;
const renderer=new T.WebGLRenderer({canvas, antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(2,Math.max(1.6,devicePixelRatio)));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.01,120);
const ground=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({opacity:.04,color:0x594037}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;ground.position.y=-.001;
const sun=new T.DirectionalLight(0xfff3e9,2.06),rim=new T.DirectionalLight(0xfff6ef,1.52);
sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.normalBias=.0006;sun.shadow.bias=-.00015;sun.shadow.radius=5;
scene.add(ground,new T.HemisphereLight(0xfffcfa,0xe4d3cd,1.87),sun,sun.target,rim,rim.target);
const loader=new GLTFLoader();
const cache=new Map(), controls=$('nav'), pts=new Map();
let index,root,gate,tail,az,el,zoom,unit,center,loading=0;
const mark=(el,val)=>el.setAttribute('aria-pressed',String(val));
const shadows=new T.Group();scene.add(shadows);
const fade=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{density:{value:.2}},
 vertexShader:'varying vec2 coord; void main(){coord=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'varying vec2 coord;uniform float density;void main(){vec2 q=coord*coord;float a=max(0.,1.-q.x*q.x-q.y);gl_FragColor=vec4(.13,.095,.09,density*a*a);}'});
const sheet=new T.PlaneGeometry(1,1);
function contacts(){
 for(const s of shadows.children)s.material.dispose();
 shadows.clear();
 const spot=(p,x,z,opacity,angle=0)=>{
  const m=new T.Mesh(sheet,fade.clone());m.material.uniforms.density.value=opacity;
  m.scale.set(x,z,1);m.rotation.order='YXZ';m.rotation.x=-Math.PI/2;m.rotation.y=angle;
  m.position.set(p.x,.0001,p.z);shadows.add(m);
 };
 const dim=new T.Box3().setFromObject(root,true).getSize(new T.Vector3());
 if(!tail)spot(center,dim.x*1.16,dim.z*1.53,.19);
 else {
  spot(new T.Vector3(1.42,0,0),6.3,5,.18);
  spot(root.getObjectByName('Bed').getWorldPosition(new T.Vector3()),10.7,4.8,.13,tail.rotation.y);
 }
 root.traverse(o=>{
  if(o.name.startsWith('Wheel_')){
   const p=o.getWorldPosition(new T.Vector3());
   spot(p,2.35*p.y,1.72*p.y,.24);
   spot(p,1.2*p.y,.86*p.y,.27);
  }
 });
}
function reset(){
 const d=models[index];az=d.az;el=d.el;zoom=1;
 if(gate) gate.rotation.z=0;
 if(tail) tail.rotation.y=0;
 contacts();mark($('#gate'),false);$('#gate').textContent='打开尾门';mark($('#turn'),false);
 draw();
}
function draw(){
 if(!root)return;
 ground.visible=el>=0;
 const w=area.clientWidth,h=area.clientHeight;
 if(w*h===0)return;
 if(canvas.clientWidth!==w||canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio()))renderer.setSize(w,h,false);
 const a=az*D,e=el*D,dir=new T.Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e));
 camera.position.copy(center).addScaledVector(dir,unit*3);
 camera.lookAt(center);camera.updateMatrixWorld();
 root.updateMatrixWorld(true);
 const box=new T.Box3(),p=new T.Vector3(),mv=new T.Matrix4();
 // Fit evaluated vertices, including the gate or pivoted trailer, to the inspection area.
 root.traverse(o=>{
  if(!o.isMesh)return;
  mv.multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld);
  const a=o.geometry.attributes.position;
  for(let i=0;i<a.count;i++)box.expandByPoint(p.fromBufferAttribute(a,i).applyMatrix4(mv));
 });
 const size=box.getSize(p);
 const [fraction,cx,cy]=[[.949,.502,.557],[.706,.446,.49],[.929,.5,.5],[.877,.50,.50],[.95,.50,.548]][index];
 const aligned=!$('main').classList.contains('solo')&&az===models[index].az&&el===models[index].el&&!(gate?.rotation.z||tail?.rotation.y);
 const hh=(aligned?Math.max(size.y/.953,size.x*h/(Math.min(w,1.5*h)*fraction)):Math.max(size.y/(h>320?.84:.77),size.x*h/(w*.931)))*.5/zoom;
 box.getCenter(p);
 if(aligned){p.x+=(.5-cx)*2*hh*Math.min(w/h,1.5);p.y+=(cy-.5)*2*hh*Math.min(1,w/(1.5*h))}
 shadows.visible=ground.visible;
 camera.left=p.x-hh*w/h;camera.right=p.x+hh*w/h;camera.top=p.y+hh;camera.bottom=p.y-hh;
 camera.updateProjectionMatrix();renderer.render(scene,camera);
}
async function select(i){
 const n=++loading;let d=models[i];
 if(!cache.has(i)){
  const bytes=Uint8Array.from(atob(d.glb),c=>c.charCodeAt(0));
  cache.set(i,loader.parseAsync(bytes.buffer,'').then(r=>r.scene));
 }
 const next=await cache.get(i);
 if(n!==loading)return;
 if(root)scene.remove(root);
 root=next;scene.add(root);index=i;
 root.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.material.roughness=.72;}});
 tail=root.getObjectByName('Trailer');gate=root.getObjectByName('Tailgate');
 if(gate)gate.rotation.z=0;
 if(tail)tail.rotation.y=0;
 const bounds=new T.Box3().setFromObject(root,true);
 center=bounds.getCenter(new T.Vector3());unit=bounds.getSize(new T.Vector3()).length();
 sun.target.position.copy(center);rim.target.position.copy(center);
 sun.position.copy(center).addScaledVector(new T.Vector3(.87,1.54,-.93),unit);
 rim.position.copy(center).addScaledVector(new T.Vector3(-.7,1.22,.6),unit);
 Object.assign(sun.shadow.camera,{left:-unit,right:unit,top:unit,bottom:-unit,near:.01,far:unit*5});
 sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=unit*.0007;
 $('#ref').src=d.ref;$('#ref').alt=d.name+'参考图';$('footer b').textContent=d.name;
 $('#live').textContent='实时模型 · '+d.name;$('#caption').textContent=d.caption;
 $('#gate').hidden=!gate;$('#turn').hidden=!tail;
 Array.from(controls.children).forEach((b,j)=>mark(b,i===j));
 reset();
}
models.forEach((d,i)=>{const b=document.createElement('button');b.textContent=d.name;b.onclick=()=>select(i);controls.append(b)});
$('#reset').onclick=reset;
$('#top').onclick=()=>{az=0;el=89.95;zoom=1;draw()};
$('#gate').onclick=()=>{gate.rotation.z=gate.rotation.z?0:Math.PI/2;mark($('#gate'),!!gate.rotation.z);$('#gate').textContent=gate.rotation.z?'关闭尾门':'打开尾门';draw()};
$('#turn').onclick=()=>{tail.rotation.y=tail.rotation.y?0:18*D;mark($('#turn'),!!tail.rotation.y);contacts();draw()};
$('#solo').onclick=()=>{const on=$('main').classList.toggle('solo');mark($('#solo'),on);$('#solo').textContent=on?'对照原图':'只看模型';draw()};
function changeZoom(f){zoom=Math.min(3,Math.max(.6,zoom*f));draw()}
canvas.onwheel=e=>{e.preventDefault();changeZoom(Math.exp(-e.deltaY*.0016))};
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pts.set(e.pointerId,e)};
canvas.onpointermove=e=>{
 const old=pts.get(e.pointerId);if(!old)return;
 pts.set(e.pointerId,e);
 if(pts.size===1){az-=(e.clientX-old.clientX)*.4;el=T.MathUtils.clamp(el+(e.clientY-old.clientY)*.36,-35,89.95);ground.visible=el>=0;draw()}
 else if(pts.size===2){
  const t=[...pts.values()].find(p=>p.pointerId!==e.pointerId);
  const len=p=>Math.hypot(p.clientX-t.clientX,p.clientY-t.clientY);
  changeZoom(len(e)/Math.max(1,len(old)));
 }
};
canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>pts.delete(e.pointerId);
new ResizeObserver(draw).observe(area);
select(3).catch(e=>{$('#live').textContent='加载失败 · '+e.message;console.error(e)});

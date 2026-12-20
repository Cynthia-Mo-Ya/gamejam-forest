import * as T from '../play/vendor/three.module.min.js';
import {OrbitControls} from './vendor/OrbitControls.js';
import {TransformControls} from './vendor/TransformControls.js';
import {views} from './views.js';

const clamp=T.MathUtils.clamp;
export function viewport(app){
  const {camera,scene,renderer,world,lighting}=app;
  const canvas=renderer.domElement, stage=canvas.parentNode;
  const controls=new OrbitControls(camera,canvas);
  controls.mouseButtons.RIGHT=null;
  controls.maxDistance=450; controls.minDistance=.4;
  controls.zoomSpeed=1.25;controls.screenSpacePanning=true;
  const tool=new TransformControls(camera,canvas);
  tool.setSize(.84);
  const gizmo=tool.getHelper(), selection=new T.Box3(), box=new T.Box3Helper(selection,0xffba4b);
  box.material.depthTest=false;box.material.transparent=true;box.material.opacity=.81;box.material.toneMapped=false;
  box.material.fog=false;box.renderOrder=995;box.visible=false;
  const grid=new T.GridHelper(100,100,0xd5e2f6,0xe2eaf6);
  grid.material.transparent=true;grid.material.opacity=.23;grid.material.depthWrite=false;
  grid.visible=false;
  scene.add(gizmo,box,grid);
  const scratch=new T.Vector3(),up=new T.Vector3(0,1,0);
  let mode='translate',space='world',snap=false,step=.5,showGrid=false,clean=false;
  let drag=false,down=null,fly=null,moved=true,animate=false,t=0,instant=true,selected=null;
  let speed=10,activeView=0;
  const keys=new Set(),caster=new T.Raycaster(),mouse=new T.Vector2();
  const invalidate=()=>{moved=true};
  const resize=()=>{
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt(3500000/(w*h))));
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();invalidate();
  };
  new ResizeObserver(resize).observe(stage);
  resize();
  function setCamera({eye,at,fov},index=-1){
    camera.position.fromArray(eye);controls.target.fromArray(at);camera.fov=fov;
    camera.updateProjectionMatrix();controls.update();activeView=index;invalidate();
  }
  const cameraData=()=>({eye:camera.position.toArray(),at:controls.target.toArray(),fov:camera.fov});
  setCamera(views[0],0);
  function customView(){
    if(activeView!==-1){activeView=-1;app.onViewMoved?.()}
    app.cameraChanged?.();
    invalidate();
  }
  controls.addEventListener('change',invalidate);
  controls.addEventListener('start',()=>{if(!drag)instant=true});
  canvas.addEventListener('wheel',customView,{passive:true});
  function updateTool(){
    const obj=selected?.object,enabled=!!obj&&obj.visible&&!clean;
    if(enabled&&mode!=='select'){
      tool.setMode(mode);tool.setSpace(space);tool.attach(obj);
    }else tool.detach();
    tool.setTranslationSnap(snap?step:null);tool.setRotationSnap(snap?T.MathUtils.degToRad(15):null);tool.setScaleSnap(snap?.1:null);
    box.visible=enabled&&!selected.lamp;
    if(box.visible)selection.setFromObject(obj);
    grid.visible=showGrid&&!clean;
    invalidate();
  }
  function select(item){
    selected=item||null;updateTool();
  }
  tool.addEventListener('dragging-changed',e=>{
    controls.enabled=!e.value;drag=e.value;
    if(e.value){down=null;app.startEdit()}
    else if(selected){app.transformChanged(selected);app.endEdit()}
  });
  tool.addEventListener('objectChange',()=>{
    if(!selected)return;
    const o=selected.object;
    o.scale.clampScalar(.01,100);
    if(box.visible)selection.setFromObject(o);
    app.transformChanged(selected);invalidate();
  });
  tool.addEventListener('change',invalidate);
  function focus(item=selected){
    if(!item)return;
    let size=1;
    if(item.lamp)scratch.copy(item.object.position);
    else{
      selection.setFromObject(item.object);
      if(selection.isEmpty())scratch.copy(item.object.position);
      else{
        selection.getCenter(scratch);
        size=selection.getSize(new T.Vector3()).length()*.5;
      }
    }
    const dir=camera.position.clone().sub(controls.target).normalize();
    const fov=T.MathUtils.degToRad(camera.fov*.5);
    const dist=clamp(size*1.12/Math.sin(Math.atan(Math.tan(fov)*Math.min(1,camera.aspect))),4,360);
    controls.target.copy(scratch);
    camera.position.copy(scratch).addScaledVector(dir,dist);
    controls.update();customView();
  }
  function ray(event){
    const r=canvas.getBoundingClientRect();
    mouse.set((event.clientX-r.left)*2/r.width-1,1-(event.clientY-r.top)*2/r.height);
    caster.setFromCamera(mouse,camera);
    return caster;
  }
  function pick(event){
    const lookup=new Map(),roots=[];
    for(const item of app.items.values()){
      if(!item.object.visible)continue;
      lookup.set(item.object,item);roots.push(item.object);
    }
    const hits=ray(event).intersectObjects(roots,true);
    for(const hit of hits){
      let node=hit.object;
      while(node&&!lookup.has(node))node=node.parent;
      if(node)return lookup.get(node);
    }
    return null;
  }
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  // A single Alt press places the duplicate to camera-right. Free Alt drags
  // move on the ground plane, and handle drags use TransformControls exactly.
  let copying=null;
  function rightVector(){
    const right=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0);
    right.y=0;
    return right.normalize();
  }
  function offsetFor(item){
    const extent=new T.Box3().setFromObject(item.object).getSize(new T.Vector3());
    const right=rightVector(),start=item.object.position;
    const width=Math.min(extent.x/Math.max(.001,Math.abs(right.x)),extent.z/Math.max(.001,Math.abs(right.z)));
    const end=start.clone().addScaledVector(right,item.lamp?2:clamp(width+.35,1.25,60));
    if(!item.lamp)end.y+=world.ground(end.x,end.z)-world.ground(start.x,start.z);
    return end;
  }
  function consume(e){e.preventDefault();e.stopImmediatePropagation()}
  canvas.addEventListener('pointerdown',e=>{
    if(copying){consume(e);return}
    if(clean||drag||fly||!e.altKey||e.button!==0||e.ctrlKey||e.metaKey)return;
    ray(e);
    tool.pointerHover(mouse);
    const axis=!!(tool.object&&tool.axis),source=axis?selected:pick(e);
    if(!source)return;
    consume(e);canvas.focus({preventScroll:true});
    const copy=app.duplicate(source,true);
    if(!copy)return;
    const start=copy.object.position.clone(),right=rightVector();
    const scale=Math.max(1,camera.position.distanceTo(start))*2*Math.tan(T.MathUtils.degToRad(camera.fov*.5))/canvas.clientHeight;
    copying={axis,copy,id:e.pointerId,x:e.clientX,y:e.clientY,start,right,scale,moved:false};
    canvas.setPointerCapture(e.pointerId);
    controls.enabled=false;down=null;canvas.style.cursor='copy';
    if(axis)tool.pointerDown({x:mouse.x,y:mouse.y,button:0});
  },true);
  canvas.addEventListener('pointermove',e=>{
    const c=copying;
    if(!c||c.id!==e.pointerId)return;
    consume(e);
    const dx=e.clientX-c.x,dy=e.clientY-c.y;
    if(!c.moved&&Math.hypot(dx,dy)<3)return;
    c.moved=true;
    if(c.axis){
      ray(e);tool.pointerMove({x:mouse.x,y:mouse.y,button:-1});return;
    }
    const p=c.copy.object.position;
    p.copy(c.start).addScaledVector(c.right,dx*c.scale);
    p.x-=c.right.z*dy*c.scale;p.z+=c.right.x*dy*c.scale;
    if(snap){p.x=Math.round(p.x/step)*step;p.z=Math.round(p.z/step)*step}
    if(!c.copy.lamp)p.y+=world.ground(p.x,p.z)-world.ground(c.start.x,c.start.z);
    app.transformChanged(c.copy);updateTool();
  },true);
  function finishCopy(e){
    const c=copying;
    if(!c||(e&&c.id!==e.pointerId))return;
    if(e)consume(e);
    copying=null;
    if(!c.moved)c.copy.object.position.copy(offsetFor(c.copy));
    if(c.axis)tool.pointerUp(null);
    else{app.transformChanged(c.copy);app.endEdit()}
    if(canvas.hasPointerCapture(c.id))canvas.releasePointerCapture(c.id);
    controls.enabled=true;canvas.style.cursor='';updateTool();
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,finishCopy,true);
  window.addEventListener('blur',()=>finishCopy());
  canvas.addEventListener('pointerdown',e=>{
    canvas.focus({preventScroll:true});
    if(e.button===2&&!drag){
      e.preventDefault();
      fly={x:e.clientX,y:e.clientY,id:e.pointerId};
      canvas.setPointerCapture(e.pointerId);controls.enabled=false;canvas.style.cursor='grabbing';
    }else if(!drag&&e.button===0)down={x:e.clientX,y:e.clientY,id:e.pointerId};
  });
  const angles=new T.Euler(0,0,0,'YXZ');
  canvas.addEventListener('pointermove',e=>{
    if(fly&&e.pointerId===fly.id){
      const dist=controls.getDistance();
      angles.setFromQuaternion(camera.quaternion,'YXZ');
      angles.y-=(e.clientX-fly.x)*.004;
      angles.x=clamp(angles.x-(e.clientY-fly.y)*.004,-1.53,1.53);
      fly.x=e.clientX;fly.y=e.clientY;camera.quaternion.setFromEuler(angles);
      controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(scratch),dist);
      customView();
    }else if(!drag&&e.buttons){
      if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>4){down=null;customView()}
    }
  });
  const stopFly=()=>{fly=null;keys.clear();controls.enabled=!drag;canvas.style.cursor=''};
  canvas.addEventListener('pointerup',e=>{
    if(fly){stopFly();return}
    if(down&&down.id===e.pointerId&&e.button===0&&!clean&&!drag){
      app.choose(pick(e)?.id??'sun');
    }
    down=null;
  });
  window.addEventListener('blur',()=>{down=null;stopFly()});
  canvas.addEventListener('pointercancel',()=>{down=null;stopFly()});
  window.addEventListener('keydown',e=>{
    if(!fly)return;
    if(e.code==='Escape')stopFly();
    else keys.add(e.code);
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  window.addEventListener('keyup',e=>keys.delete(e.code));
  function walk(dt){
    if(!fly||!keys.size)return;
    const n=key=>+keys.has('Key'+key);
    const v=new T.Vector3(n('D')-n('A'),0,n('S')-n('W')).applyQuaternion(camera.quaternion);
    v.y+=n('E')-n('Q');
    v.normalize().multiplyScalar(speed*dt*(keys.has('ShiftLeft')?3:1));
    camera.position.add(v);controls.target.add(v);customView();
  }
  const axis=document.querySelector('#axis'),ctx=axis.getContext('2d');
  function drawAxis(){
    ctx.clearRect(0,0,156,156);
    const q=camera.quaternion.clone().invert();
    const vectors=[['X','#fa6563',1,0,0],['Y','#83cf70',0,1,0],['Z','#599cfd',0,0,1]].map(([name,color,x,y,z])=>({name,color,v:new T.Vector3(x,y,z).applyQuaternion(q)})).sort((a,b)=>a.v.z-b.v.z);
    ctx.font='bold 20px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
    for(const {color,name,v} of vectors){
      const x=78+v.x*53,y=78-v.y*53;
      ctx.strokeStyle=color;ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(78,78);ctx.lineTo(x,y);ctx.stroke();
      ctx.beginPath();ctx.arc(x,y,14,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
      ctx.fillStyle='#161b22';ctx.fillText(name,x,y+1);
    }
  }
  function render(){
    if(grid.visible){
      const at=selected?.object.position||controls.target;
      grid.position.set(Math.round(at.x),world.ground(at.x,at.z)+.05,Math.round(at.z));
    }
    for(const item of app.items.values())if(item.lamp){
      item.marker.visible=!clean;
      item.marker.scale.setScalar(clamp(camera.position.distanceTo(item.object.position)*.041,.1,5));
    }
    camera.updateMatrixWorld();
    world.update(t,lighting.update);
    for(const spec of app.data.copies)app.items.get(spec.id).object.userData.syncPose?.();
    renderer.render(scene,camera);
    if(!clean)drawAxis();
    const p=camera.position;
    document.querySelector('#coords').textContent=['X','Y','Z'].map(k=>k+' '+p[k.toLowerCase()].toFixed(1)).join('   ');
    moved=false;
  }
  let last=0,previous=0;
  function loop(now){
    requestAnimationFrame(loop);
    if(document.hidden)return;
    const dt=Math.min(.08,(now-last)*.001);last=now;walk(dt);
    if(animate)t+=dt;
    if(moved||instant||animate&&now-previous>33){
      render();instant=false;previous=now;
    }
  }
  function showClean(value){clean=value;updateTool()}
  function capture(width=0){
    const was=clean;showClean(true);render();
    let result;
    if(width){
      const dest=document.createElement('canvas'),w=canvas.width,h=canvas.height;
      dest.width=width;dest.height=Math.round(width*.585);
      const scale=Math.max(dest.width/w,dest.height/h);
      dest.getContext('2d').drawImage(canvas,(dest.width-w*scale)/2,(dest.height-h*scale)/2,w*scale,h*scale);
      result=dest.toDataURL('image/jpeg',.88);
    }else result=canvas.toDataURL('image/png');
    showClean(was);return result;
  }
  requestAnimationFrame(loop);
  return {select,focus,updateTool,setCamera,cameraData,render,capture,showClean,invalidate,offsetFor,
    get mode(){return mode},get space(){return space},get snap(){return snap},get step(){return step},
    get grid(){return showGrid},get speed(){return speed},get animate(){return animate},
    get index(){return activeView},get target(){return controls.target},get dragging(){return drag||!!copying},
    setMode(m){mode=m;updateTool()},toggleSpace(){space=space==='world'?'local':'world';updateTool()},
    toggleGrid(){showGrid=!showGrid;updateTool()},toggleSnap(){snap=!snap;updateTool()},
    setStep(v){step=v;snap=true;updateTool()},setSpeed(v){speed=v},
    setFov(v){camera.fov=v;camera.updateProjectionMatrix();customView()},
    setAnimate(v){animate=v;invalidate()}
  };
}

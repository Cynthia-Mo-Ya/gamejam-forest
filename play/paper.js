import * as T from './vendor/three.module.min.js';

const {sin,min,max}=Math;
const PANEL_W=.72;

// Coordinates in the hand-drawn map's 870 x 539 reference frame. Preserve
// its transparent edges and lettering. Only the crossing changes in play.
function inkMap(canvas,image,crossed){
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0);
  ctx.save();
  ctx.scale(canvas.width/870,canvas.height/539);
  ctx.lineJoin=ctx.lineCap='round';
  const ink=(d,color,width,fill)=>{
    const path=new Path2D(d);
    if(fill){ctx.fillStyle=fill;ctx.fill(path)}
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(path);
  };
  // Draw the far approach to the stone bridge and the bend on the west bank.
  ink('M435 200 Q451 218 438 240 L428 267 M288 268 Q298 281 317 288','#80683dbb',2);
  ink('M439 215 l8 -2 M432 244 l7 3 M303 277 l-4 7','#6b513e',1.6);
  if(crossed){
    // The standing pine becomes a cut stump and a single fallen log.
    ink('M319 248 L360 246 344 307 321 306Z','#eed397',1,'#eed397');
    ink('M320 297 L327 292 337 294 351 286 361 287 L403 253 415 248 410 261 354 298 335 302Z','#553e28',2.2,'#97633a');
    ink('M339 296 Q366 287 402 259 M357 290 L382 275 M375 275 l-4 -8 M390 273 l7 1','#efba71',1.9);
    ink('M328 292 Q336 288 339 295 C343 303 333 309 327 302 Q324 297 328 292Z','#543c25',2,'#f4c57a');
    ink('M331 295 Q336 292 336 298 Q334 304 331 299','#945d31',1.5);
    ink('M398 251 L397 240 405 243 404 233 416 237 417 230 426 243 422 251 428 257 413 259Z','#52532d',1.8,'#697238');
  }
  ctx.restore();
}

export function createPaper(camera,layout,image){
  const root=new T.Group();root.name='FoldedPaperMap';camera.add(root);
  root.renderOrder=20;
  const canvas=document.createElement('canvas');
  canvas.width=image.width;canvas.height=image.height;
  let crossed=layout.treeBridge?.phase==='open';
  inkMap(canvas,image,crossed);
  const base=new T.CanvasTexture(canvas);
  base.colorSpace=T.SRGBColorSpace;base.anisotropy=4;
  const height=PANEL_W*3*canvas.height/canvas.width;
  const pages=[],pivots=[];
  for(let i=0;i<3;i++){
    const pivot=new T.Group();pivot.position.x=(i-1)*PANEL_W/2;root.add(pivot);pivots.push(pivot);
    const map=base.clone();map.repeat.set(1/3,1);map.offset.set(i/3,0);
    const face=new T.Mesh(new T.PlaneGeometry(PANEL_W+.0003,height),
      new T.MeshBasicMaterial({map,side:T.DoubleSide,transparent:true,alphaTest:.1}));
    face.position.set((i-1)*PANEL_W/2,0,.018);face.renderOrder=22;
    pivot.add(face);pages.push(face);
  }
  let amount=0;
  return (open,dt,time,aspect=16/9)=>{
    amount=open?min(1,amount+dt*3.4):max(0,amount-dt*6.6);
    if(open&&crossed!==(layout.treeBridge?.phase==='open')){
      crossed=!crossed;
      inkMap(canvas,image,crossed);
      for(const face of pages)face.material.map.needsUpdate=true;
    }
    const p=amount*amount*(3-2*amount);
    root.visible=amount>.008;
    // The side pages hinge in towards the centre on put-away.  A gentle page
    // ripple stops the map from reading as a HUD card once fully open.
    pivots[0].rotation.y=-(1-p)*2.64;pivots[2].rotation.y=(1-p)*2.64;
    pivots[1].rotation.x=(1-p)*-.28;
    const flutter=p*(1-p)*sin(time*2.1)*.018;
    pages[0].rotation.z=-flutter;pages[1].rotation.z=flutter*.4;pages[2].rotation.z=-flutter;
    root.position.y=-.19+(p*.15)+sin(time*1.7)*p*.007;
    root.rotation.x=(1-p)*.55;root.rotation.y=sin(time*.9)*p*.012;
    // Use a real arm's reach while retaining the map's angular size.
    root.userData.halfGrip=.46+.53*p;
    root.position.z=-1.16;
    root.position.multiplyScalar(.48);
    root.scale.setScalar(.48*min(1,aspect/1.5));
    root.updateWorldMatrix(true,false);
    return root;
  };
}

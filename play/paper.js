import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';
import {batchRigid} from './batch.js';

// A camera-space folded map.  It never reads player state, so the map offers
// geography and routes without becoming a minimap or a follow-me indicator.
const {sin, PI, min, max}=Math;
const PANEL_W=0.72, PAPER_H=1.02;

function eased(v){
  v=max(0,min(1,v));
  return v*v*(3-2*v);
}

function material(color){
  return new T.MeshBasicMaterial({color,side:T.DoubleSide,transparent:true});
}

function inkPath(context, points, width, color, dash=[]){
  context.save();context.beginPath();context.lineWidth=width;context.strokeStyle=color;
  context.lineCap='round';context.lineJoin='round';context.setLineDash(dash);
  points.forEach(([x,y],index)=>index?context.lineTo(x,y):context.moveTo(x,y));context.stroke();context.restore();
}

function paperTexture(layout){
  const canvas=document.createElement('canvas'),w=1536,h=720;
  canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d'),r=(seed=>()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296))(63);
  const parchment=c.createLinearGradient(0,0,w,h);
  parchment.addColorStop(0,'#f8e8b6');parchment.addColorStop(.48,'#efd49a');parchment.addColorStop(1,'#e6c17d');
  c.fillStyle=parchment;c.fillRect(0,0,w,h);
  // Fibres, faint compass grid and torn-looking edge speckles give the paper
  // warmth without relying on a downloaded texture.
  for(let i=0;i<2600;i++){
    const x=r()*w,y=r()*h,l=1+r()*18;c.strokeStyle=i%3?'#875e3115':'#fff8d933';c.lineWidth=.3+r()*1.1;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+l*.5,y+r()*2-1,x+l,y+r()*2-1);c.stroke();
  }
  c.strokeStyle='#8b5d2b2d';c.lineWidth=1;
  for(let x=34;x<w;x+=92){c.beginPath();c.moveTo(x,28);c.lineTo(x,h-28);c.stroke()}
  for(let y=42;y<h;y+=78){c.beginPath();c.moveTo(28,y);c.lineTo(w-28,y);c.stroke()}
  const pad=105, mapW=w-pad*2, mapH=440;
  const toMap=([x,y])=>[pad+x/layout.width*mapW,132+y/layout.height*mapH];
  // Main river is pale, route lines are warm charcoal.  The map shows road
  // geometry only, deliberately omitting any current-position marker.
  const river=(layout.river_axis||[]).map(toMap);
  inkPath(c,river,22,'#d4b98488');inkPath(c,river,2,'#6f563c');
  for(const edge of Object.values(layout.edges||{})){
    const route=edge.path.map(toMap);
    const thick=max(3,edge.width*.52);
    inkPath(c,route,thick+6,'#f6e4b5');inkPath(c,route,thick,'#61482f');
    if(edge.use==='road')inkPath(c,route,1.3,'#d8b475',[8,10]);
  }
  // Forest mass is a soft topographic hatch rather than hundreds of tree dots.
  if(layout.forest_polygon?.length){
    c.save();c.beginPath();layout.forest_polygon.map(toMap).forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
    c.fillStyle='#7e925a27';c.fill();c.strokeStyle='#405f42';c.lineWidth=2;c.stroke();c.clip();
    for(let i=0;i<110;i++){const x=pad+r()*mapW*.3,y=142+r()*mapH*.42;c.strokeStyle='#47644855';c.lineWidth=1.2;c.beginPath();c.arc(x,y,4+r()*10,0,PI*2);c.stroke()}
    c.restore();
  }
  // The expanded southern woodland is deliberately a mass on the paper map.
  // Encounter positions stay secret until the player reaches the real forest.
  if(layout.forest?.south_polygon?.length){
    c.save();c.beginPath();layout.forest.south_polygon.map(toMap).forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
    c.fillStyle='#6e895327';c.fill();c.strokeStyle='#405f42';c.lineWidth=2;c.stroke();c.clip();
    for(let i=0;i<130;i++){const x=pad+r()*mapW*.38,y=mapH*.46+r()*mapH*.46;c.strokeStyle='#4764484c';c.lineWidth=1.2;c.beginPath();c.arc(x,y,4+r()*9,0,PI*2);c.stroke()}
    c.restore();
  }
  // Tree symbols give the southern forest and the two foothill pockets some
  // visual density on paper. They are geographic texture only, never animal
  // or player markers.
  for(const tree of layout.trees||[]){
    const [x,y]=toMap([tree.x,tree.y]),pine=tree.kind==='pine';
    c.strokeStyle=pine?'#426c5299':'#6f875f8c';c.fillStyle=pine?'#6a8b6390':'#94a36d84';c.lineWidth=1;
    if(pine){c.beginPath();c.moveTo(x,y-3.7);c.lineTo(x+3,y+2.6);c.lineTo(x-3,y+2.6);c.closePath();c.fill();c.stroke()}
    else {c.beginPath();c.arc(x,y,2.35,0,PI*2);c.fill();c.stroke()}
  }
  const buildings={cabin:'木屋',tools:'工具',garage:'车行',pets:'宠物',denim:'牛仔',prize:'抽奖'};
  c.font='600 22px "Microsoft YaHei", sans-serif';c.textAlign='center';c.textBaseline='middle';
  for(const [kind,bounds] of Object.entries(layout.buildings_minxy_maxxy||{})){
    const [x0,y0,x1,y1]=bounds,[ax,ay]=toMap([x0,y0]),[bx,by]=toMap([x1,y1]);
    c.fillStyle='#f9e9bc';c.strokeStyle='#392b20';c.lineWidth=2;c.fillRect(ax,ay,bx-ax,by-ay);c.strokeRect(ax,ay,bx-ax,by-ay);
    if(buildings[kind]){c.fillStyle='#31251d';c.fillText(buildings[kind],(ax+bx)/2,(ay+by)/2)}
  }
  const node=layout.nodes||{};
  const marks=[['白桦林','A'],['北桥','U'],['吊桥','M'],['浅滩','S'],['收木场','T']];
  c.font='600 24px "Microsoft YaHei", sans-serif';
  for(const [name,key] of marks)if(node[key]){const [x,y]=toMap([node[key].x,node[key].y]);c.fillStyle='#38281e';c.fillText(name,x,y-15)}
  if(layout.forest?.south_polygon?.length){
    const points=layout.forest.south_polygon;const cx=points.reduce((sum,p)=>sum+p[0],0)/points.length,cy=points.reduce((sum,p)=>sum+p[1],0)/points.length;
    const [x,y]=toMap([cx,cy]);c.fillText('鹿鸣林',x,y);
  }
  c.fillStyle='#35271d';c.font='700 38px "Microsoft YaHei", sans-serif';c.textAlign='left';c.fillText('响木谷',46,67);
  c.font='600 18px "Microsoft YaHei", sans-serif';c.fillText('北',w-67,68);
  c.beginPath();c.moveTo(w-58,78);c.lineTo(w-58,111);c.lineTo(w-68,99);c.moveTo(w-58,78);c.lineTo(w-48,99);c.strokeStyle='#38281e';c.lineWidth=2;c.stroke();
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;return texture;
}

function texturePanels(base,customImage){
  if(customImage){base.image=customImage;base.needsUpdate=true;}
  return [0,1,2].map(index=>{
    const texture=base.clone();texture.wrapS=T.ClampToEdgeWrapping;texture.wrapT=T.ClampToEdgeWrapping;
    texture.repeat.set(1/3,1);texture.offset.set(index/3,0);texture.needsUpdate=true;return texture;
  });
}

function hand(side,color){
  const group=new T.Group(),skin=material(color),green=material(0x245b4d),cuff=material(0x1a4038);
  const sleeve=new T.Mesh(new T.CylinderGeometry(.10,.15,.38,9),green);sleeve.rotation.z=side*.58;sleeve.position.set(side*.08,-.15,0);sleeve.scale.setScalar(.42);group.add(sleeve);
  const rim=new T.Mesh(new T.TorusGeometry(.11,.024,6,10),cuff);rim.rotation.x=PI/2;rim.position.set(side*.18,-.27,.045);group.add(rim);
  const palm=new T.Mesh(new RoundedBoxGeometry(.34,.29,.14,4,.055),skin);palm.position.set(side*.25,-.24,-.015);palm.rotation.z=side*.18;group.add(palm);
  const thumb=new T.Mesh(new RoundedBoxGeometry(.11,.17,.10,3,.035),skin);thumb.position.set(side*.41,-.16,.005);thumb.rotation.z=-side*.58;group.add(thumb);
  for(let i=0;i<4;i++){
    const finger=new T.Mesh(new RoundedBoxGeometry(.052,.15-(i===3?.026:0),.078,3,.025),skin);
    finger.position.set(side*(.105+i*.06),-.39,.018);finger.rotation.z=side*(.05+(i-1.5)*.035);group.add(finger);
  }
  return batchRigid(group);
}

/**
 * Attaches an animated folded paper map to a camera.
 *
 * customImage can be an already-loaded HTMLImageElement, canvas or video. It
 * replaces the procedural map while retaining the three-panel fold and page
 * crop.  Returned updater needs no lights because paper and hands use
 * camera-readable basic materials.
 */
export function createPaper(camera,layout,customImage=null,handColor=0xffde34){
  const root=new T.Group();root.name='FoldedPaperMap';camera.add(root);
  root.position.set(0,-.04,-1.16);root.renderOrder=20;
  const base=paperTexture(layout),textures=texturePanels(base,customImage);
  const pages=[],pivots=[];
  const boardMat=material(0xe2bd77),creaseMat=material(0x90602f,.8);
  for(let i=0;i<3;i++){
    const pivot=new T.Group();pivot.position.x=(i-1)*PANEL_W/2;root.add(pivot);pivots.push(pivot);
    const board=new T.Mesh(new RoundedBoxGeometry(PANEL_W,PAPER_H,.026,3,.023),boardMat);board.position.x=(i-1)*PANEL_W/2;
    const face=new T.Mesh(new T.PlaneGeometry(PANEL_W-.027,PAPER_H-.027),new T.MeshBasicMaterial({map:textures[i],side:T.DoubleSide}));
    face.position.set((i-1)*PANEL_W/2,0,.018);face.renderOrder=22;
    pivot.add(board,face);pages.push(face);
  }
  for(const side of [-1,1]){
    const crease=new T.Mesh(new T.BoxGeometry(.018,PAPER_H,.045),creaseMat);crease.position.set(side*PANEL_W/2,0,.037);root.add(crease);
  }
  const left=hand(-1,handColor),right=hand(1,handColor);root.add(left,right);
  let amount=0;
  return (open,dt,time,aspect=16/9)=>{
    amount=open?min(1,amount+dt*3.4):max(0,amount-dt*6.6);
    const p=eased(amount);
    root.visible=amount>.008;
    // The side pages hinge in towards the centre on put-away.  A gentle page
    // ripple stops the map from reading as a HUD card once fully open.
    pivots[0].rotation.y=-(1-p)*2.64;pivots[2].rotation.y=(1-p)*2.64;
    pivots[1].rotation.x=(1-p)*-.28;
    const flutter=p*sin(time*2.1)*.018;
    pages[0].rotation.z=-flutter;pages[1].rotation.z=flutter*.4;pages[2].rotation.z=-flutter;
    root.position.y=-.19+(p*.15)+sin(time*1.7)*p*.007;
    root.rotation.x=(1-p)*.55;root.rotation.y=sin(time*.9)*p*.012;
    // Keep palms inside the lower corners. Earlier placement pushed them out
    // of frame, leaving only the green sleeves visible in the game camera.
    const span=.36+.40*p,handY=-.02+.08*p;
    for(const [side,handGroup] of [[-1,left],[1,right]]){
      // Hands sit just in front of the sheet so their fingertips visibly grip
      // the lower corners instead of disappearing behind the page.
      handGroup.position.set(side*(span-.18),handY,.11);
      handGroup.rotation.set(-.19-.12*p,side*(.45-.29*p),side*(.17-.12*p));
    }
    const fit=min(1, max(.78,aspect/1.45));root.scale.setScalar(fit);
    return root.visible;
  };
}

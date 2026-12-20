import * as T from './vendor/three.module.min.js';
import {surface,smooth,crossings,trunkHeight} from './travel.js';
import {forestPineParts} from './forest.js';

const {PI,sin,cos,abs,max,min}=Math;
const clamp=t=>min(1,max(0,t));
const taper=t=>smooth(clamp(t));
const setOpacity=(items,value)=>items.forEach(m=>{
  m.transparent=value<.999;m.depthWrite=value>.08;m.opacity=value;
});

// Run irregular fibres down the trunk, interrupted by old branch collars.
// Use one small texture so the grain stays flush with both curved ramps.
function heartwood(){
  const sheet=document.createElement('canvas');
  sheet.width=1024;sheet.height=256;
  const ctx=sheet.getContext('2d');
  const wash=ctx.createLinearGradient(0,0,0,256);
  for(const [at,c] of [[0,'#512b1b'],[.08,'#804123'],[.14,'#b86b35'],[.35,'#c68147'],
    [.54,'#d79651'],[.83,'#b96733'],[.94,'#814024'],[1,'#592d17']])wash.addColorStop(at,c);
  ctx.fillStyle=wash;ctx.fillRect(0,0,1024,256);
  const knots=[[182,87],[343,190],[598,45],[769,122],[900,198]];
  for(let i=0;i<98;i++){
    const start=i*281%1230-210,y=i*113%253,len=75+i*23%244;
    ctx.beginPath();
    for(let a=0;a<=len;a+=4){
      const x=start+a;
      let z=y+3*sin(.024*x+.025*y)+2*sin(.045*x+.11*y);
      for(const [kx,ky] of knots)z+=Math.sign(y-ky)*15*Math.exp(-((x-kx)**2/2600+(y-ky)**2/510));
      ctx.lineTo(x,z);
    }
    ctx.lineWidth=i%5===0?3.4:.9+i%3*.4;
    ctx.strokeStyle=i%3===0?'#ffdf984f':'#4b251944';
    ctx.stroke();
  }
  for(const [x,y] of knots){
    for(const [r,c] of [[1,'#773312'],[.86,'#e09b58'],[.69,'#935024'],[.56,'#bb7438'],[.35,'#652f16']]){
      ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(x,y,27*r,11*r,.07,0,PI*2);ctx.fill();
    }
  }
  const texture=new T.CanvasTexture(sheet);texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;return texture;
}

// Merge the static bark, roots and leaves before pivoting the entire tree.
function batch(parent,items){
  parent.updateMatrixWorld(true);
  const local=parent.matrixWorld.clone().invert(),positions=[],colors=[],sources=[];
  const v=new T.Vector3();
  parent.traverse(o=>{
    if(!o.isMesh||!items.includes(o.material))return;
    const matrix=local.clone().multiply(o.matrixWorld),g=o.geometry,c=o.material.color;
    for(let i=0,n=g.index?.count??g.attributes.position.count;i<n;i++){
      v.fromBufferAttribute(g.attributes.position,g.index?g.index.getX(i):i).applyMatrix4(matrix);
      positions.push(v.x,v.y,v.z);colors.push(c.r,c.g,c.b);
    }
    sources.push(o);
  });
  for(const o of sources){o.removeFromParent();o.geometry.dispose();o.material.dispose()}
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.94,flatShading:true});
  const mesh=new T.Mesh(g,mat);mesh.castShadow=mesh.receiveShadow=true;
  parent.add(mesh);items.splice(0,items.length,mat);
}

export function fallenTree(scene,layout){
  const middle=crossings(layout).M;
  const root={x:middle.x-middle.halfLength-2.15,y:middle.y};
  const rootY=surface(layout,root.x,root.y)+.018;
  const length=2*middle.halfLength+3.8,halfLane=middle.halfWidth;
  const bark=0x673b24,dark=0x342018,light=0xa66a36,leaf=[0x234b35,0x35683c,0x557a3d,0x789044];
  const standingMats=[],fallenDecorMats=[],standing=new T.Group();
  standing.name='Event_FallenTree_Standing';standing.position.set(root.x-96,rootY,root.y-64);scene.add(standing);
  const add=(parent,geo,color,name,items=standingMats)=>{
    const material=new T.MeshStandardMaterial({color,roughness:.9,flatShading:true,side:T.DoubleSide});
    const mesh=new T.Mesh(geo,material);mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);items.push(material);return mesh;
  };
  // This is the exact pine asset that makes up the surrounding forest. It is
  // only enlarged, so its painted needles, root flare and irregular boughs
  // stay in the same visual language as every ordinary pine.
  const pine=forestPineParts(matchMedia('(pointer:coarse)').matches);
  const giantScale=new T.Vector3(4.25,3.2,4.25);
  const standWood=new T.Mesh(pine.wood,pine.woodMaterial.clone());
  const standNeedles=new T.Mesh(pine.foliage,pine.foliageMaterial.clone());
  const needleLift=Math.max(0,2.68-pine.foliage.boundingBox.min.y*giantScale.y);
  standWood.name='Event_FallenTree_StandingTrunk';standNeedles.name='Event_FallenTree_StandingCrown';
  standWood.scale.copy(giantScale);standNeedles.scale.copy(giantScale);
  standNeedles.position.y=needleLift;standWood.castShadow=standWood.receiveShadow=true;
  standNeedles.castShadow=standNeedles.receiveShadow=true;
  standing.add(standWood,standNeedles);
  standingMats.push(standWood.material,standNeedles.material);

  // Fallen bridge. The upper vertices use exactly the travel surface formula,
  // including the two 3.4 m banks, so tyres and the visible wood meet at the
  // same height. The lower body sinks into mud and water.
  const fallen=new T.Group();fallen.name='Event_FallenTree_Fallen';fallen.position.set(root.x-96,0,root.y-64);fallen.visible=false;scene.add(fallen);
  const sections=54,cols=13;
  const body=[],cap=[],uv=[],tints=[],topIndex=[],bodyIndex=[];
  const deckHeight=(x,z)=>trunkHeight(middle,x,z);
  for(let j=0;j<=sections;j++){
    const u=length*j/sections,x=root.x+u;
    const scale=.66+.34*taper(min(u/2.15,(length-u)/1.65));
    for(let i=0;i<cols;i++){
      const v=i/(cols-1),z=(2*v-1)*halfLane*scale;
      cap.push(u,deckHeight(x,z)+.009,z);uv.push(u/length,v);
      const p=j*cols+i;
      if(i&&j)topIndex.push(p-cols-1,p-cols,p,p-cols-1,p,p-1);
    }
    // Bark shoulders project past the usable width. Carry a little uneven
    // bark up above the pale wood to outline the log against the water.
    for(const side of [-1,1]){
      const r=halfLane*scale,edgeY=deckHeight(x,r)+.009;
      const grain=.09*sin(u*1.6+side)+.06*sin(6.8*u);
      const rim=[[r,0,1],[r+.15,.12+grain,.72],[r+.37,.07+grain,.52],
        [r+.58,-.31,.67],[r+.49,-.57,.44],[r+.15,-1.04,.38],[0,-1.67,.29]];
      const n=rim.length;
      rim.forEach(([z,h,d],i)=>{
        const p=body.length/3,c=d*(.88+grain);
        body.push(u,edgeY+h,side*z);tints.push(c,c,c);
        if(i&&j)bodyIndex.push(p-2*n-1,p-2*n,p,p-2*n-1,p,p-1);
      });
    }
  }
  const bridgeMats=[];
  const part=(name,positions,indices,options,attribute,data,stride)=>{
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute(attribute,new T.Float32BufferAttribute(data,stride));
    g.setIndex(indices);g.computeVertexNormals();
    const m=new T.MeshStandardMaterial({roughness:.94,side:T.DoubleSide,...options});
    const mesh=new T.Mesh(g,m);mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;
    fallen.add(mesh);bridgeMats.push(m);
  };
  part('Event_FallenTree_GiantTrunk',body,bodyIndex,{color:0x974d26,vertexColors:true,flatShading:true},'color',tints,3);
  part('Event_FallenTree_CrownedTop',cap,topIndex,{map:heartwood()},'uv',uv,2);
  for(const side of [-1,1]){
    for(let i=0;i<7;i++){
      const u=1.4+i*3.3+.7*side,z=side*(halfLane+.52);
      const stub=add(fallen,new T.CylinderGeometry(.14,.33,1.4,8),bark,'Branch',fallenDecorMats);
      stub.position.set(u,deckHeight(root.x+u,z)-.12,z);
      stub.rotation.set(side*(.77+i%3*.21),.24*i,.27);
      const tip=add(fallen,new T.CylinderGeometry(.11,.145,.06,8),0xe2ae60,'Split',fallenDecorMats);
      tip.position.copy(stub.position);tip.rotation.copy(stub.rotation);tip.translateY(.705);
    }
  }
  // The far crown uses the same pine meshes as the standing tree. It starts
  // beyond the usable deck, leaving the entire 5.6 m travel strip open.
  const farCrown=new T.Group();farCrown.name='Event_FallenTree_FarCrown';fallen.add(farCrown);
  const crownStart=length-9.6,crownY=deckHeight(root.x+crownStart,0)+.34;
  for(const [name,geo,base,scale] of [
    ['Event_FallenTree_FallenBranches',pine.wood,pine.woodMaterial,new T.Vector3(1.18,1.04,1.18)],
    ['Event_FallenTree_FallenFoliage',pine.foliage,pine.foliageMaterial,new T.Vector3(1.22,1.08,1.22)],
  ]){
    const mesh=new T.Mesh(geo,base.clone());
    mesh.name=name;mesh.position.set(crownStart,crownY,0);mesh.rotation.z=-PI/2;
    mesh.scale.copy(scale);mesh.castShadow=mesh.receiveShadow=true;farCrown.add(mesh);
    fallenDecorMats.push(mesh.material);
  }
  const looseLeaves=[],spray=[];
  const particleRoot=new T.Group();particleRoot.name='Event_FallenTree_Particles';scene.add(particleRoot);
  for(let i=0;i<24;i++){
    const material=new T.MeshStandardMaterial({color:leaf[i%leaf.length],roughness:1,flatShading:true});
    const particle=new T.Mesh(new T.TetrahedronGeometry(.075+(i%3)*.035,0),material);particle.visible=false;particle.castShadow=true;particleRoot.add(particle);looseLeaves.push(particle);
  }
  for(let i=0;i<22;i++){
    const material=new T.MeshStandardMaterial({color:0xc5ecf0,roughness:.4,flatShading:true,transparent:true,depthWrite:false});
    const particle=new T.Mesh(new T.TetrahedronGeometry(.075+(i%3)*.035,0),material);particle.visible=false;particleRoot.add(particle);spray.push(particle);
  }
  let frozen=false;
  return s=>{
    const bridge=s.treeBridge??{phase:'standing',progress:0,age:0};
    const phase=bridge.phase??'standing',progress=clamp(bridge.progress??0),age=max(0,bridge.age??0);
    if(phase==='standing'&&standing.rotation.z===0&&!fallen.visible)return;
    if(frozen&&phase==='open'&&age>3)return;
    frozen=false;
    const blend=phase==='open'?1:taper((progress-.86)/.14);
    standing.visible=blend<1;fallen.visible=blend>0;
    standing.rotation.z=-PI*.5*progress*(.24+.76*progress);
    standing.position.y=rootY+1.7*sin(standing.rotation.z);
    setOpacity(standingMats,1-blend);
    setOpacity(bridgeMats,blend);
    setOpacity(fallenDecorMats,blend);
    const live=phase==='falling'&&progress>.7||phase==='open'&&age<2.85;
    const landAge=max(0,age-1.42),impact=taper(landAge/.23),fade=1-clamp((age-1.72)/1.08);
    for(let i=0;i<looseLeaves.length;i++){
      const p=(i*1.618)%1,a=i*2.39,side=i%2?-1:1,leafParticle=looseLeaves[i];leafParticle.visible=live;
      if(!live)continue;
      leafParticle.position.set(middle.x-96+5+p*10+cos(a)*2.2,
        deckHeight(middle.x+5+p*8,0)+.35+sin(min(1,progress)*PI)*(1.1+p*2.1),middle.y-64+side*(3.3+p*3.2));
      leafParticle.rotation.set(a+age*3,a*.7,age*5+i);leafParticle.scale.setScalar(.4+.45*p);
    }
    for(let i=0;i<spray.length;i++){
      const p=(i*1.713)%1,a=i*2.12,drop=spray[i];drop.visible=impact>.01&&fade>.01;
      if(!drop.visible)continue;
      drop.position.set(middle.x-96+6.4+cos(a)*(p*3.3+.2),-.63+impact*(.28+p*1.75),middle.y-64+sin(a)*(p*2.7+.2));
      drop.rotation.set(a*2,age*4,a);drop.scale.setScalar((.3+.75*impact)*fade);drop.material.opacity=.74*fade;
    }
    if(phase==='open'&&age>=3)frozen=true;
  };
}

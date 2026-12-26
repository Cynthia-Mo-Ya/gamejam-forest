import * as T from '../../vendor/three.module.min.js';
const {sin,cos,PI}=Math;

// The ground has coarser cells on mobile. Use the original vertex rows,
// since the index buffer is reordered every time the camera culls tiles.
export function terrainGrid(terrain){
  const grid=terrain?.geometry,params=grid?.parameters;
  if(!params?.widthSegments||!params.heightSegments)return null;
  const cols=params.widthSegments+1,rows=params.heightSegments+1;
  const v=grid.attributes.position;
  function cell(axis,x){
    let lo=0,hi=axis.length-1;
    while(hi-lo>1){
      const mid=(hi+lo)>>1;
      if(axis[mid]>x)hi=mid;else lo=mid;
    }
    return lo;
  }
  const xs=Array.from({length:cols},(_,i)=>v.getX(i));
  const zs=Array.from({length:rows},(_,i)=>v.getZ(i*cols));
  function height(x,z){
    const i=cell(xs,x),j=cell(zs,z),a=i+j*cols;
    const u=(x-xs[i])/(xs[i+1]-xs[i]),w=(z-zs[j])/(zs[j+1]-zs[j]);
    const b=v.getY(a+1),c=v.getY(a+cols);
    return u+w<=1?v.getY(a)*(1-u-w)+b*u+c*w:
      v.getY(a+cols+1)*(u+w-1)+b*(1-w)+c*(1-u);
  }
  // Top left vertex of a square patch around the cell containing (x,z).
  function patch(x,z,pad){
    const start=(axis,value)=>Math.max(0,Math.min(axis.length-2-2*pad,cell(axis,value)-pad));
    return start(xs,x)+start(zs,z)*cols;
  }
  return {height,patch,cols,position:v};
}

// Small-scale dressing, sampled against the same shoulder/river mask as the
// meadow. All pieces are below knee height. No additions to the collision map.
export function understory(scene,layout,sample,mobile){
  let seed=76;
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  const pos=[],colors=[],indices=[],tint=new T.Color();
  const vertex=(x,y,z,f)=>{
    pos.push(x,y,z);colors.push(tint.r*f,tint.g*f,tint.b*f);
    return pos.length/3-1;
  };
  const patch=(x,y,z,a,r,h,w,color)=>{
    const u=cos(a)*r,v=sin(a)*r,dx=sin(a)*w,dz=-cos(a)*w;
    tint.set(color);
    const i=vertex(x,y,z,.42);
    vertex(x+u*.52+dx,y+h*.66,z+v*.52+dz,.91);
    vertex(x+u*.48,y+h*.94,z+v*.48,1.2);
    vertex(x+u*.52-dx,y+h*.66,z+v*.52-dz,.74);
    vertex(x+u,y+h,z+v,1.24);
    indices.push(i,i+1,i+2,i+2,i+3,i,i+1,i+4,i+2,i+2,i+4,i+3);
  };
  const leaf=[0x456924,0x779838,0x879837,0x517427,0x436032];
  const litter=[0xbc6c32,0xf2bb4f,0x9a4822,0xc4913b];
  for(const tr of layout.trees){
    const x=tr.x-96,z=tr.y-64;
    for(let i=0;i<(mobile?6:12);i++){
      const a=rand()*2*PI,r=.49+rand()*1.41;
      const px=x+cos(a)*r,pz=z+sin(a)*r;
      const f=sample(px+96,pz+64);
      if(f.y<0||f.edge<.1)continue;
      if(i<2 && rand()<.59){
        for(let j=0;j<9;j++){
          patch(px,f.y-.034,pz,j*2.4,.19+rand()*.33,.13+rand()*.33,.05+rand()*.092,leaf[j%5]);
        }
      }else{
        patch(px,f.y+.018,pz,a+.52,.09+rand()*.135,rand()*.035,.06,litter[i%4]);
      }
    }
  }
  const floor=terrainGrid(scene.getObjectByName('Terrain_Valley'))?.height;
  // Separate stream for shape and wear. Each cluster still consumes the
  // original four placement samples per stone after generating the leaves.
  let wearSeed=991;
  const wear=()=> (wearSeed=Math.imul(wearSeed,1664525)+1013904223>>>0)/4294967296;
  const stones=[0x908177,0xad8971,0xd3ad83,0x877d73,0xa49c8a,0xac7559,0xb6aa94,0x85766c];
  function pebble(x,y,z,r,color){
    const large=r>.088, small=r<.058, sides=large?(mobile?7:8):small?5:6;
    const a=wear()*2*PI,dx=cos(a),dz=sin(a);
    const w=.63+wear()*.36,h=r*(.43+wear()*.39);
    const cut=wear(),tilt=.18*(wear()-.5);
    // Angular chips have narrower shoulders and a larger flat cut. Rounder
    // stones taper toward an off-centre crown. Bury the skirt below the road.
    const rings=small?[[-.21,1.08,.22],[.91,.61+.12*cut,1.15]]:
      [[-.24,1.02,.16],[.60,.88+.11*cut,.77],[1,.42+.21*cut,1.31]];
    const outline=[];
    for(let i=0;i<sides;i++){
      const angle=(i+wear()*.26)*2*PI/sides;
      const radius=.89+.21*wear()+.085*cos(angle*3+.8);
      outline.push([cos(angle)*radius,sin(angle)*radius*w,.77+.40*wear()]);
    }
    // A short wash of shaded ochre, offset away from the sun. It shares
    // the floor batch and needs no transparent material or shadow pass.
    if(!small&&floor){
      const cx=x+h*.43,cz=z-h*.34;
      tint.copy(sample(x+96,z+64).soil);
      const center=vertex(cx,floor(cx,cz)+.003,cz,.07);
      for(let i=0;i<sides;i++){
        const [u,v]=outline[i];
        const px=cx+1.34*r*(u*dx-v*dz),pz=cz+1.34*r*(u*dz+v*dx);
        vertex(px,floor(px,pz)+.002,pz,.98);
        indices.push(center,center+(i+1)%sides+1,center+i+1);
      }
    }
    tint.set(color);
    const start=pos.length/3;
    for(let k=0;k<rings.length;k++){
      const [height,scale,light]=rings[k];
      for(let i=0;i<sides;i++){
        const [u,v,shade]=outline[i],lip=k===rings.length-1;
        const p=(u*scale+(lip?.083:0))*r,q=v*scale*r;
        const px=x+p*dx-q*dz,pz=z+p*dz+q*dx;
        const level=(floor?floor(px,pz):y)+h*(height+u*tilt+wear()*.055);
        const top=vertex(px,level,pz,light*shade*(lip&&i===1?1.39:1));
        if(!k)continue;
        const next=start+k*sides+(i+1)%sides;
        indices.push(top-sides,top,next,top-sides,next,next-sides);
      }
    }
    const rim=start+(rings.length-1)*sides;
    for(let i=1;i<sides-1;i++)indices.push(rim,rim+i+1,rim+i);
  }
  const patches=[],slab=layout.buildings_minxy_maxxy?.garage;
  const attempts=Math.ceil(layout.width*layout.height*(mobile?.098:.173));
  for(let i=0;i<attempts;i++){
    const x=rand()*layout.width,z=rand()*layout.height;
    const f=sample(x,z);
    if(f.y<-.64||f.edge>1.1||f.edge<-.85||f.root<.72)continue;
    const start=indices.length,center=new T.Vector3(x-95.75,f.y,z-63.74);
    for(let j=0;j<3;j++){
      const xx=x+rand()*.49,zz=z+rand()*.52,y=sample(xx,zz).y;
      const r=.032+rand()**2*.115,p=pos.length,k=indices.length;
      pebble(xx-96,y,zz-64,r,stones[Math.floor(rand()*stones.length)]);
      // Discard only stones reaching the concrete after consuming their
      // placement and wear samples so the rest of the valley stays identical.
      if(slab&&xx+r>=slab[0]&&xx-r<=slab[2]&&zz+r>=slab[1]&&zz-r<=slab[3]){
        pos.length=colors.length=p;indices.length=k;
      }
    }
    if(indices.length>start)patches.push({start,end:indices.length,sphere:new T.Sphere(center,1.2)});
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const o=new T.Mesh(geometry,material);o.name='ForestFloor';o.receiveShadow=true;
  // The first part of the index is the unchanged leaf litter. Only update
  // the gravel tail when a cluster enters or leaves the padded camera view.
  if(patches.length){
    const index=geometry.index,offset=patches[0].start;
    index.setUsage(T.StreamDrawUsage);
    for(const patch of patches)patch.source=index.array.slice(patch.start,patch.end);
    const frustum=new T.Frustum(),view=new T.Matrix4();
    o.onBeforeRender=(_renderer,_scene,camera)=>{
      view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(view.multiply(o.matrixWorld),camera.coordinateSystem);
      let changed=false;
      for(const p of patches){
        const visible=camera.position.distanceToSquared(p.sphere.center)<(mobile?34:54)**2&&
          frustum.intersectsSphere(p.sphere);
        if(p.visible!==visible){changed=true;p.visible=visible}
      }
      if(!changed)return;
      let n=offset;
      for(const p of patches)if(p.visible){
        index.array.set(p.source,n);n+=p.source.length;
      }
      if(n>offset){
        index.clearUpdateRanges();index.addUpdateRange(offset,n-offset);index.needsUpdate=true;
      }
      geometry.setDrawRange(0,n);
    };
  }
  scene.add(o);
}

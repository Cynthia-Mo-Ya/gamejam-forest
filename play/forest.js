import * as T from './vendor/three.module.min.js';
import {effects} from './gpu/effects.js';
import {paint} from './editor/paint.js';
import {broadCrown} from './broadleaf.js';
import {treeMaterials} from './needles.js';
import {seeded,trunkFrame} from './trunk-frame.js';

const specs = {
  pine:  {height:9.65, radius:.36, bark:'#985730', leaves:['#477f3e','#5e923c','#729d39','#428347']},
  birch: {height:7.7,  radius:.26, bark:'#efdfbd', leaves:['#69982c','#82a943','#aac149','#5c9130']},
  maple: {height:8.5,  radius:.32, bark:'#995332', leaves:['#bd4820','#eb7121','#ee9e2f','#be351c']},
  oak:   {height:8.1,  radius:.32, bark:'#985732', leaves:['#466d2c','#64892d','#8ea13b','#427236']},
};
const {cos,sin,PI} = Math;
const up = new T.Vector3(0,1,0);
function radial(angle,r,y) { return new T.Vector3(r*cos(angle),y,r*sin(angle)); }

class Surface {
  vertices = []; normals = []; colors = []; uv = []; indices = [];
  point(p,n,c,f,u,v) {
    this.vertices.push(p.x,p.y,p.z); this.normals.push(n.x,n.y,n.z);
    this.colors.push(c.r*f,c.g*f,c.b*f); this.uv.push(u,v);
  }
  strip(offset,length) {
    for (let i=offset;i<offset+length-1;i++) this.indices.push(i,i+length,i+1, i+1,i+length,i+1+length);
  }
  geometry() {
    const geo=new T.BufferGeometry();
    for(const [key,values,size] of [['position',this.vertices,3],['normal',this.normals,3],['color',this.colors,3],['uv',this.uv,2]])
      geo.setAttribute(key,new T.Float32BufferAttribute(values,size));
    geo.setIndex(this.indices); geo.computeBoundingBox(); geo.computeBoundingSphere();
    return geo;
  }
}

// Continuous tapered rings, flared at the soil, with bark flowing up the grain.
function limb(mesh, rings, color, sides) {
  const axis=rings.at(-1)[0].clone().sub(rings[0][0]).normalize();
  const q=new T.Quaternion().setFromUnitVectors(up,axis);
  for(let j=0;j<rings.length;j++) {
    const [center,radius,shade]=rings[j], offset=mesh.vertices.length/3;
    for(let i=0;i<=sides;i++) {
      const a=i*PI*2/sides;
      const n=radial(a,1,0).applyQuaternion(q);
      const p=center.clone().addScaledVector(n,radius*(1+.062*cos(5*a)));
      mesh.point(p,n,color,shade*(.94+sin(a*3)*.11),i/sides,center.distanceTo(rings[0][0])*.38);
    }
    if(j) mesh.strip(offset-sides-1,sides+1);
  }
}

function trunk(kind) {
  const spec=specs[kind], h=spec.height, r=spec.radius, wood=new T.Color(spec.bark);
  const mesh=new Surface(), rand=seeded(371);
  const top=kind==='pine' ? h*.916:h*.84;
  const base=[radial(0,0,-.41),r*1.62,.24], waist=[radial(0,0,.76),r,.91];
  const stem=[radial(0,.05,3.1),r*.81,.89], tip=[radial(0,0,top),.031,.41];
  limb(mesh,[base,[radial(0,0,.14),r*1.29,.57],waist,stem,[radial(2,.1,top*.61),r*.57,.65],tip],wood,13);
  const stemIndexCount=mesh.indices.length;
  for(let j=0;j<6;j++) {
    const a=j*PI/3+rand()*.43;
    limb(mesh,[[radial(a,.04,.36+rand()*.095),r*.45,.72],[radial(a,r*1.36,.087),r*.4,.58],
      [radial(a+.19,.78+rand()*.28,-.19),.035,.32]],wood,5);
  }
  const pine=kind==='pine', limbs=pine?10:7;
  for(let j=0;j<limbs;j++) {
    const a=j*2.4, y=2.92+j*(top-3.65)/limbs;
    const end=radial(a+.14,pine ? .41+rand()*.44:1.31+rand()*.55,y+(pine?rand()*.48:1.59));
    const fork=radial(a,pine?.41:.68,y+(pine?.09:.53));
    limb(mesh,[[radial(0,0,y),r*(pine?.21:.44),.72],[fork,r*(pine?.11:.29),.74],[end,.019,.63]],wood,5);
    if(!pine) {
      limb(mesh,[[fork,r*.19,.65],[radial(a-.46,1.52,y+1.48),.016,.51]],wood,4);
    }
  }
  const geometry=mesh.geometry();
  geometry.userData.stemIndexCount=stemIndexCount;
  return geometry;
}

// Curved spruce boughs. Fold the sides down either side of each main shoot,
// sweep tips up slightly, and keep clear air between consecutive whorls.
function spruce(spec,mobile){
  const mesh=new Surface(), rand=seeded(641);
  function bough(a,base,offset,reach,drop,width,roll,shade,color,rows=5){
    const dir=radial(a,1,0),side=radial(a+PI*.5,1,0);
    const twist=(rand()-.5)*.48, curve=rand()*.22-.12;
    // Fixed at startup. Keep every shoot and its full painted outline on touch.
    const cols=mobile?3:5;
    if(mobile)rows=Math.min(4,rows);
    for(let j=0;j<rows;j++){
      const t=j/(rows-1), start=mesh.vertices.length/3;
      const ridge=base+drop*t+width*(.094*cos(t*PI*2+.22)-.21*t+.165*t**6);
      for(let k=0;k<cols;k++){
        const u=k/(cols-1),v=2*u-1, arch=Math.abs(v);
        const swing=roll+twist*t;
        const p=dir.clone().multiplyScalar(offset+t*reach+width*.11*arch);
        p.addScaledVector(side,width*(v*(1-.39*t*t)+curve*t*t));
        p.y=ridge+width*(swing*v-(.76-.26*t*t)*arch+.06*sin(t*11+u*11));
        const n=dir.clone().multiplyScalar(.51+.31*t).addScaledVector(side,.54*v-swing);
        n.y=.79-.32*arch+.13*t;n.normalize();
        mesh.point(p,n,color,shade*(.19+1.02*t)*(1+.19*arch),u,t);
      }
      if(j)mesh.strip(start-cols,cols);
    }
  }
  for(let i=0;i<8;i++){
    const level=i/7, count=Math.round(7.4-3.55*level);
    for(let j=0;j<count;j++){
      const a=i*2.38+(j+.44*rand())*PI*2/count;
      const y=4.1+level*5.06+.43*(rand()-.5);
      const reach=(2.78-level*2.15)*(.85+.29*rand());
      const width=(1.15-level*.75)*(.91+rand()*.25);
      const drop=-1.18+.77*level+.43*(rand()-.5);
      const r=rand(), color=new T.Color(spec.leaves[Math.floor(r*4)]);
      const shade=(.98+.32*level)*(.95+.3*rand()),roll=(rand()-.5)*.55;
      bough(a,y,-.03,reach,drop,width,roll,shade,color);
      if((i+j)%3===0){
        const side=rand()<.5?-1:1;
        bough(a+.44*side,y+.33+drop*.21,reach*.19,reach*.63,drop*.83,width*.61,roll-side*.13,shade*.94,color,3);
      }
    }
  }
  for(let i=0;i<5;i++){
    bough(i*PI*.4,8.14,0,.24,1.89-i*.07,.38,.12,1.24,new T.Color(0x65963b),3);
  }
  return mesh.geometry();
}

function crown(kind,mobile){
  return kind==='pine' ? spruce(specs.pine,mobile) : broadCrown(kind,specs[kind],new Surface(),seeded);
}

// A few story trees are individual meshes rather than instances. Keeping
// their source here makes their bark, bough spacing and needle cards exactly
// match the forest around them.
export function forestPineParts(mobile=false){
  const materials=treeMaterials();
  return {
    wood:trunk('pine'),
    foliage:crown('pine',mobile),
    woodMaterial:materials.wood,
    foliageMaterial:materials.leaves.pine,
  };
}

// The eye and the sun see different sets of trees. Keep the two lists small
// without ever replacing the geometry or changing the number of branches.
function treePart(scene,name,geometry,material,capacity,shade) {
  const view=new T.InstancedMesh(geometry,material,capacity);
  view.name=name; view.frustumCulled=false; view.receiveShadow=true;
  view.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(view);
  let shadow=null;
  if(shade) {
    shadow=new T.InstancedMesh(geometry,material,capacity);
    shadow.name=name+'_shadow'; shadow.frustumCulled=false; shadow.castShadow=true;
    shadow.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // The second instance buffer is submitted only in the shadow pass.
    shadow.onBeforeShadow=()=>{shadow.count=shadow.userData.casters};
    shadow.onAfterShadow=()=>{shadow.count=0};
    scene.add(shadow);
  }
  const center=geometry.boundingBox.getCenter(new T.Vector3());
  const half=geometry.boundingBox.getSize(new T.Vector3()).multiplyScalar(.5);
  return {view,shadow,center,half};
}

// An affine transform maps the centre exactly. The absolute row sums of its
// scaled axes give the same enclosing box as transforming all eight corners.
function instanceBounds(box,{center,half},matrix){
  const m=matrix.elements,{x,y,z}=half;
  const dx=Math.abs(m[0])*x+Math.abs(m[4])*y+Math.abs(m[8])*z;
  const dy=Math.abs(m[1])*x+Math.abs(m[5])*y+Math.abs(m[9])*z;
  const dz=Math.abs(m[2])*x+Math.abs(m[6])*y+Math.abs(m[10])*z;
  const c=box.min.copy(center).applyMatrix4(matrix);
  box.max.set(c.x+dx,c.y+dy,c.z+dz);
  box.min.set(c.x-dx,c.y-dy,c.z-dz);
}

// These attributes are packed anew from slot zero. Capacity includes the
// entire valley, but only this pass's prefix is read by the GPU.
function uploadInstances(attribute,count){
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0,count*attribute.itemSize);
  attribute.needsUpdate=true;
}

export function plantForest(scene,layout,names,ground) {
  for(const [name,object] of Object.entries(names)) {
    if(name.startsWith('Tree_') || name.startsWith('Grove_') || name==='Understory') object.visible=false;
  }
  scene.updateMatrixWorld(true);
  const sun=scene.children.find(o=>o.isDirectionalLight && o.castShadow);
  const mobile=typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches;
  const materials=treeMaterials(), assets=new Map(), batches=[];
  const entries=[];
  const trees=layout.trees.map((tree,index)=>{
    const suffix=String(index).padStart(3,'0');
    const {kind,x,y,grove}=tree,{angle,scale,height,random:rand}=trunkFrame(tree,index);
    const origin=new T.Vector3(x-96,ground(x,y),y-64);
    const rotation=new T.Quaternion().setFromAxisAngle(up,angle);
    const size=new T.Vector3(scale,height,scale);
    const tint=grove ? new T.Color(1,1,1) : new T.Color(.88+rand()*.27,1,.82+rand()*.31).multiplyScalar(.81+rand()*.41);
    if(!assets.has(kind)) {
      const capacity=layout.trees.filter(t=>t.kind===kind).length;
      const wood=treePart(scene,'Woodland_'+kind+'_wood',trunk(kind),kind==='birch'?materials.birch:materials.wood,capacity,sun);
      const leaves=treePart(scene,'Woodland_'+kind+'_leaves',crown(kind,mobile),materials.leaves[kind],capacity,sun);
      assets.set(kind,[wood,leaves]); batches.push(wood,leaves);
    }
    const parts=assets.get(kind);
    const lift=Math.max(0,2.68-parts[1].view.geometry.boundingBox.min.y*size.y);
    const spread=kind==='pine'?.84+.29*rand():.92+.14*rand();
    const group=new T.Group();
    group.name='ForestTree_'+suffix; group.position.copy(origin);
    group.userData.treeIndex=index; group.userData.grove=grove;

    // Every trunk has a gameplay pivot. Keep the same local transforms for
    // both the instanced woodland and its individually notched/falling trees.
    const stem=new T.Matrix4().compose(new T.Vector3(),rotation,size);
    const canopy=stem.clone().scale(new T.Vector3(spread,1,spread));
    canopy.elements[13]=lift;
    const entry={group,near:null,parts,local:[stem,canopy],tint};
    entries.push(entry);
    // The extra two meshes are only needed when the player actually hits a
    // tree. Access from timber.js also builds them for a restored cut stump.
    Object.defineProperty(group.userData,'near',{get(){
      if(entry.near) return entry.near;
      const near=new T.Group();
      near.name='near'; near.visible=false;
      near.scale.copy(size); near.quaternion.copy(rotation);
      for(const {view} of parts) {
        const mesh=new T.Mesh(view.geometry,view.material);
        mesh.castShadow=mesh.receiveShadow=true;
        near.add(mesh);
      }
      const leaves=near.children[1];
      leaves.position.y=lift/size.y;
      leaves.scale.set(spread,1,spread);
      if(!grove) {
        const original=leaves.material;
        leaves.material=original.clone();
        leaves.material.onBeforeCompile=original.onBeforeCompile;
        leaves.material.color.copy(tint);
      }
      // Unhit trees render through the two batches. Only put a gameplay
      // pivot in the scene graph once it has an individual mesh to render.
      group.add(near);
      scene.add(group);
      return entry.near=near;
    }});
    if(tree.paint){
      // The shared-geometry dye uses a GLSL patch. On the TSL path bake
      // the edited tree's colours into its own vertices once at load time.
      paint({id:'tree-'+suffix,object:group,category:'树木',originalKeys:effects?null:{}},tree.paint);
      entry.painted=entry.near.visible;
    }
    return group;
  });

  function update(state,cam,time=0) {
    for(const entry of entries) {
      const {group}=entry, {treeIndex}=group.userData, tree=state?.trees?.[treeIndex];
      if(entry.painted || tree?.cut || tree?.hits) group.userData.near.visible=true;
      else if(entry.near) entry.near.visible=false;
      group.visible=true;
      if(!tree?.cut) group.rotation.z=Math.sin(time*.85+treeIndex)*.006;
    }
  }

  const viewMatrix=new T.Matrix4(), eye=new T.Frustum();
  const bounds=new T.Box3(), matrix=new T.Matrix4();
  const ray=new T.Vector3(), footprint=new T.Box3(), p=new T.Vector3();
  function shadowInView(bounds) {
    // A tree outside the picture can still cast over a visible path. Extrude
    // its full bounds down the sun's ray past the valley floor and riverbed.
    const length=(bounds.max.y+2)/Math.max(.001,-ray.y);
    footprint.copy(bounds);
    footprint.expandByPoint(p.copy(bounds.min).addScaledVector(ray,length));
    footprint.expandByPoint(p.copy(bounds.max).addScaledVector(ray,length));
    return eye.intersectsBox(footprint.expandByScalar(.5));
  }
  function prepareForest(camera,reflection=false) {
    if(camera) {
      camera.updateMatrixWorld();
      eye.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);
    }
    if(sun&&!reflection) {
      sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      ray.subVectors(sun.target.position,sun.position);
    }
    const shade=reflection?null:sun?.shadow.getFrustum();
    for(const {view,shadow} of batches) {
      view.count=0;
      if(shadow) shadow.userData.casters=0;
    }
    for(const {group,near,parts,local,tint} of entries) {
      if(!group.visible || near?.visible) continue;
      group.updateMatrix();
      for(let k=0;k<2;k++) {
        const {view,shadow}=parts[k];
        matrix.multiplyMatrices(group.matrix,local[k]);
        instanceBounds(bounds,parts[k],matrix);
        const visible=!camera || eye.intersectsBox(bounds);
        if(visible) {
          view.setMatrixAt(view.count,matrix);
          if(k===1) view.setColorAt(view.count,tint);
          view.count++;
        }
        if(shade && shade.intersectsBox(bounds) && (visible || shadowInView(bounds))) {
          shadow.setMatrixAt(shadow.userData.casters++,matrix);
        }
      }
    }
    for(const {view,shadow} of batches) {
      view.visible=view.count>0;
      if(view.visible) {
        uploadInstances(view.instanceMatrix,view.count);
        if(view.instanceColor) uploadInstances(view.instanceColor,view.count);
      }
      if(shadow) {
        shadow.visible=shadow.userData.casters>0;
        shadow.count=0;
        if(shadow.visible) uploadInstances(shadow.instanceMatrix,shadow.userData.casters);
      }
    }
  }
  prepareForest();
  return {trees,update,prepareForest};
}

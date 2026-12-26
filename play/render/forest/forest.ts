import {touchScreen} from '../../runtime/viewport.ts';
import {staged} from '../../runtime/loading-steps.ts';
import * as T from '../../vendor/three.module.min.js';
import {treePaint,treeGeometry,paintedBatches} from '../scene/tree-colors.ts';
import {trunk,crown,treeKind,type Kind} from './tree-model.ts';
import {treeMaterials} from './needles.ts';
import {trunkFrame} from '../../../packages/gameplay/trunk-frame.ts';

import type {Ground} from '../../../packages/core/geography.ts';
import type {Valley} from '../../data/valley.ts';
import type {Surface} from '../model.ts';
import {treePart,instanceBounds,uploadInstances,setTreeColor,type TreeBatch,type TreePart} from './tree-batch.ts';

interface Entry {
  group:T.Group;near:T.Group|null;parts:TreePart[];height:number;
  local:T.Matrix4[];tint:T.Color;dyes:ReturnType<typeof treePaint>|null;distant:boolean;
}
const {PI}=Math;
const up=new T.Vector3(0,1,0);

export const plantForest=staged(function*(scene:T.Scene,layout:Valley,names:Record<string,T.Object3D>,ground:Ground) {
  for(const [name,object] of Object.entries(names)) {
    if(name.startsWith('Tree_') || name.startsWith('Grove_') || name==='Understory') object.visible=false;
  }
  scene.updateMatrixWorld(true);
  const sun=scene.children.find((o):o is T.DirectionalLight=>o instanceof T.DirectionalLight&&o.castShadow);
  const mobile=touchScreen();
  const materials=treeMaterials(), assets=new Map<Kind,TreePart[]>(),batches:TreePart[]=[],views:TreeBatch[]=[];
  const entries:Entry[]=[];
  const trees:T.Group[]=[],capacities=new Map<string|undefined,number>();
  for(const {kind} of layout.trees)capacities.set(kind,(capacities.get(kind)??0)+1);
  for(const [index,tree] of layout.trees.entries()){
    const suffix=String(index).padStart(3,'0');
    const {x,y,grove}=tree,kind=treeKind(tree.kind),{angle,scale,height,random:rand}=trunkFrame(tree,index);
    const origin=new T.Vector3(x-96,ground(x,y)+(tree.rootOffset??0),y-64);
    const rotation=new T.Quaternion().setFromAxisAngle(up,angle);
    const size=new T.Vector3(scale,height,tree.depthScale??scale);
    const tint=grove ? new T.Color(1,1,1) : new T.Color(.88+rand()*.27,1,.82+rand()*.31).multiplyScalar(.81+rand()*.41);
    if(!assets.has(kind)) {
      const capacity=capacities.get(kind)!;
      const wood=treePart(scene,'Woodland_'+kind+'_wood',trunk(kind),trunk(kind,true),kind==='birch'?materials.birch:materials.wood,capacity,sun);
      const leaves=treePart(scene,'Woodland_'+kind+'_leaves',crown(kind,mobile),crown(kind,mobile,true),materials.leaves[kind],capacity,sun);
      assets.set(kind,[wood,leaves]); batches.push(wood,leaves);
      views.push(wood.view,wood.far,leaves.view,leaves.far);
      yield;
    }
    const parts=assets.get(kind)!;
    const dyes=tree.paint?treePaint(parts,tint,tree.paint):null;
    if(dyes)for(let k=0;k<2;k++){
      if(dyes[k])parts[k].painted??=paintedBatches(parts[k],views);
    }
    const lift=Math.max(0,2.68-parts[1].view.geometry.boundingBox!.min.y*size.y);
    const spread=kind==='pine'?.84+.29*rand():.92+.14*rand();
    const group=new T.Group();
    group.name='ForestTree_'+suffix; group.position.copy(origin);
    group.userData.treeIndex=index; group.userData.grove=grove;

    // Every trunk has a gameplay pivot. Keep the same local transforms for
    // both the instanced woodland and its individually notched/falling trees.
    const stem=new T.Matrix4().compose(new T.Vector3(),rotation,size);
    const canopy=stem.clone().scale(new T.Vector3(spread,1,spread));
    canopy.elements[13]=lift;
    const entry:Entry={group,near:null,parts,height,local:[stem,canopy],tint,dyes,distant:false};
    entries.push(entry);
    // The extra two meshes are only needed when the player actually hits a
    // tree. Access from the felling view also builds them for a restored cut stump.
    Object.defineProperty(group.userData,'near',{get(){
      if(entry.near) return entry.near;
      const near=new T.Group();
      near.name='near'; near.visible=false;
      near.scale.copy(size); near.quaternion.copy(rotation);
      for(let k=0;k<2;k++) {
        const mesh=new T.Mesh(treeGeometry(parts[k],dyes?.[k]),parts[k].view.material);
        mesh.castShadow=mesh.receiveShadow=true;
        near.add(mesh);
      }
      const leaves=near.children[1] as Surface<T.MeshLambertMaterial>;
      leaves.position.y=lift/size.y;
      leaves.scale.set(spread,1,spread);
      if(!grove&&!dyes?.[1]) {
        const original=leaves.material;
        leaves.material=original.clone();
        // The GLSL hook is ignored on TSL, but copying it would split
        // an otherwise identical node material into a new cache entry.
        if(!('isNodeMaterial' in original && original.isNodeMaterial))leaves.material.onBeforeCompile=original.onBeforeCompile;
        leaves.material.color.copy(tint);
      }
      group.add(near);
      return entry.near=near;
    }});
    trees.push(group);
  }

  function update(state:{trees?:{cut?:boolean;hits?:number}[]}|null,_camera?:T.Camera|null,time=0) {
    for(const entry of entries) {
      const {group}=entry, {treeIndex}=group.userData, tree=state?.trees?.[treeIndex];
      // Aiming can also request a near mesh. Only notched standing trees
      // need scene traversal; stumps and falling crowns have their own nodes.
      group.visible=!tree?.cut;
      if(group.visible&&tree?.hits){
        group.userData.near.visible=true;
        if(!group.parent)scene.add(group);
      }else if(entry.near){
        entry.near.visible=false;
        if(group.parent===scene)group.removeFromParent();
      }
      if(group.visible)group.rotation.z=Math.sin(time*.85+treeIndex)*.006;
    }
  }

  const viewMatrix=new T.Matrix4(), eye=new T.Frustum();
  const bounds=new T.Box3(), matrix=new T.Matrix4();
  const ray=new T.Vector3(), footprint=new T.Box3(), p=new T.Vector3();
  function shadowInView(bounds:T.Box3) {
    // A tree outside the picture can still cast over a visible path. Extrude
    // its full bounds down the sun's ray past the valley floor and riverbed.
    const length=(bounds.max.y+2)/Math.max(.001,-ray.y);
    footprint.copy(bounds);
    footprint.expandByPoint(p.copy(bounds.min).addScaledVector(ray,length));
    footprint.expandByPoint(p.copy(bounds.max).addScaledVector(ray,length));
    // Cover the small camera turn allowed between cached shadow updates.
    return eye.intersectsBox(footprint.expandByScalar(2.5));
  }
  function prepareForest(camera?:T.PerspectiveCamera,reflection=false,openings:((bounds:T.Box3)=>boolean)|null=null,compact=false) {
    if(camera) {
      camera.updateMatrixWorld();
      eye.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);
    }
    const cast=!reflection&&sun&&(sun.shadow.autoUpdate||sun.shadow.needsUpdate);
    if(cast) {
      sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
      sun.shadow.updateMatrices(sun);
      ray.subVectors(sun.target.position,sun.position);
    }
    const shade=cast?sun.shadow.getFrustum():null;
    // A zoomed photo or first-person lens can show a far tree in close-up.
    const magnification=camera?.isPerspectiveCamera
      ?Math.max(1,camera.projectionMatrix.elements[5]*Math.tan(35*PI/180)):1;
    for(const view of views)view.count=0;
    for(const {shadow} of batches)if(shadow)shadow.userData.casters=0;
    for(const entry of entries) {
      const {group,near,parts,local,tint,dyes}=entry;
      if(!group.visible || near?.visible) continue;
      // Hysteresis keeps swaying trees at the same detail while the
      // camera bobs. A reflection must not change the main eye's choice.
      if(camera&&!reflection){
        const limit=compact?(entry.distant?32:36):(entry.distant?88:96)*magnification;
        entry.distant=group.position.distanceToSquared(camera.position)>limit*limit;
      }
      group.updateMatrix();
      for(let k=0;k<2;k++) {
        const {shadow}=parts[k];
        matrix.multiplyMatrices(group.matrix,local[k]);
        instanceBounds(bounds,parts[k],matrix);
        const visible=!camera || eye.intersectsBox(bounds)&&(!openings||openings(bounds));
        if(visible) {
          const dye=dyes?.[k],batch=dye?parts[k].painted!:parts[k];
          const view=camera&&!reflection&&entry.distant?batch.far:batch.view;
          view.setMatrixAt(view.count,matrix);
          if(k===1||dye)setTreeColor(view,group.userData.treeIndex,tint,dye);
          view.count++;
        }
        if(shadow && shade && shade.intersectsBox(bounds) && (visible || shadowInView(bounds))) {
          shadow.setMatrixAt(shadow.userData.casters++,matrix);
        }
      }
    }
    for(const view of views) {
      if(view.userData.colorSlots)view.userData.colorSlots.length=view.count;
      view.visible=view.count>0;
      if(view.visible) {
        uploadInstances(view.instanceMatrix,view.count);
        if(view.userData.colorsChanged){
          view.userData.colorsChanged=false;
          if(view.instanceColor) uploadInstances(view.instanceColor,view.count);
          else{
            const {treeTint,treeDye}=view.geometry.attributes;
            uploadInstances(treeTint,view.count);
            uploadInstances(treeDye,view.count);
          }
        }
      }
    }
    for(const {view,far,shadow} of batches)if(shadow&&sun) {
      // The lower-resolution sun maps don't need the extra subdivisions
      // of the bark and leaf cards. Keep 4K desktop shadows at full detail.
      shadow.geometry=sun.shadow.mapSize.x<=2048?far.geometry:view.geometry;
      shadow.visible=shadow.userData.casters>0;
      shadow.count=0;
      if(shadow.visible) uploadInstances(shadow.instanceMatrix,shadow.userData.casters);
    }
  }
  // Read the trunk without constructing an individual tree for a swing
  // that might be cancelled. Painted trees may have their own geometry.
  function cutSource(index:number,preview=false){
    const {parts,height,near,dyes}=entries[index];
    if(preview&&!near&&dyes?.[1])treeGeometry(parts[1],dyes[1],true);
    const wood=near?.children[0] as Surface|undefined;
    return {geometry:wood?.geometry??treeGeometry(parts[0],dyes?.[0],preview),scaleY:near?.scale.y??height};
  }
  function clearCutPreview(){
    for(const part of batches)if(part.preview)part.preview=null;
  }
  prepareForest();
  return {trees,update,prepareForest,cutSource,clearCutPreview};
});

import * as T from '../play/vendor/three.module.min.js';
import {paintItem} from './color.js';

// Only resources made for the copy belong to it. Mesh geometry and texture
// atlases stay shared, and color.js isolates vertex data on the first edit.
const owned = new WeakMap();

// Object3D.copy and Material.copy JSON-serialize userData. Game metadata can
// point back into the graph (trailer, close-up tree, etc.). Never temporarily
// clear the original: clone the node first, then remap metadata in a second pass.
function shallow(source) {
  return Object.create(source, {userData:{value:{}}}).clone(false);
}

function metadata(value, links) {
  if (typeof value === 'function') return; // gameplay callbacks close over the original
  if (!value || typeof value !== 'object') return value;
  if (links.has(value)) return links.get(value);
  if (value.isColor || value.isVector2 || value.isVector3 || value.isVector4 ||
      value.isQuaternion || value.isEuler || value.isMatrix4) return value.clone();
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) return;
  const result = Array.isArray(value) ? [] : {};
  links.set(value,result);
  for (const [key, v] of Object.entries(value)) {
    if (key === '__proto__') continue;
    const copy = metadata(v,links);
    if (copy !== undefined) result[key] = copy;
  }
  return result;
}

function individualCliff(mesh) {
  const material = mesh.material;
  if (mesh.userData.rockTint) material.color.multiply(mesh.userData.rockTint);
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '|individual-cliff';
  material.onBeforeCompile = function(shader,renderer) {
    compile.call(this,shader,renderer);
    shader.vertexShader = shader.vertexShader.replace('instanceMatrix*vec4(position','modelMatrix*vec4(position');
  };
  mesh.visible = true;
}

export function cloneActor(source,id,name,scene) {
  // Read the lazily built group before visiting the tree's children.
  const near = source.object.userData.near;
  const nodes = new Map(), materials = new Map(), skeletons = new Map();
  const resources = new Set(), pose = [];
  function material(original) {
    if (materials.has(original)) return materials.get(original);
    const copy = shallow(original);
    copy.onBeforeCompile = original.onBeforeCompile;
    copy.customProgramCacheKey = original.customProgramCacheKey;
    materials.set(original,copy);
    resources.add(copy);
    return copy;
  }
  function branch(original) {
    const copy = shallow(original);
    nodes.set(original,copy);
    if (original.material) copy.material = Array.isArray(original.material)
      ? original.material.map(material) : material(original.material);
    for (const key of ['customDepthMaterial','customDistanceMaterial']) {
      if (original[key]) copy[key] = material(original[key]);
    }
    if (copy.isInstancedMesh) resources.add(copy);
    if (copy.isBone) pose.push([original,copy]);
    // Shop LOD is computed from the original room's camera distance. Keep
    // these groups independent; other hidden parts (e.g. tools) stay hidden.
    if (/^(Interior_|PetDisplay_|WallTools$)/.test(copy.name)) copy.visible = true;
    for (const child of original.children) copy.add(branch(child));
    return copy;
  }
  const object = branch(source.object);
  const pairs = [...nodes,...materials], links = new Map(pairs);
  for (const [original,copy] of pairs) {
    copy.userData = metadata(original.userData,links);
  }
  // Bind every skin to joints inside the copied hierarchy. A shared armature
  // stays shared within this actor, with its own GPU bone texture.
  for (const [original,copy] of nodes) {
    if (!copy.isSkinnedMesh) continue;
    const rig = original.skeleton;
    if (!skeletons.has(rig)) {
      const skeleton = new T.Skeleton(rig.bones.map(b=>nodes.get(b)),rig.boneInverses.map(m=>m.clone()));
      skeletons.set(rig,skeleton);
      resources.add(skeleton);
    }
    copy.bind(skeletons.get(rig),original.bindMatrix);
    copy.frustumCulled = false;
    copy.boundingBox = copy.boundingSphere = null;
  }
  if (pose.length) object.userData.syncPose = () => {
    for (const [from,to] of pose) {
      to.position.copy(from.position);
      to.quaternion.copy(from.quaternion);
      to.scale.copy(from.scale);
    }
  };
  if (near) {
    const group = nodes.get(near);
    group.visible = true;
    Object.defineProperty(object.userData,'near',{value:group,configurable:true});
  }
  object.userData.editorId = id;
  object.name = name;
  object.visible = true;
  scene.add(object);
  // The scene recognises the existing height-fog hook on insertion. Wrap it
  // afterwards so that a freestanding rock receives fog exactly once.
  if (source.id.startsWith('rock-')) individualCliff(object.children[0]);
  object.updateMatrixWorld(true);
  owned.set(object,resources);
  return {id,name,object,category:source.category,sourceId:source.id};
}

export function releaseActor(item) {
  const resources = owned.get(item.object);
  if (!resources) return;
  item.object.removeFromParent();
  paintItem(item,undefined);
  for (const resource of resources) resource.dispose();
  delete item.object.userData.syncPose;
  owned.delete(item.object);
}

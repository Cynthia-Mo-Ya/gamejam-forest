import * as T from '../play/vendor/three.module.min.js';
import layout from '../design/layout.json';
import scene from '../.work/package-stage/scene.json';
import bytes from '../.work/package-stage/geometry.bin';

// Typed views reference one embedded buffer. No vertex/color quantization.
function attribute([offset, length, width, size, normalized]) {
  const Type = width === 4 ? Float32Array : Uint16Array;
  return new T.BufferAttribute(new Type(bytes.buffer, bytes.byteOffset + offset, length), size, normalized);
}
export async function loadAssets() {
  const material = new T.MeshStandardMaterial(scene.material);
  function restore(data) {
    let node;
    if (data.attributes) {
      const geometry = new T.BufferGeometry();
      for (const [key, spec] of Object.entries(data.attributes)) geometry.setAttribute(key, attribute(spec));
      if (data.index) geometry.setIndex(attribute(data.index));
      node = new T.Mesh(geometry, material);
    } else node = new T.Group();
    node.name = data.name;
    node.userData = data.userData;
    node.position.fromArray(data.position);
    node.quaternion.fromArray(data.quaternion);
    node.scale.fromArray(data.scale);
    for (const child of data.children) node.add(restore(child));
    return node;
  }
  return {layout, model:restore(scene.root)};
}

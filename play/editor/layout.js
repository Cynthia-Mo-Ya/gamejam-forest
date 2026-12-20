import {surface} from '../travel.js';
import {trunkFrame,rootDepth} from '../trunk-frame.js';

// The editor uses Three.js metres. Simulation coordinates start at the
// north-west corner. Keep original indices as seeds even after deletion.
const degrees = Math.PI / 180;
export function sceneInstances(data, id) {
  const rows = [];
  if (!data.deleted.includes(id)) rows.push({ id, pose: data.edits[id], paint: data.paint[id] });
  for (const copy of data.copies)
    if (copy.source === id)
      rows.push({ id: copy.id, pose: data.edits[copy.id] || copy, paint: data.paint[copy.id] });
  return rows.filter((row) => row.pose?.visible !== false);
}

function project(items, prefix, layout, scene, convert, appendCopies = false) {
  // Keep existing network tree IDs stable when publishing extra instances.
  const originals = [], copies = [];
  items.forEach((item, index) => {
    const id = prefix + String(index).padStart(3, '0');
    for (const { id: instance, pose, paint } of sceneInstances(scene, id)) {
      const x = pose ? pose.p[0] + 96 : item.x,
        y = pose ? pose.p[2] + 64 : item.y;
      if (x < 0 || x > layout.width || y < 0 || y > layout.height || !Number.isFinite(x + y))
        throw Error('物体超出林场范围，请移回地图内。');
      const scale = Math.min(4, Math.max(0.25, pose?.s[0] ?? 1));
      const turn = (pose?.r[1] ?? 0) * degrees;
      const target = appendCopies && instance !== id ? copies : originals;
      target.push({ ...item, x, y, paint, ...convert(item, index, scale, turn, pose, instance) });
    }
  });
  if (appendCopies) {
    // Scene 6 assigned copies 1–83 in source order. Keep that stable prefix
    // for saves and room IDs, then append newer trees in creation order.
    const order = tree => Math.max(83, Number(tree.instanceId.slice('copy-'.length)));
    copies.sort((a, b) => order(a) - order(b));
  }
  return originals.concat(copies);
}
export function playtestLayout(layout, scene, published = false) {
  if (!scene) return layout;
  const trees = project(layout.trees, 'tree-', layout, scene, (tree, index, scale, turn, pose, instanceId) => ({
    instanceId,
    // Editor labels are one-based. Protect only 红枫 439 · 副本 81.
    protected: instanceId === 'copy-81' && index === 438 && tree.kind === 'maple',
    heightScale: tree.scale * Math.min(4, Math.max(0.25, pose?.s[1] ?? 1)),
    depthScale: tree.scale * Math.min(4, Math.max(0.25, pose?.s[2] ?? 1)),
    seedIndex: index,
    seedX: tree.x,
    scale: tree.scale * scale,
    turn,
  }), published);
  // Preserve small vertical edits. Older copies can still have the source
  // tree's elevation after moving across slopes. Snap those back to the soil
  // if the stump would be buried or the trunk base would float.
  for (const tree of trees) {
    const pose = scene.edits[tree.instanceId];
    if (!pose) continue;
    const offset = pose.p[1] - surface(layout, tree.x, tree.y);
    if (offset >= -.25 && offset + .055 <= rootDepth * trunkFrame(tree).height) tree.rootOffset = offset;
  }
  const stones = project(layout.stones ?? [], 'river-rock-', layout, scene, (stone, index, scale, turn, pose) => ({
    angle: stone.angle - turn,
    rx: stone.rx * scale,
    rz: stone.rz * scale,
    top: pose ? pose.p[1] + stone.rx * scale : stone.top,
  }));
  return { ...layout, trees, stones, originalTrees: layout.trees, sceneDraft: scene, playtest: !published };
}

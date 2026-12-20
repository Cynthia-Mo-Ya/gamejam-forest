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

function project(items, prefix, layout, scene, convert) {
  return items.flatMap((item, index) => {
    const id = prefix + String(index).padStart(3, '0');
    return sceneInstances(scene, id).map(({ pose, paint }) => {
      const x = pose ? pose.p[0] + 96 : item.x,
        y = pose ? pose.p[2] + 64 : item.y;
      if (x < 0 || x > layout.width || y < 0 || y > layout.height || !Number.isFinite(x + y))
        throw Error('物体超出林场范围，请移回地图内。');
      const scale = Math.min(4, Math.max(0.25, pose?.s[0] ?? 1));
      const turn = (pose?.r[1] ?? 0) * degrees;
      return { ...item, x, y, paint, ...convert(item, index, scale, turn, pose) };
    });
  });
}
export function playtestLayout(layout, scene) {
  if (!scene) return layout;
  const trees = project(layout.trees, 'tree-', layout, scene, (tree, index, scale, turn) => ({
    seedIndex: index,
    seedX: tree.x,
    scale: tree.scale * scale,
    turn,
  }));
  const stones = project(layout.stones, 'river-rock-', layout, scene, (stone, index, scale, turn, pose) => ({
    angle: stone.angle - turn,
    rx: stone.rx * scale,
    rz: stone.rz * scale,
    top: pose ? pose.p[1] + stone.rx * scale : stone.top,
  }));
  return { ...layout, trees, stones, originalTrees: layout.trees, sceneDraft: scene };
}

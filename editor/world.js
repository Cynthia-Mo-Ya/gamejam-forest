import * as T from '../play/vendor/three.module.min.js';
import {surface} from '../play/travel.js';
import {elevation} from '../play/mountain.js';
import {riverStones, riverRockFaces} from '../play/riverbed.js';
import {sunlitValley} from '../play/valley.js';
import {plantForest} from '../play/forest.js';
import {createCable} from '../play/cable.js';
import {furnishCabin} from '../play/cabin.js';
import {dressBuildings} from '../play/carpentry.js';
import {dressShops} from '../play/interiors.js';
import {weighStation} from '../play/mill.js';
import {roadside} from '../play/roadside.js';
import {rackAnchor} from '../play/roadside-collision.js';
import {firewood, cutLog} from '../play/timber.js';
import {vehicleModel} from '../play/vehicle-models.js';
import {board, rides, showroom} from '../play/fleet.js';
import {guardian} from '../play/bears.js';

const serial = i => String(i).padStart(3, '0');
const treeNames = {birch:'白桦', maple:'红枫', oak:'橡树', pine:'云杉'};
const buildings = [
  ['cabin', '林间木屋', 'Cabin'], ['tools', '工具铺', 'ToolShop'],
  ['garage', '车行', 'Garage'], ['denim', '牛仔裤店', 'DenimShop'],
  ['pets', '宠物店', 'PetShop'], ['prize', '响木赌场', 'PrizeShop']
];

// Preserve the renderer’s instancing and give each rock an editable pivot.
// Raycaster and Box3 both traverse the invisible proxy, without a second draw.
function rockInstances(scene, add) {
  const sets = [];
  for (const [key, label] of [['HardFaces','峭壁'], ['SoftShoulders','砂岩'], ['Strata','岩台']]) {
    const batch = scene.getObjectByName('Canyon_' + key);
    if (!batch) continue;
    const entries = [];
    for (let i = 0; i < batch.count; i++) {
      const pivot = new T.Group(), proxy = new T.Mesh(batch.geometry, batch.material);
      proxy.visible = false;
      proxy.castShadow = batch.castShadow;
      proxy.receiveShadow = batch.receiveShadow;
      if (batch.instanceColor) batch.getColorAt(i, proxy.userData.rockTint = new T.Color());
      proxy.matrixAutoUpdate = false;
      batch.getMatrixAt(i, proxy.matrix);
      pivot.position.setFromMatrixPosition(proxy.matrix);
      // The pivot sits on the terrain, leaving the model's buried foot intact.
      const h = elevation(pivot.position.x + 96, pivot.position.z + 64);
      proxy.matrix.setPosition(0, pivot.position.y - h, 0);
      pivot.position.y = h;
      pivot.add(proxy);
      pivot.updateMatrix();
      add('rock-' + key + '-' + serial(i), label + ' ' + serial(i + 1), '岩石', pivot);
      entries.push({pivot, proxy, previous:pivot.matrix.clone(), visible:true});
    }
    sets.push({batch, entries});
  }
  const matrix = new T.Matrix4();
  return () => {
    for (const {batch, entries} of sets) {
      let dirty = false;
      for (let i = 0; i < entries.length; i++) {
        const record = entries[i], {pivot, proxy, previous} = record;
        pivot.updateMatrix();
        const instanced = pivot.visible && !proxy.visible;
        if (record.visible === instanced && previous.equals(pivot.matrix)) continue;
        previous.copy(pivot.matrix);
        record.visible = instanced;
        if (instanced) matrix.multiplyMatrices(pivot.matrix, proxy.matrix);
        else matrix.makeScale(0, 0, 0);
        batch.setMatrixAt(i, matrix);
        dirty = true;
      }
      if (dirty) {
        batch.instanceMatrix.needsUpdate = true;
        batch.computeBoundingSphere();
      }
    }
  };
}

// Large authored stones precede the gravel in the shared mesh. Retain the
// original per-vertex colour and normal data; only split those large stones.
function riverActors(scene, layout, group) {
  const bed = scene.getObjectByName('River_Cobbles');
  if (!bed || !layout.stones.length) return;
  const src = bed.geometry;
  let vertex = 0, index = 0, id = 0;
  riverRockFaces(layout, matchMedia('(pointer:coarse)').matches, (stone, positions, indices) => {
    const g = new T.BufferGeometry(), count = positions.length / 3;
    for (const [name, attr] of Object.entries(src.attributes)) {
      const size = attr.itemSize;
      const array = attr.array.subarray(vertex * size, (vertex + count) * size);
      g.setAttribute(name, new T.BufferAttribute(array, size, attr.normalized));
    }
    g.setIndex(indices);
    const mesh = new T.Mesh(g, bed.material);
    mesh.receiveShadow = mesh.castShadow = true;
    group('river-rock-' + serial(id), '河石 ' + serial(id + 1), '岩石', [mesh],
      [stone.x - 96, stone.top - stone.rx, stone.y - 64]);
    vertex += count;
    index += indices.length;
    id++;
  });
  src.setDrawRange(index, src.index.count - index);
}

export function buildWorld({scene, camera, renderer, assets}) {
  const {layout, model, vehicles, bear, doudou, pets, tools} = assets;
  const items = [], names = Object.create(null);
  const floor = (x, y) => surface(layout, x, y);
  const ground = (x, z) => floor(x + 96, z + 64);
  scene.add(model);
  model.traverse(node => {
    names[node.name] = node;
    if (/^(Cable_Plan|Vehicle_|Animal_|Bridge_)/.test(node.name)) node.visible = false;
  });
  layout.stones = riverStones(names.River_Water, layout);
  const light = sunlitValley(scene, layout, names, floor, renderer);
  const forest = plantForest(scene, layout, names, floor);
  const cabin = furnishCabin(scene, layout, floor);
  const cable = createCable(scene, layout, floor);
  const interiors = dressShops(scene, layout, floor, pets, tools, doudou.scene.getObjectByName('DoudouBody'));
  const fill = scene.children.find(o => o.isPointLight);
  // Gameplay shell/prop LOD is tied to authored positions. In the editor use
  // full shells with Three's normal frustum culling at their new transforms.
  dressBuildings(scene, layout, names);
  roadside(scene, layout, names, floor);
  firewood(scene, names.Home_Firewood, cutLog());
  const find = name => scene.getObjectByName(name);
  const all = name => scene.children.filter(o => o.name === name);
  const add = (id, name, category, object) => {
    if (object.parent !== scene) scene.add(object);
    object.userData.editorId = id;
    items.push({id, name, category, object});
    return object;
  };
  // The street and wall batches are authored in world coordinates. Shift
  // their coordinate frames, not their vertices or the shared GLB resources.
  const group = (id, name, category, parts, pivot) => {
    const root = new T.Group();
    root.name = id;
    if (pivot) root.position.fromArray(pivot);
    else {
      const box = new T.Box3();
      for (const part of parts) if (part) {
        part.updateWorldMatrix(true, true);
        box.expandByObject(part);
      }
      if (box.isEmpty()) return;
      box.getCenter(root.position);
      root.position.y = box.min.y;
    }
    add(id, name, category, root);
    for (const part of parts) if (part) root.attach(part);
    return root;
  };
  const roomParts = [];
  for (const [id, title, mesh] of buildings) {
    const [x1, z1, x2, z2] = layout.buildings_minxy_maxxy[id];
    const x = (x1 + x2) / 2, z = (z1 + z2) / 2;
    const room = id === 'cabin' ? cabin : find('Interior_' + id);
    const root = group(id, title, '建筑', [find('Carpentry_' + mesh), room],
      [x - 96, elevation(x, z), z - 64]);
    if (room.userData.anchor) roomParts.push({root, room});
  }
  const {T:mill} = layout.nodes;
  group('mill', '山腰收木场', '建筑', [names.Market_Scale, find('Carpentry_Scale'), weighStation(layout)],
    [mill.x - 96, elevation(mill.x, mill.y), mill.y - 64]);
  group('den', '双熊洞', '建筑', [find('Hollow_Den')]);
  for (const [id, node, key] of [['north','U','NorthStone']]) {
    const {name, x, y} = layout.nodes[node];
    group(id + '-bridge', name, '桥梁', [find('Carpentry_' + key)], [x - 96, 0, y - 64]);
  }
  for (const [id, title, key] of [['valley','木屋双缆站','Valley'], ['mountain','山顶双缆站','Mountain']]) {
    const terminal = cable.root.getObjectByName('Cable_' + key + '_Terminal');
    group('station-' + id, title, '建筑', [terminal], terminal.position.toArray());
  }
  group('cable-car', '观景缆车', '载具', [find('Cable_Idle_Cabin')]);
  group('cable-tray', '运输吊舱', '载具', [find('Cable_Idle_Carrier')]);
  for (const {id, x, y, base, yaw} of showroom(layout)) {
    const vehicle = vehicleModel(vehicles, id);
    vehicle.rotation.y = -yaw;
    vehicle.position.set(x - 96, base, y - 64);
    group('ride-' + id, rides[id].name, '载具', [vehicle], vehicle.position.toArray());
  }
  const skate = vehicleModel(vehicles, board.id);
  skate.scale.setScalar(board.scale);
  skate.rotation.y = .88;
  skate.position.set(35 - 96, floor(35, 96) - .055, 96 - 64);
  group('skate', '滑板', '载具', [skate], skate.position.toArray());
  group('firewood', '木屋柴堆', '道具', all('SplitFirewood'));
  group('laundry', '晾衣架与木桶', '道具', [names.Detail_HomeLife]);
  group('fences', '庭院围栏', '道具', [find('Roadside_Fences')]);
  group('stump', '爪痕桩', '道具', [find('Roadside_Claw')]);
  group('hay', '路边草垛', '道具', [find('Roadside_Bales'), find('Roadside_Straw')]);
  const rack = rackAnchor(layout);
  group('rack', '木料架', '道具', [find('Roadside_Yard'), ...all('Roadside_RackLogs')],
    [rack.x - 96, floor(rack.x, rack.y) - .055, rack.y - 64]);

  const body = doudou.scene.getObjectByName('DoudouBody');
  body.material.color.set(0xffde34);
  body.castShadow = body.receiveShadow = true;
  const idle = new T.AnimationMixer(doudou.scene);
  idle.clipAction(doudou.animations.find(clip => clip.name === 'Idle')).play();
  idle.update(0);
  const actor = new T.Group();
  actor.add(doudou.scene);
  actor.rotation.y = Math.PI / 2 - .56;
  actor.position.set(34.3 - 96, floor(34.3, 96) - .05, 96 - 64);
  add('doudou', '豆豆', '角色', actor);
  const bears = layout.bears.map(b => {
    const animal = guardian(b.kind, bear);
    // Animate in actor space. Editing the outer pivot must survive every tick.
    const root = new T.Group();
    root.position.set(b.x - 96, floor(b.x, b.y) - .005, b.y - 64);
    root.add(animal);
    add('bear-' + b.id, '护林熊 · ' + b.name, '角色', root);
    animal.userData.animate(0, b);
    return {object:animal, state:b};
  });
  // Forest batches consume the original group matrices. The latent close-up
  // meshes provide ray picking and can display individual paint overrides.
  forest.trees.forEach((tree, i) => {
    tree.userData.near.visible = false;
    add('tree-' + serial(i), treeNames[layout.trees[i].kind] + ' ' + serial(i + 1), '树木', tree);
  });
  riverActors(scene, layout, group);
  const refreshRocks = rockInstances(scene, add);
  const forward = new T.Vector3();
  let previousTime;
  function update(t = 0, afterLight) {
    const dt = T.MathUtils.clamp(t - (previousTime ?? t), 0, .1);
    previousTime = t;
    camera.getWorldDirection(forward);
    light(camera, {x:camera.position.x + 96, y:camera.position.z + 64,
      yaw:Math.atan2(forward.z, forward.x)}, t);
    afterLight?.();
    refreshRocks();
    forest.prepareForest(camera);
    // Re-anchor interior culling and the shared display light after a move.
    for (const {room} of roomParts) {
      room.updateWorldMatrix(true, false);
      room.userData.anchor.set(0, 1.4, 0).applyMatrix4(room.parent.matrixWorld);
    }
    interiors(camera, dt);
    if (fill?.intensity) {
      const room = roomParts.findLast(({room}) => room.userData.anchor.distanceToSquared(camera.position) < 18 ** 2);
      if (!room?.root.visible) fill.intensity = 0;
      else fill.position.applyMatrix4(room.room.matrixWorld);
    }
    idle.update(dt);
    for (const {object, state} of bears) object.userData.animate(dt, state);
  }
  scene.updateMatrixWorld(true);
  return {items, ground, update};
}

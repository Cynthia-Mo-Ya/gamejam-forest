// Adapted from the supplied 响木谷场景编辑器.html. Uses the game's shared Three.js runtime.
import {
  Group,
  Mesh,
  Color,
  Matrix4,
  BufferGeometry,
  BufferAttribute,
  Box3,
  AnimationMixer,
  Vector3,
  MathUtils,
} from '../vendor/three.module.min.js';

import { elevation } from '../../packages/gameplay/mountain.js';
import riverStones from '../../design/river-stones.json' with {type:'json'};
import { riverRockFaces } from '../../packages/world/river-geometry.js';
import { surface } from '../../packages/gameplay/travel.js';
import { sunlitValley } from '../render/landscape/valley.js';
import { plantForest } from '../render/forest/forest.js';
import { furnishCabin } from '../render/cabin/cabin.js';
import { createCable } from '../render/landscape/cable.js';
import { dressShops } from '../render/town/interiors.js';
import { dressBuildings } from '../render/town/carpentry.js';
import { roadside } from '../render/landscape/roadside.js';
import { firewood, cutLog } from '../render/forest/timber.js';
import { weighStation } from '../render/town/mill.js';
import { showroom, rides, board } from '../../packages/gameplay/fleet.ts';
import { vehicleModel } from '../render/vehicle-models.js';
import { propPivots } from '../../packages/world/props.js';
import { rackAnchor } from '../../packages/world/roadside-collision.js';
import { guardian } from '../render/actors/bears.js';
import { fallenTree } from '../render/forest/fallen-tree.js';
var numberKey = (o) => String(o).padStart(3, '0'),
  species = { birch: '白桦', maple: '红枫', oak: '橡树', pine: '云杉' },
  buildings = [
    ['cabin', '林间木屋', 'Cabin'],
    ['tools', '工具铺', 'ToolShop'],
    ['garage', '车行', 'Garage'],
    ['denim', '牛仔裤店', 'DenimShop'],
    ['pets', '宠物店', 'PetShop'],
    ['prize', '豆豆抽奖屋', 'PrizeShop'],
  ];
function cliffProxies(o, e) {
  let t = [];
  for (let [s, a] of [
    ['HardFaces', '峭壁'],
    ['SoftShoulders', '砂岩'],
    ['Strata', '岩台'],
  ]) {
    let i = o.getObjectByName('Canyon_' + s);
    if (!i) continue;
    let n = [];
    for (let p = 0; p < i.count; p++) {
      let l = new Group(),
        A = new Mesh(i.geometry, i.material);
      ((A.visible = false),
        (A.castShadow = i.castShadow),
        (A.receiveShadow = i.receiveShadow),
        i.instanceColor && i.getColorAt(p, (A.userData.rockTint = new Color())),
        (A.matrixAutoUpdate = false),
        i.getMatrixAt(p, A.matrix),
        l.position.setFromMatrixPosition(A.matrix));
      let c = elevation(l.position.x + 96, l.position.z + 64);
      (A.matrix.setPosition(0, l.position.y - c, 0),
        (l.position.y = c),
        l.add(A),
        l.updateMatrix(),
        e('rock-' + s + '-' + numberKey(p), a + ' ' + numberKey(p + 1), '岩石', l),
        n.push({ pivot: l, proxy: A, previous: l.matrix.clone(), visible: true }));
    }
    t.push({ batch: i, entries: n });
  }
  let r = new Matrix4();
  return () => {
    for (let { batch: s, entries: a } of t) {
      let i = false;
      for (let n = 0; n < a.length; n++) {
        let p = a[n],
          { pivot: l, proxy: A, previous: c } = p;
        l.updateMatrix();
        let h = l.visible && !A.visible;
        (p.visible === h && c.equals(l.matrix)) ||
          (c.copy(l.matrix),
          (p.visible = h),
          h ? r.multiplyMatrices(l.matrix, A.matrix) : r.makeScale(0, 0, 0),
          s.setMatrixAt(n, r),
          (i = true));
      }
      i && ((s.instanceMatrix.needsUpdate = true), s.computeBoundingSphere());
    }
  };
}
function riverProxies(o, e, t) {
  let r = o.getObjectByName('River_Cobbles');
  if (!r || !e.stones.length) return;
  let s = r.geometry,
    a = 0,
    i = 0,
    n = 0;
  (riverRockFaces(e, (p, l, A) => {
    let c = new BufferGeometry(),
      h = l.length / 3;
    for (let [B, z] of Object.entries(s.attributes)) {
      let f = z.itemSize,
        u = z.array.subarray(a * f, (a + h) * f);
      c.setAttribute(B, new BufferAttribute(u, f, z.normalized));
    }
    c.setIndex(A);
    let d = new Mesh(c, r.material);
    ((d.receiveShadow = d.castShadow = true),
      t(
        'river-rock-' + numberKey(n),
        '河石 ' + numberKey(n + 1),
        '岩石',
        [d],
        [p.x - 96, p.top - p.rx, p.y - 64],
      ),
      (a += h),
      (i += A.length),
      n++);
  }),
    s.setDrawRange(i, s.index.count - i));
}
function editorWorld({ scene: scene, camera: camera, renderer: renderer, assets: assets }) {
  let {
      layout: layout,
      model: model,
      vehicles: vehicles,
      bear: bear,
      doudou: doudou,
      pets: pets,
      tools: tools,
    } = assets,
    items = [],
    objects = Object.create(null),
    ground = (D, Z) => surface(layout, D, Z),
    worldGround = (D, Z) => ground(D + 96, Z + 64);
  (scene.add(model),
    model.traverse((D) => {
      ((objects[D.name] = D), /^(Cable_Plan|Vehicle_|Animal_|Bridge_)/.test(D.name) && (D.visible = false));
    }),
    (layout.stones = riverStones));
  layout.treeBridge = { phase: 'standing', progress: 0, age: 0 };
  let updateLight = sunlitValley(scene, layout, objects, ground, renderer),
    forest = plantForest(scene, layout, objects, ground),
    furnishings = furnishCabin(scene, layout, ground),
    cable = createCable(scene, layout, ground),
    updateShops = dressShops(scene, layout, ground, pets, tools, doudou.scene.getObjectByName('DoudouBody')),
    fillLight = scene.children.find((D) => D.isPointLight);
  (fallenTree(scene, layout),
    dressBuildings(scene, layout, objects),
    roadside(scene, layout, objects, ground),
    firewood(scene, objects.Home_Firewood, cutLog()));
  let find = (D) => scene.getObjectByName(D),
    findAll = (D) => scene.children.filter((Z) => Z.name === D),
    register = (D, Z, O, Q) => (
      Q.parent !== scene && scene.add(Q),
      (Q.userData.editorId = D),
      items.push({ id: D, name: Z, category: O, object: Q }),
      Q
    ),
    group = (D, Z, O, Q, j) => {
      let re = new Group();
      if (((re.name = D), j ??= propPivots[D])) re.position.fromArray(j);
      else {
        let se = new Box3();
        for (let V of Q) V && (V.updateWorldMatrix(true, true), se.expandByObject(V));
        if (se.isEmpty()) return;
        (se.getCenter(re.position), (re.position.y = se.min.y));
      }
      register(D, Z, O, re);
      for (let se of Q) se && re.attach(se);
      return re;
    },
    rooms = [];
  for (let [D, Z, O] of buildings) {
    let [Q, j, re, se] = layout.buildings_minxy_maxxy[D],
      V = (Q + re) / 2,
      K = (j + se) / 2,
      Y = D === 'cabin' ? furnishings : find('Interior_' + D),
      N = group(D, Z, '建筑', [find('Carpentry_' + O), Y], [V - 96, elevation(V, K), K - 64]);
    Y.userData.anchor && rooms.push({ root: N, room: Y });
  }
  let { T: y } = layout.nodes;
  (group(
    'mill',
    '山腰收木场',
    '建筑',
    [objects.Market_Scale, find('Carpentry_Scale'), weighStation(layout)],
    [y.x - 96, elevation(y.x, y.y), y.y - 64],
  ),
    group('den', '双熊洞', '建筑', [find('Hollow_Den')]));
  for (let [D, Z, O] of [['north', 'U', 'NorthStone']]) {
    let { name: Q, x: j, y: re } = layout.nodes[Z];
    group(D + '-bridge', Q, '桥梁', [find('Carpentry_' + O)], [j - 96, 0, re - 64]);
  }
  for (let [D, Z, O] of [
    ['valley', '木屋双缆站', 'Valley'],
    ['mountain', '山顶双缆站', 'Mountain'],
  ]) {
    let Q = cable.root.getObjectByName('Cable_' + O + '_Terminal');
    group('station-' + D, Z, '建筑', [Q], Q.position.toArray());
  }
  (group('cable-car', '观景缆车', '载具', [find('Cable_Idle_Cabin')]),
    group('cable-tray', '运输吊舱', '载具', [find('Cable_Idle_Carrier')]));
  for (let { id: D, x: Z, y: O, base: Q, yaw: j } of showroom(layout)) {
    let re = vehicleModel(vehicles, D);
    ((re.rotation.y = -j),
      re.position.set(Z - 96, Q, O - 64),
      group('ride-' + D, rides[D].name, '载具', [re], re.position.toArray()));
  }
  let X = vehicleModel(vehicles, board.id);
  (X.scale.setScalar(board.scale),
    (X.rotation.y = 0.88),
    X.position.set(-61, ground(35, 96) - 0.055, 32),
    group('skate', '滑板', '载具', [X], X.position.toArray()),
    group('firewood', '木屋柴堆', '道具', findAll('SplitFirewood')),
    group('laundry', '晾衣架与木桶', '道具', [objects.Detail_HomeLife]),
    group('fences', '庭院围栏', '道具', [find('Roadside_Fences')]),
    group('stump', '爪痕桩', '道具', [find('Roadside_Claw')]),
    group('hay', '路边草垛', '道具', [find('Roadside_Bales'), find('Roadside_Straw')]));
  let T = rackAnchor(layout);
  group(
    'rack',
    '木料架',
    '道具',
    [find('Roadside_Yard'), ...findAll('Roadside_RackLogs')],
    [T.x - 96, ground(T.x, T.y) - 0.055, T.y - 64],
  );
  let I = doudou.scene.getObjectByName('DoudouBody');
  (I.material.color.set(16768564), (I.castShadow = I.receiveShadow = true));
  let mixer = new AnimationMixer(doudou.scene);
  (mixer.clipAction(doudou.animations.find((D) => D.name === 'Idle')).play(), mixer.update(0));
  let E = new Group();
  (E.add(doudou.scene),
    (E.rotation.y = Math.PI / 2 - 0.56),
    E.position.set(34.3 - 96, ground(34.3, 96) - 0.05, 32),
    register('doudou', '豆豆', '角色', E));
  let bears = layout.bears.map((D) => {
    let Z = guardian(D.kind, bear),
      O = new Group();
    return (
      O.position.set(D.x - 96, ground(D.x, D.y) - 0.005, D.y - 64),
      O.add(Z),
      register('bear-' + D.id, '护林熊 · ' + D.name, '角色', O),
      Z.userData.animate(0, D),
      { object: Z, state: D }
    );
  });
  (forest.trees.forEach((D, Z) => {
    ((D.userData.near.visible = false),
      register('tree-' + numberKey(Z), species[layout.trees[Z].kind] + ' ' + numberKey(Z + 1), '树木', D));
  }),
    riverProxies(scene, layout, group));
  let syncCliffs = cliffProxies(scene, register),
    direction = new Vector3(),
    previousTime;
  function update(D = 0, Z) {
    let O = MathUtils.clamp(D - (previousTime ?? D), 0, 0.1);
    ((previousTime = D),
      camera.getWorldDirection(direction),
      updateLight(
        camera,
        { x: camera.position.x + 96, y: camera.position.z + 64, yaw: Math.atan2(direction.z, direction.x) },
        D,
      ),
      Z?.(),
      syncCliffs(),
      forest.prepareForest(camera));
    for (let { room: Q } of rooms)
      (Q.updateWorldMatrix(true, false), Q.userData.anchor.set(0, 1.4, 0).applyMatrix4(Q.parent.matrixWorld));
    if ((updateShops(camera, O), fillLight?.intensity)) {
      let Q = rooms.findLast(({ room: j }) => j.userData.anchor.distanceToSquared(camera.position) < 324);
      if (Q) Q.root.visible ? fillLight.position.applyMatrix4(Q.room.matrixWorld) : (fillLight.intensity = 0);
    }
    mixer.update(O);
    for (let { object: Q, state: j } of bears) Q.userData.animate(O, j);
  }
  return (scene.updateMatrixWorld(true), { items: items, ground: worldGround, update: update });
}
export { editorWorld };

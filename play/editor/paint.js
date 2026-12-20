// Adapted from the supplied 响木谷场景编辑器.html. Uses the game's shared Three.js runtime.
import { Color, Vector4, Float32BufferAttribute, MathUtils } from '../vendor/three.module.min.js';
var buildingLabels = {
  roof: '屋顶',
  walls: '外墙',
  trim: '梁柱',
  windows: '窗框',
  shutters: '窗板',
  door: '门与门框',
  eaves: '檐边',
  porch: '雨棚',
  chimney: '烟囱',
  sign: '招牌',
  lights: '灯罩',
  floor: '地板',
  curtains: '窗帘',
  lining: '内墙与吊顶',
  inside: '室内陈设',
  metal: '金属件',
  plants: '花草',
  machinery: '缆机',
  scale: '地磅',
};
function colorKey({ r: o, g: e, b: t }) {
  let r = 4095 / (Math.max(o, e, t) || 1);
  return (Math.round(o * r) * 4096 + Math.round(e * r)) * 4096 + Math.round(t * r);
}
var sourceColors = new Map();
function indexColors(...o) {
  for (let e of o) sourceColors.set(colorKey(new Color(e)), e);
}
var si = 16770477,
  a4 = 8802350,
  x1 = 6436900,
  g1 = 4405297,
  P1 = 15641940;
indexColors(
  si,
  a4,
  x1,
  g1,
  P1,
  16777215,
  16760897,
  16760133,
  6962730,
  14244157,
  11029820,
  14259794,
  11747883,
  13994315,
  16758892,
  14391645,
  11693882,
  11090978,
  11157547,
  10369057,
  14248512,
  2377271,
  5014625,
  2443063,
  12016438,
  10636334,
  9716262,
  6175538,
  14857340,
  5320484,
  14997180,
  13478273,
  12360054,
  15183465,
  9785140,
  10441010,
  15046243,
  8873295,
  10125407,
  4678971,
  7440705,
  2384696,
  14009246,
  6189674,
  4149325,
  4344135,
  7367777,
  12435385,
);
var i4 = {
  tools: [11701348, 7161654, 6507329],
  pets: [11901563, 5267798, 6312521],
  denim: [9017237, 3491666, 4936792],
  prize: [11573116, 5324855, 4869704],
};
for (let o of Object.values(i4)) indexColors(...o);
var vertexCache = new WeakMap();
function localVertices(o) {
  let { position: e, uv: t } = o.geometry.attributes,
    r = new Array(e.count),
    s = 0;
  for (; s < e.count && t.getX(s) === 956 / 1024 && t.getY(s) === 1 - 980 / 1024;) s++;
  let a = (i, n) => e.getX(i) === e.getX(n) && e.getY(i) === e.getY(n) && e.getZ(i) === e.getZ(n);
  for (; s < e.count;) {
    let i = s + 24 <= e.count && a(s, s + 11) && a(s + 1, s + 10) && a(s + 4, s + 9) && a(s + 5, s + 8),
      n = s + (i ? 7 : 2),
      p = s + (i ? 24 : 4);
    (r.fill(
      {
        x: (e.getX(s) + e.getX(n)) / 2 + o.position.x,
        y: (e.getY(s) + e.getY(n)) / 2,
        z: (e.getZ(s) + e.getZ(n)) / 2 + o.position.z,
      },
      s,
      p,
    ),
      (s = p));
  }
  return (vertexCache.set(o, r), r);
}
function cabinRegion(o, e, t, r) {
  if (!r) {
    if (t === 14244157) return 'door';
    if (t === 11029820) return 'walls';
    if (t === 14259794) return 'roof';
    if (t !== 6962730) return '';
    let p = o.geometry.attributes.position,
      l = p.getX(e) + o.position.x,
      A = p.getZ(e) + o.position.z;
    return Math.abs(l - 5.1) < 0.55 && Math.abs(A - 2.8) < 0.6
      ? 'chimney'
      : Math.abs(A) < 0.15 && p.getY(e) > 5.5
        ? 'roof'
        : 'trim';
  }
  let { x: s, y: a, z: i } = r,
    n = Math.abs(i);
  switch (t) {
    case 11747883:
      return 'roof';
    case 13994315:
      return 'walls';
    case 2377271:
    case 5014625:
    case 2443063:
      return 'shutters';
    case 11090978:
    case 11157547:
      return 'door';
    case 16758892:
    case 11693882:
      return 'lining';
    case 14391645:
      return 'floor';
    case 10369057:
    case 14248512:
      return 'porch';
    case 12016438:
    case 10636334:
    case 9716262:
    case 6175538:
    case 14857340:
    case 5320484:
      return 'chimney';
    case 16760897:
      return 'lights';
    case 16777215:
      return 'curtains';
    case g1:
    case P1:
      return a > 7 ? 'chimney' : 'metal';
  }
  return s > 8.8 && a > 3
    ? 'eaves'
    : s > 6.2 && n < 1.4 && a < 3.2
      ? 'door'
      : t === si
        ? s > 7.6 && n < 1 && a > 3.8
          ? 'sign'
          : a < 3
            ? 'windows'
            : 'eaves'
        : t === x1 && a > 4
          ? n < 0.1
            ? 'roof'
            : 'eaves'
          : t === a4 && Math.abs(n - 3.25) < 0.01 && a < 1.1
            ? 'windows'
            : 'trim';
}
function shopRegion(o, e, { x: t, y: r, z: s }) {
  let [a, i, n] = i4[o],
    p = o === 'pets' ? -s - 6 : -t - 7,
    l = Math.abs(o === 'pets' ? t : s),
    A = o === 'pets' ? 6 : 5;
  return e === n
    ? Math.abs(r - 3.587) < 0.001
      ? 'porch'
      : 'roof'
    : e === a && Math.abs(Math.max(Math.abs(t) - 7, Math.abs(s) - A) + 0.162) < 0.003
      ? 'lining'
      : e === a || e === 9785140 || e === 8873295 || e === 10125407
        ? 'walls'
        : e === 14997180 || e === 12360054
          ? 'lining'
          : e === 13478273 || e === 15183465 || r < 0.2
            ? 'floor'
            : e === 16760133
              ? 'lights'
              : [4678971, 7440705, 2384696, 14009246].includes(e)
                ? 'plants'
                : e === 10441010 || e === 15046243 || (r > 7.8 && (e === x1 || e === g1))
                  ? 'chimney'
                  : (o === 'pets' && p > 0.8 && p < 0.9 && l < 1.4 && r > 3.65) ||
                      (o !== 'pets' && p > (o === 'denim' ? 0.76 : 0.33) && p < 1.41 && r > 3.65 && l < 2.8)
                    ? 'sign'
                    : p > 1.4 && r > 3.2
                      ? 'porch'
                      : p < 0 && r > 4 && Math.abs(s) < 0.01 && Math.abs(t) > 7.38
                        ? e === si
                          ? 'windows'
                          : 'shutters'
                        : e === i && r > 1.7 && r < 2.2
                          ? 'shutters'
                          : p > -0.2 && p < 0.3 && l < 1.4 && r > 1.4 && r < 3.23 && e !== x1
                            ? 'door'
                            : e === si && Math.abs(t) > 6.9 && Math.abs(s) > A - 0.1
                              ? 'trim'
                              : e === si
                                ? r < 3
                                  ? 'windows'
                                  : 'eaves'
                                : e === a4 && r > 1 && r < 1.3 && Math.abs(r - 1.166) > 0.01
                                  ? 'windows'
                                  : e === g1 || e === P1
                                    ? 'metal'
                                    : 'trim';
}
function buildingRegion(o, e, t, r) {
  let { id: s } = o;
  if (s === 'station-valley' || s === 'station-mountain') {
    let n = e.parent.name;
    return n === 'Cable_Deck'
      ? 'floor'
      : n === 'Cable_Canopy'
        ? 'roof'
        : n.endsWith('_Sign')
          ? 'sign'
          : n.endsWith('_Drive') || n === 'Cable_Sheave'
            ? 'machinery'
            : n === 'Cable_Entrance' || n === 'Cable_Rear'
              ? 'walls'
              : 'trim';
  }
  if (s === 'mill') {
    if (e.parent.name !== 'WeighStation') return 'scale';
    if (!e.geometry.attributes.color) return 'sign';
    let n = r.getHex(),
      p = e.geometry.attributes.position,
      l = p.getX(t),
      A = p.getY(t),
      c = p.getZ(t);
    return A > 4.5 && Math.abs(l + 3.47) < 0.56 && Math.abs(c + 0.86) < 0.56
      ? 'chimney'
      : Math.abs(l) < 2.6 &&
          c > 2.45 &&
          A > 3.7 &&
          A < 5.2 &&
          [7947564, 16769707, 2184010, 15903559].includes(n)
        ? 'sign'
        : n === 11944236 && A < 3.6
          ? 'metal'
          : n === 11944236 || n === 14375219 || n === 9842204
            ? 'roof'
            : n === 5540740
              ? 'windows'
              : n === 16765300
                ? 'lights'
                : n === 3556681 || n === 15903559
                  ? 'metal'
                  : [11230516, 9523255, 10048823, 10575413].includes(n)
                    ? 'walls'
                    : 'trim';
  }
  if (s !== 'cabin' && s !== 'garage' && !Object.hasOwn(i4, s)) return '';
  if (!e.name.startsWith('Carpentry_')) return 'inside';
  let a = sourceColors.get(colorKey(r));
  if (s === 'garage')
    return a === 6189674
      ? 'roof'
      : a === 7367777 || a === 12435385
        ? 'floor'
        : a === si || a === 4149325
          ? 'eaves'
          : a === P1 || a === 4344135
            ? 'metal'
            : 'trim';
  let i = (vertexCache.get(e) || localVertices(e))[t];
  return s === 'cabin' ? cabinRegion(e, t, a, i) : shopRegion(s, a, i);
}
var vehicleLabels = {
    rideBody: '车身',
    rideGlass: '车窗与后视镜',
    rideSeat: '坐垫',
    rideBed: '货箱与护栏',
    rideFrame: '车架与五金',
    rideLamp: '车灯与饰件',
    rideRear: '尾灯',
    rideTire: '轮胎',
    rideHub: '轮毂',
    deckGrip: '板面',
    deckStripe: '板面条纹',
    deckWood: '夹层木板',
    deckBack: '板底',
    deckWheel: '滑轮',
    liftBody: '舱体',
    liftTrim: '装饰条',
    liftRig: '吊架',
    liftBase: '底座与立柱',
  },
  O9 = new Map();
function ws(o, ...e) {
  for (let t of e) O9.set(t, o);
}
ws('rideBody', 5739689, 5271643, 5536356, 14641728, 15232836, 8861727, 13589814, 12074803, 13258817, 8859687);
ws('rideGlass', 10006983, 5865626, 7377830, 3493736, 6587553, 5402507, 5862799);
ws('rideSeat', 10441004, 10901810);
ws(
  'rideLamp',
  16774876,
  16419350,
  16770487,
  15502627,
  16773078,
  16160023,
  16771262,
  16770751,
  13153172,
  16757570,
);
ws('rideRear', 13579059, 14104362, 13381671, 11873826);
ws('rideBed', 12219969, 6586731, 5728894);
ws(
  'rideFrame',
  3495777,
  3555410,
  2633015,
  13088939,
  14601663,
  3494720,
  3160631,
  3158331,
  5592667,
  4671826,
  3619136,
  3421498,
  4804956,
  7568265,
  3028805,
  4544106,
  1647148,
  3359314,
  11513782,
  2305595,
  9150649,
);
var Iz = new Map([
    [2566454, 'deckGrip'],
    [14841397, 'deckStripe'],
    [14983784, 'deckWood'],
    [16766368, 'deckWood'],
    [3891303, 'deckBack'],
    [15560996, 'deckWheel'],
  ]),
  Gz = new Map([
    [12995377, 'liftBody'],
    [16179636, 'liftTrim'],
    [5727850, 'liftRig'],
    [15905100, 'liftRig'],
    [2309692, 'liftBase'],
  ]),
  Dz = new Set([2829622, 2633015, 2894896, 3158330]);
function vehicleRegion(o, e, t, r) {
  if (o.category !== '载具') return '';
  let s = r.getHex();
  return o.id === 'skate'
    ? Iz.get(s) || 'rideFrame'
    : o.id === 'cable-car' || o.id === 'cable-tray'
      ? Gz.get(s) || ''
      : o.id.startsWith('ride-')
        ? e.name.startsWith('Wheel_')
          ? Dz.has(s)
            ? 'rideTire'
            : 'rideHub'
          : o.id === 'ride-6' &&
              (e.name === 'Trailer' || e.name === 'Tailgate') &&
              (s === 4544106 || s === 3359314)
            ? 'rideBed'
            : O9.get(s) || ''
        : '';
}
var regionLabels = { all: '整体', leaves: '树冠', bark: '树干', ...buildingLabels, ...vehicleLabels },
  paintCache = new WeakMap(),
  Y9 = (o) => o.r * 0.2126 + o.g * 0.7152 + o.b * 0.0722,
  N9 = () => ({ sum: new Color(0), count: 0 });
function k9(o, e) {
  (o.sum.add(e), o.count++);
}
function paintParts(o) {
  if (paintCache.has(o)) return paintCache.get(o);
  let e = o.object.userData.near,
    t = o.sourceId ? { ...o, id: o.sourceId } : o,
    r = o.sourceId ? null : o.id.startsWith('rock-') ? o.object.children[0] : e,
    s = { all: N9() },
    a = [],
    i = new Color();
  o.object.traverse((l) => {
    if (!l.isMesh) return;
    let { geometry: A, material: c } = l;
    if (!c?.color || (c.transparent && !c.depthWrite && c.opacity < 0.8)) return;
    let h = c.vertexColors ? A.getAttribute('color') : null,
      d = c.color.clone(),
      B = !o.sourceId && !!l.userData.rockTint;
    B && d.multiply(l.userData.rockTint);
    let z = !!o.originalKeys && !!h,
      f = h?.count || 1,
      u = new Array(z ? 1 : f);
    for (let m = 0; m < f; m++) {
      h ? i.fromBufferAttribute(h, m) : i.copy(d);
      let x = '';
      (e
        ? (x = l === e.children[0] ? 'bark' : 'leaves')
        : o.category === '建筑'
          ? (x = buildingRegion(t, l, m, i))
          : (o.category === '载具' || o.category === '角色') && (x = vehicleRegion(t, l, m, i)),
        h && i.multiply(d),
        x && Object.hasOwn(regionLabels, x) ? k9((s[x] ??= N9()), i) : (x = 'all'),
        k9(s.all, i),
        (u[z ? 0 : m] = x));
    }
    a.push({ mesh: l, geometry: A, material: c, source: h, tint: d, regions: u, cliff: B, batch: z });
  });
  let n = {};
  for (let [l, A] of Object.entries(regionLabels)) {
    let c = s[l];
    if (!c?.count) continue;
    let h = c.sum.multiplyScalar(1 / c.count);
    n[l] = { label: A, tint: '#' + h.getHexString(), mean: Math.max(0.001, Y9(h)) };
  }
  let p = { options: n, parts: a, proxy: r };
  return (paintCache.set(o, p), p);
}
var palette = (o) => paintParts(o).options;
function restoreMaterial(o) {
  o.copy &&
    ((o.mesh.material = o.material),
    o.copy.dispose(),
    (o.copy = null),
    (o.coat = null),
    (o.dye = null),
    o.local && ((o.mesh.geometry = o.geometry), o.local.dispose(), (o.local = null)));
}
function cloneMaterial(o) {
  if (o.copy) return;
  let { mesh: e, geometry: t, material: r, source: s } = o,
    a = r.clone();
  if (
    ((a.onBeforeCompile = r.onBeforeCompile),
    (a.customProgramCacheKey = r.customProgramCacheKey),
    o.cliff &&
      ((a.customProgramCacheKey = () => r.customProgramCacheKey() + '|individual-cliff'),
      (a.onBeforeCompile = function (i, n) {
        (r.onBeforeCompile.call(this, i, n),
          (i.vertexShader = i.vertexShader.replace(
            'instanceMatrix*vec4(position',
            'modelMatrix*vec4(position',
          )));
      })),
    e.isSkinnedMesh &&
      r.map &&
      !s &&
      ((o.coat = { value: new Vector4() }),
      (a.customProgramCacheKey = () => r.customProgramCacheKey() + '|coat-tint'),
      (a.onBeforeCompile = function (i, n) {
        (r.onBeforeCompile.call(this, i, n),
          (i.uniforms.coatTint = o.coat),
          (i.fragmentShader =
            `uniform vec4 coatTint;
` +
            i.fragmentShader.replace(
              '#include <color_fragment>',
              `
        #include <color_fragment>
        float valueY = dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        vec3 tinted = coatTint.rgb * min(1.35, 2.1 * sqrt(max(0., valueY)));
        diffuseColor.rgb = mix(diffuseColor.rgb,tinted,coatTint.a);
        `,
            )));
      })),
    (o.copy = e.material = a),
    o.batch)
  ) {
    let i = a.onBeforeCompile,
      n = a.customProgramCacheKey(),
      p = (o.dye = { pigment: { value: new Vector4() }, original: { value: o.tint }, mean: { value: 1 } });
    (a.color.set(16777215),
      (a.customProgramCacheKey = () => n + '|part-dye'),
      (a.onBeforeCompile = function (l, A) {
        (i.call(this, l, A),
          Object.assign(l.uniforms, { partDye: p.pigment, partOriginal: p.original, partMean: p.mean }),
          (l.vertexShader =
            `uniform vec4 partDye; uniform vec3 partOriginal; uniform float partMean;
` +
            l.vertexShader.replace(
              '#include <color_vertex>',
              `
          #include <color_vertex>
          vec3 basePaint=vColor.rgb*partOriginal;
          float tone=dot(basePaint,vec3(.2126,.7152,.0722))/partMean;
          vColor.rgb=mix(basePaint,partDye.rgb*clamp(.14+.86*tone,.08,1.75),partDye.a);
        `,
            )));
      }));
  } else
    s &&
      (a.color.set(16777215),
      (o.local = e.geometry = t.clone()),
      s.itemSize === 3 &&
        !(s.array instanceof Float32Array) &&
        o.local.setAttribute('color', new Float32BufferAttribute(new Float32Array(s.count * 3), 3)));
}
function paint(o, e) {
  if (!e && !paintCache.has(o)) return;
  let { options: t, parts: r, proxy: s } = paintParts(o),
    a = new Map();
  for (let [p, l] of Object.entries(e || {}))
    t[p] && l.mix > 0 && a.set(p, { rgb: new Color(l.tint), mix: l.mix / 100, mean: t[p].mean });
  s && (s.visible = a.size > 0);
  let i = new Color(),
    n = new Color();
  for (let p of r) {
    let { source: l, regions: A, tint: c } = p;
    if (!a.has('all') && !A.some((d) => a.has(d))) {
      restoreMaterial(p);
      continue;
    }
    if ((cloneMaterial(p), p.dye)) {
      let { rgb: d, mix: B, mean: z } = a.get(A[0]) || a.get('all');
      (p.dye.pigment.value.set(d.r, d.g, d.b, B), (p.dye.mean.value = z));
      continue;
    }
    if (p.coat) {
      let { rgb: d, mix: B } = a.get(A[0]) || a.get('all');
      p.coat.value.set(d.r, d.g, d.b, B);
      continue;
    }
    let h = p.local?.getAttribute('color');
    for (let d = 0; d < A.length; d++) {
      l ? i.fromBufferAttribute(l, d).multiply(c) : i.copy(c);
      let B = a.get(A[d]) || a.get('all');
      if (B) {
        let z = MathUtils.clamp(0.14 + (0.86 * Y9(i)) / B.mean, 0.08, 1.75);
        (n.copy(B.rgb).multiplyScalar(z), i.lerp(n, B.mix));
      }
      h ? h.setXYZ(d, i.r, i.g, i.b) : p.copy.color.copy(i);
    }
    h && (h.needsUpdate = true);
  }
}
export { palette, paint };

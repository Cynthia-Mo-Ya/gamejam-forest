import {Color} from '../play/vendor/three.module.min.js';

export const buildingLabels = {
  roof:'屋顶', walls:'外墙', trim:'梁柱', windows:'窗框', shutters:'窗板',
  door:'门与门框', eaves:'檐边', porch:'雨棚', chimney:'烟囱', sign:'招牌',
  lights:'灯罩', floor:'地板', curtains:'窗帘', lining:'内墙与吊顶',
  inside:'室内陈设', metal:'金属件', plants:'花草', machinery:'缆机', scale:'地磅'
};

// Carpentry multiplies the linear paint by a different brightness on every
// plank and side face. Identify the source paint by chromaticity alone.
function signature({r,g,b}) {
  const k = 4095 / (Math.max(r,g,b) || 1);
  return (Math.round(r*k)*4096 + Math.round(g*k))*4096 + Math.round(b*k);
}
const paints = new Map();
function palette(...hexes) {
  for (const hex of hexes) paints.set(signature(new Color(hex)), hex);
}
const cream = 0xffe5ad, oak = 0x86502e, edge = 0x623824, iron = 0x433831, brass = 0xeead54;
palette(cream, oak, edge, iron, brass, 0xffffff, 0xffc041, 0xffbd45,
  0x6a3e2a, 0xd9593d, 0xa84d3c, 0xd99652, 0xb3422b, 0xd5894b, 0xffb86c,
  0xdb995d, 0xb26f3a, 0xa93c22, 0xaa402b, 0x9e3821, 0xd96a40,
  0x244637, 0x4c8461, 0x254737, 0xb75b36, 0xa24c2e, 0x944226, 0x5e3b32,
  0xe2b47c, 0x512f24, 0xe4d6bc, 0xcda981, 0xbc9976, 0xe7ae69, 0x954f34,
  0x9f5132, 0xe59663, 0x87654f, 0x9a805f, 0x47653b, 0x718941, 0x246338, 0xd5c39e,
  0x5e726a, 0x3f504d, 0x424947, 0x706c61, 0xbdbfb9);
// Siding, trim, roofing from play/carpentry.js.
const shops = {
  tools:[0xb28c64,0x6d4736,0x634b41], pets:[0xb59a7b,0x506156,0x605249],
  denim:[0x899795,0x354752,0x4b5458], prize:[0xb0977c,0x514037,0x4a4e48]
};
for (const row of Object.values(shops)) palette(...row);

// A batch is a sequence of independent panels (4 vertices) and solid timbers
// (6 quads). Use the centre of each complete part, never cut a face in half.
// The cabin starts with an imported GLB shell using a constant atlas sample.
const centers = new WeakMap();
function parts(mesh) {
  const {position:p, uv} = mesh.geometry.attributes;
  const result = new Array(p.count);
  let i = 0;
  while (i < p.count && uv.getX(i) === 956/1024 && uv.getY(i) === 1-980/1024) i++;
  const same = (a,b) => p.getX(a) === p.getX(b) && p.getY(a) === p.getY(b) && p.getZ(a) === p.getZ(b);
  while (i < p.count) {
    // The first side face joins the corresponding front and back edges.
    const box = i+24 <= p.count && same(i,i+11) && same(i+1,i+10) && same(i+4,i+9) && same(i+5,i+8);
    const j = i + (box ? 7 : 2), end = i + (box ? 24 : 4);
    // world.js attaches the baked shell to its own building pivot. Its local
    // offset is independent of the edited actor's translation/scale/rotation.
    result.fill({
      x:(p.getX(i)+p.getX(j))/2 + mesh.position.x,
      y:(p.getY(i)+p.getY(j))/2,
      z:(p.getZ(i)+p.getZ(j))/2 + mesh.position.z
    }, i, end);
    i = end;
  }
  centers.set(mesh, result);
  return result;
}

function cabin(mesh, i, paint, center) {
  if (!center) {
    // Only these four pigments from Building_Cabin survive the index filter.
    if (paint === 0xd9593d) return 'door';
    if (paint === 0xa84d3c) return 'walls';
    if (paint === 0xd99652) return 'roof';
    if (paint !== 0x6a3e2a) return '';
    const p = mesh.geometry.attributes.position;
    const x = p.getX(i)+mesh.position.x, z = p.getZ(i)+mesh.position.z;
    if (Math.abs(x-5.1)<.55 && Math.abs(z-2.8)<.6) return 'chimney';
    if (Math.abs(z)<.15 && p.getY(i)>5.5) return 'roof';
    return 'trim';
  }
  const {x,y,z} = center, u = Math.abs(z);
  switch (paint) {
    case 0xb3422b: return 'roof';
    case 0xd5894b: return 'walls';
    case 0x244637: case 0x4c8461: case 0x254737: return 'shutters';
    case 0xa93c22: case 0xaa402b: return 'door';
    case 0xffb86c: case 0xb26f3a: return 'lining';
    case 0xdb995d: return 'floor';
    case 0x9e3821: case 0xd96a40: return 'porch';
    case 0xb75b36: case 0xa24c2e: case 0x944226: case 0x5e3b32:
    case 0xe2b47c: case 0x512f24: return 'chimney';
    case 0xffc041: return 'lights';
    case 0xffffff: return 'curtains';
    case iron: case brass: return y>7 ? 'chimney' : 'metal';
  }
  if (x>8.8 && y>3) return 'eaves';
  if (x>6.2 && u<1.4 && y<3.2) return 'door';
  if (paint === cream) {
    if (x>7.6 && u<1 && y>3.8) return 'sign';
    return y<3 ? 'windows' : 'eaves';
  }
  if (paint === edge && y>4) return u<.1 ? 'roof' : 'eaves';
  if (paint === oak && Math.abs(u-3.25)<.01 && y<1.1) return 'windows';
  return 'trim';
}

function shop(id, paint, {x,y,z}) {
  const [siding,trim,roof] = shops[id];
  // The pet lodge faces north. The other three entrances face west.
  const d = id === 'pets' ? -z-6 : -x-7, u = Math.abs(id === 'pets' ? x : z);
  const depth = id === 'pets' ? 6 : 5;
  if (paint === roof) return Math.abs(y-3.587)<.001 ? 'porch' : 'roof';
  if (paint === siding && Math.abs(Math.max(Math.abs(x)-7,Math.abs(z)-depth)+.162)<.003) return 'lining';
  if (paint === siding || paint === 0x954f34 || paint === 0x87654f || paint === 0x9a805f) return 'walls';
  if (paint === 0xe4d6bc || paint === 0xbc9976) return 'lining';
  if (paint === 0xcda981 || paint === 0xe7ae69 || y<.2) return 'floor';
  if (paint === 0xffbd45) return 'lights';
  if ([0x47653b,0x718941,0x246338,0xd5c39e].includes(paint)) return 'plants';
  if (paint === 0x9f5132 || paint === 0xe59663 || (y>7.8 && (paint === edge || paint === iron))) return 'chimney';
  // Keep the raised shop crests separate from the gable braces behind them.
  if (id === 'pets' && d>.8 && d<.9 && u<1.4 && y>3.65) return 'sign';
  if (id !== 'pets' && d>(id === 'denim' ? .76 : .33) && d<1.41 && y>3.65 && u<2.8) return 'sign';
  if (d>1.4 && y>3.2) return 'porch';
  if (d<0 && y>4 && Math.abs(z)<.01 && Math.abs(x)>7.38) return paint === cream ? 'windows' : 'shutters';
  if (paint === trim && y>1.7 && y<2.2) return 'shutters';
  if (d>-.2 && d<.3 && u<1.4 && y>1.4 && y<3.23 && paint !== edge) return 'door';
  if (paint === cream && Math.abs(x)>6.9 && Math.abs(z)>depth-.1) return 'trim';
  if (paint === cream) return y<3 ? 'windows' : 'eaves';
  if (paint === oak && y>1 && y<1.3 && Math.abs(y-1.166)>.01) return 'windows';
  if (paint === iron || paint === brass) return 'metal';
  return 'trim';
}

export function buildingRegion(item, mesh, i, color) {
  const {id} = item;
  if (id === 'station-valley' || id === 'station-mountain') {
    const name = mesh.parent.name;
    if (name === 'Cable_Deck') return 'floor';
    if (name === 'Cable_Canopy') return 'roof';
    if (name.endsWith('_Sign')) return 'sign';
    if (name.endsWith('_Drive') || name === 'Cable_Sheave') return 'machinery';
    if (name === 'Cable_Entrance' || name === 'Cable_Rear') return 'walls';
    return 'trim';
  }
  if (id === 'mill') {
    if (mesh.parent.name !== 'WeighStation') return 'scale';
    if (!mesh.geometry.attributes.color) return 'sign';
    const hex = color.getHex(), p = mesh.geometry.attributes.position;
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y>4.5 && Math.abs(x+3.47)<.56 && Math.abs(z+.86)<.56) return 'chimney';
    if (Math.abs(x)<2.6 && z>2.45 && y>3.7 && y<5.2 &&
        [0x79452c,0xffe2ab,0x21534a,0xf2ab47].includes(hex)) return 'sign';
    if (hex === 0xb6412c && y<3.6) return 'metal';
    if (hex === 0xb6412c || hex === 0xdb5933 || hex === 0x962e1c) return 'roof';
    if (hex === 0x548b84) return 'windows';
    if (hex === 0xffd174) return 'lights';
    if (hex === 0x364549 || hex === 0xf2ab47) return 'metal';
    if ([0xab5d34,0x915037,0x995537,0xa15e35].includes(hex)) return 'walls';
    return 'trim';
  }
  if (id !== 'cabin' && id !== 'garage' && !Object.hasOwn(shops,id)) return '';
  if (!mesh.name.startsWith('Carpentry_')) return 'inside';
  const paint = paints.get(signature(color));
  if (id === 'garage') {
    if (paint === 0x5e726a) return 'roof';
    if (paint === 0x706c61 || paint === 0xbdbfb9) return 'floor';
    if (paint === cream || paint === 0x3f504d) return 'eaves';
    if (paint === brass || paint === 0x424947) return 'metal';
    return 'trim';
  }
  const center = (centers.get(mesh) || parts(mesh))[i];
  return id === 'cabin' ? cabin(mesh,i,paint,center) : shop(id,paint,center);
}

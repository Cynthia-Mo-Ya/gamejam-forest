import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';

const palette = { ink: 0x263a35, cream: 0xfff2d7 };
const mat = (color, roughness = .8) => new T.MeshStandardMaterial({ color, roughness, flatShading:false });
const add = (group, geometry, color, x = 0, y = 0, z = 0, rotation = []) => {
  const mesh = new T.Mesh(geometry, color.isMaterial ? color : mat(color)); mesh.position.set(x, y, z); if(rotation.length) mesh.rotation.set(...rotation); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh;
};
const box = (g, x, y, z, a, b, c, color, r = []) => add(g, new RoundedBoxGeometry(a,b,c,2,.15*Math.min(a,b,c)), color, x, y, z, r);
const sphere = (g, x, y, z, a, b, c, color) => add(g, new T.SphereGeometry(1,16,12), color, x, y, z, []).scale.set(a, b, c);
const beam = (g, a, b, width, color) => {
  const delta = new T.Vector3(...b).sub(new T.Vector3(...a)), mid = new T.Vector3(...a).add(new T.Vector3(...b)).multiplyScalar(.5);
  const mesh = add(g, new T.CylinderGeometry(width, width, delta.length(), 6), color, ...mid); mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize()); return mesh;
};
export {tool} from './tools.js';

export function pet(kind = 'dog') {
  const g = new T.Group(); g.name = `Pet_${kind}`;
  const colors = { cat: [0xd49a51, 0xffd28a], dog: [0xd98a4d, 0xffe2b2], raccoon: [0x7b786d, 0x31393a], beaver: [0x8d5339, 0xf1c18b] }[kind] || [0xd98a4d, 0xffe2b2];
  const [fur, accent] = colors; sphere(g, 0, .38, 0, .30, .34, .28, fur); sphere(g, 0, .67, .18, .26, .25, .25, fur);
  for (const x of [-.17, .17]) { sphere(g, x, .13, -.05, .10, .12, .12, fur); sphere(g, x*.72, .74, .393, .041, .052, .031, palette.ink);
    sphere(g,x*.72-.007,.755,.42,.013,.013,.009,palette.cream);
    if(kind==='beaver'||kind==='raccoon')sphere(g,x,.863,.18,.09,.089,.057,fur); }
  sphere(g,0,.636,.408,.119,.078,.079,accent);sphere(g,0,.661,.482,.052,.039,.032,palette.ink);
  if (kind === 'cat') { for (const x of [-.17, .17]) box(g, x, .91, .13, .15, .20, .08, fur, [0, 0, x < 0 ? -.3 : .3]); beam(g, [-.22, .40, -.12], [-.42, .55, -.15], .035, fur); }
  if (kind === 'dog') { for (const x of [-.23, .23]) sphere(g, x, .74, .10, .09, .17, .08, accent); sphere(g, 0, .58, .41, .10, .07, .08, accent); }
  if (kind === 'raccoon') { box(g, 0, .72, .39, .38, .12, .055, accent); for (let i = 0; i < 3; i++) box(g, -.04 - i * .11, .43, -.31, .08, .11, .09, accent); }
  if (kind === 'beaver') { box(g, 0, .27, -.34, .34, .08, .25, accent, [0, .25, 0]); for (const x of [-.08, .08]) box(g, x, .56, .39, .08, .11, .035, accent); }
  return g;
}

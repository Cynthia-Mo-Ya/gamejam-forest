import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';

const palette = { wood: 0x9a5835, pale: 0xe5b46c, bark: 0x5b3828, leaf: 0x4d8251, ink: 0x263a35, steel: 0xa7c5c2, orange: 0xe87539, gold: 0xf5c557, blue: 0x4f91b5, red: 0xcf5a43, cream: 0xffe6af, tire: 0x293631 };
const mat = (color, roughness = .8) => new T.MeshStandardMaterial({ color, roughness, flatShading:false });
const add = (group, geometry, color, x = 0, y = 0, z = 0, rotation = []) => {
  const mesh = new T.Mesh(geometry, color.isMaterial ? color : mat(color)); mesh.position.set(x, y, z); if(rotation.length) mesh.rotation.set(...rotation); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh;
};
const box = (g, x, y, z, a, b, c, color, r = []) => add(g, new RoundedBoxGeometry(a,b,c,2,.15*Math.min(a,b,c)), color, x, y, z, r);
const cyl = (g, x, y, z, radius, height, color, segments = 8, r = []) => add(g, new T.CylinderGeometry(radius, radius, height, segments), color, x, y, z, r);
const sphere = (g, x, y, z, a, b, c, color) => add(g, new T.SphereGeometry(1,16,12), color, x, y, z, []).scale.set(a, b, c);
const beam = (g, a, b, width, color) => {
  const delta = new T.Vector3(...b).sub(new T.Vector3(...a)), mid = new T.Vector3(...a).add(new T.Vector3(...b)).multiplyScalar(.5);
  const mesh = add(g, new T.CylinderGeometry(width, width, delta.length(), 6), color, ...mid); mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize()); return mesh;
};
const shiny = (color, metalness = .25, roughness = .32) => new T.MeshStandardMaterial({color, metalness, roughness});
const mesh = (g, geometry, material, x=0,y=0,z=0,r=[]) => { const o=new T.Mesh(geometry,material);o.position.set(x,y,z);if(r.length)o.rotation.set(...r);o.castShadow=o.receiveShadow=true;g.add(o);return o; };

export function tool(level = 1) {
  const g = new T.Group(); g.name = `Tool_${level}`;
  // Every tool keeps its movement on local pivots. The renderer can therefore
  // show the same readable action both in the hand view and on the full body.
  // `phase` is 0 at wind-up, .45 at the actual contact, and 1 on recovery.
  let pose = () => {};
  const handle = (parent = g) => { cyl(parent, 0, .23, 0, .045, .46, palette.wood, 8); box(parent, 0, .10, 0, .09, .13, .09, palette.ink); };
  if (level === 1) {
    const hinge = new T.Group(); hinge.position.set(0, .19, 0); g.add(hinge);
    const chrome = shiny(0xb7cccf, .26, .39), edge = shiny(0xfffbe2, .12, .28), rubber = shiny(0xd65f35, .1, .29), inner = shiny(0x562d29, .08, .42), brass = shiny(0xd8a548, .74, .22);
    const outline = new T.Shape(); outline.moveTo(-.042, -.01); outline.lineTo(.042, -.01); outline.lineTo(.065, .38); outline.lineTo(.038, .53); outline.lineTo(0, .61); outline.lineTo(-.038, .53); outline.lineTo(-.065, .38); outline.lineTo(-.042, -.01);
    const bladeGeometry = new T.ExtrudeGeometry(outline, { depth: .045, bevelEnabled: true, bevelSegments: 2, bevelSize: .012, bevelThickness: .009, curveSegments: 5 }); bladeGeometry.center();
    const arms = [];
    for (const side of [-1, 1]) {
      const arm = new T.Group(); arm.position.set(0, 0, side * .026); hinge.add(arm); arms.push({ arm, side });
      // Long forged blade, bright edge, and a narrow groove that catches daylight.
      const blade = mesh(arm, bladeGeometry, chrome, side * .018, .30, 0); blade.rotation.z = side * .012;
      const bevel = mesh(arm, new T.BoxGeometry(.020, .46, .018), edge, side * .046, .31, .026, [0, 0, side * .026]);
      bevel.scale.y = 1.18;
      for (let j = 0; j < 3; j++) mesh(arm, new T.SphereGeometry(.018, 10, 6), brass, side * .018, .12 + j * .052, .037);
      // Oval hand loop: warm rubber outer ring plus darker padded interior rim.
      const loop = add(arm, new T.TorusGeometry(.105, .032, 10, 22), rubber, side * .083, -.153, 0);
      loop.scale.set(.75, 1.35, 1); loop.rotation.z = side * .10;
      const liner = add(arm, new T.TorusGeometry(.073, .010, 9, 18), inner, side * .083, -.153, side * .024);
      liner.scale.set(.75, 1.35, 1); liner.rotation.z = side * .10;
      beam(arm, [side * .077, -.095, 0], [0, .03, 0], .037, palette.ink);

    }
    // Pivot with a six-sided bolt and washer.
    cyl(hinge, 0, 0, 0, .077, .095, palette.ink, 14, [Math.PI / 2, 0, 0]);
    cyl(hinge, 0, 0, -.060, .053, .11, 0xd5a548, 14, [Math.PI / 2, 0, 0]);
    mesh(hinge,new T.CylinderGeometry(.058,.058,.035,18),brass,0,0,.075,[Math.PI/2,0,0]);
    cyl(hinge,0,0,.095,.035,.018,palette.ink,6,[Math.PI/2,0,0]);

    pose = phase => {
      const p=Math.max(0,Math.min(1,Number(phase)||0));
      // Long open blades, a brisk close on the trunk, then a deliberate reopen.
      const close=Math.sin(Math.PI*Math.min(1,p/.9));
      arms.forEach(({arm,side})=>{arm.rotation.z=side*(.35-.62*close);arm.rotation.x=-.12*close;});
      hinge.rotation.x=.08*close;
    };
    pose(0);
  } else if (level === 2) {
    const axe=new T.Group();axe.position.y=-.05;g.add(axe);
    handle(axe); box(axe, -.13, .55, 0, .32, .13, .08, palette.steel); box(axe, -.23, .55, 0, .08, .23, .10, palette.steel);
    pose=phase=>{
      const p=Math.max(0,Math.min(1,Number(phase)||0));
      // A high back-swing lands at .45 and carries forward through the trunk.
      const arc=p<.45?-.86+(p/.45)*1.92:1.06-(p-.45)/.55*1.92;
      axe.rotation.set(.05,0,arc);
      axe.position.y=-.05+.035*Math.sin(Math.PI*p);
    };
  } else if (level === 3) {
    const saw=new T.Group();g.add(saw);
    box(saw, 0, .25, 0, .10, .46, .065, palette.wood); box(saw, -.08, .57, 0, .32, .085, .07, palette.steel);
    for (let i = 0; i < 7; i++) box(saw, -.20 + i * .045, .53, .045, .035, .04, .035, palette.cream);
    pose=phase=>{
      const p=Math.max(0,Math.min(1,Number(phase)||0));
      // Two short push-pull strokes make the hand saw feel unlike an axe.
      const stroke=Math.sin(p*Math.PI*3.15);
      saw.position.set(.018*stroke,.014*Math.abs(stroke),-.115*stroke);
      saw.rotation.set(.08*stroke,0,.18+.08*stroke);
    };
  } else if (level === 4) {
    const chain=new T.Group();g.add(chain);
    box(chain, 0, .26, 0, .13, .42, .12, palette.ink); box(chain, -.14, .56, 0, .38, .20, .17, palette.orange); box(chain, -.36, .57, 0, .20, .09, .09, palette.steel);
    cyl(chain, .12, .61, .11, .06, .11, palette.ink, 8, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) box(chain, -.43 + i * .05, .57, .05, .035, .035, .05, palette.cream);
    pose=phase=>{
      const p=Math.max(0,Math.min(1,Number(phase)||0));
      const buzz=Math.sin(p*Math.PI*16)*(p>.05&&p<.86?1:0);
      chain.position.set(.018*buzz,.011*Math.abs(buzz),-.10*Math.sin(Math.PI*p));
      chain.rotation.set(.1+.05*buzz,.03*buzz,.12+.08*Math.sin(Math.PI*p));
    };
  } else if (level === 5) {
    const shoulder=new T.Group(),forearm=new T.Group(),claw=new T.Group();g.add(shoulder);shoulder.add(forearm);forearm.add(claw);
    cyl(shoulder, 0, .14, 0, .09, .25, palette.ink, 8); beam(shoulder, [0, .25, 0], [.12, .55, 0], .065, palette.orange);
    forearm.position.set(.12,.55,0);beam(forearm,[0,0,0],[-.27,.14,0],.055,palette.steel);
    claw.position.set(-.27,.14,0);cyl(claw,0,0,0,.09,.18,palette.steel,8,[0,0,Math.PI/2]);box(claw,-.12,0,0,.10,.11,.10,palette.gold);
    pose=phase=>{
      const p=Math.max(0,Math.min(1,Number(phase)||0));
      const extend=.22*Math.sin(Math.PI*p);
      shoulder.rotation.z=-.42+.54*Math.sin(Math.PI*p);
      forearm.rotation.z=.78-1.35*Math.sin(Math.PI*p);
      forearm.scale.x=1+extend/.27;
      claw.rotation.z=-.12+.3*Math.sin(Math.PI*p);
    };
  } else {
    const glove=new T.Group();g.add(glove);
    const core=new T.Group();glove.add(core);core.position.y=.19;
    sphere(core,0,0,0,.15,.18,.13,palette.gold); for (let i = -2; i <= 2; i++) beam(glove, [i * .045, .28, 0], [i * .075, .61, -.015], .028, palette.gold);
    sphere(glove, -.18, .49, -.02, .05, .08, .05, palette.cream); sphere(glove, .15, .53, .03, .05, .08, .05, palette.cream);
    const glow=new T.PointLight(0xffd56b,0,2.3);glow.position.set(-.08,.38,.12);glove.add(glow);
    pose=phase=>{
      const p=Math.max(0,Math.min(1,Number(phase)||0));
      const charge=p<.45?p/.45:1-(p-.45)/.55;
      glove.rotation.set(-.22*charge,0,.16*charge);
      glove.position.z=-.21*Math.sin(Math.PI*p);
      core.scale.setScalar(1+.3*charge);glow.intensity=1.8*charge;
    };
  }
  g.userData.grip = [0, 0, 0];
  g.userData.pose = pose;
  // Retain the old pulse-shaped hook for isolated previews. A value of one is
  // the contact pose, while the renderer uses `pose` with a linear timeline.
  g.userData.swing = value => pose(Math.max(0,Math.min(1,Number(value)||0))*.45);
  return g;
}

export function pet(kind = 'dog') {
  const g = new T.Group(); g.name = `Pet_${kind}`;
  const colors = { cat: [0xd49a51, 0xffd28a], dog: [0xd98a4d, 0xffe2b2], raccoon: [0x7b786d, 0x31393a], beaver: [0x8d5339, 0xf1c18b] }[kind] || [0xd98a4d, 0xffe2b2];
  const [fur, accent] = colors; sphere(g, 0, .38, 0, .30, .34, .28, fur); sphere(g, 0, .67, .18, .26, .25, .25, fur);
  for (const x of [-.17, .17]) { sphere(g, x, .13, -.05, .10, .12, .12, fur); sphere(g, x*.72, .74, .393, .041, .052, .031, palette.ink);
    sphere(g,x*.72-.007,.755,.42,.013,.013,.009,palette.cream);
    if(kind==='beaver'||kind==='raccoon')sphere(g,x,.863,.18,.09,.089,.057,fur); }
  sphere(g,0,.636,.408,.119,.078,.079,accent);
  sphere(g,0,.661,.482,.052,.039,.032,palette.ink);
  if (kind === 'cat') { for (const x of [-.17, .17]) box(g, x, .91, .13, .15, .20, .08, fur, [0, 0, x < 0 ? -.3 : .3]); beam(g, [-.22, .40, -.12], [-.42, .55, -.15], .035, fur); }
  if (kind === 'dog') { for (const x of [-.23, .23]) sphere(g, x, .74, .10, .09, .17, .08, accent); sphere(g, 0, .58, .41, .10, .07, .08, accent); }
  if (kind === 'raccoon') { box(g, 0, .72, .36, .38, .12, .045, accent); for (let i = 0; i < 3; i++) box(g, -.04 - i * .11, .43, -.31, .08, .11, .09, accent); }
  if (kind === 'beaver') { box(g, 0, .27, -.34, .34, .08, .25, accent, [0, .25, 0]); for (const x of [-.08, .08]) box(g, x, .56, .39, .08, .11, .035, accent); }
  return g;
}

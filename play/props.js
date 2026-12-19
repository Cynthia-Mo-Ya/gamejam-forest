import * as T from './vendor/three.module.min.js';
import {RoundedBoxGeometry} from './vendor/RoundedBoxGeometry.js';

const palette = { wood: 0x9a5835, pale: 0xe5b46c, bark: 0x5b3828, leaf: 0x4d8251, ink: 0x263a35, steel: 0xa7c5c2, orange: 0xe87539, gold: 0xf5c557, blue: 0x4f91b5, red: 0xcf5a43, cream: 0xffe6af, tire: 0x293631 };
const mat = (color, roughness = .8) => new T.MeshStandardMaterial({ color, roughness, flatShading:false });
const add = (group, geometry, color, x = 0, y = 0, z = 0, rotation = []) => {
  const mesh = new T.Mesh(geometry, color.isMaterial ? color : mat(color)); mesh.position.set(x, y, z); if(rotation.length) mesh.rotation.set(...rotation); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); return mesh;
};
const box = (g, x, y, z, a, b, c, color, r = []) => add(g, new RoundedBoxGeometry(a,b,c,2,.15*Math.min(a,b,c)), color, x, y, z, r);
const rbox = (g, x, y, z, a, b, c, color, radius = .08, segments = 3) => add(g, new RoundedBoxGeometry(a, b, c, segments, radius), color, x, y, z);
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
  let swing = () => {};
  const handle = () => { cyl(g, 0, .23, 0, .045, .46, palette.wood, 8); box(g, 0, .10, 0, .09, .13, .09, palette.ink); };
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

    swing = value => { const t = Math.max(0, Math.min(1, Number(value) || 0)); arms.forEach(({ arm, side }) => { arm.rotation.z = side * (1 - t) * .34; }); };
    swing(0);
  } else if (level === 2) {
    handle(); box(g, -.13, .55, 0, .32, .13, .08, palette.steel); box(g, -.23, .55, 0, .08, .23, .10, palette.steel);
  } else if (level === 3) {
    box(g, 0, .25, 0, .10, .46, .065, palette.wood); box(g, -.08, .57, 0, .32, .085, .07, palette.steel);
    for (let i = 0; i < 7; i++) box(g, -.20 + i * .045, .53, .045, .035, .04, .035, palette.cream);
  } else if (level === 4) {
    box(g, 0, .26, 0, .13, .42, .12, palette.ink); box(g, -.14, .56, 0, .38, .20, .17, palette.orange); box(g, -.36, .57, 0, .20, .09, .09, palette.steel);
    cyl(g, .12, .61, .11, .06, .11, palette.ink, 8, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) box(g, -.43 + i * .05, .57, .05, .035, .035, .05, palette.cream);
  } else if (level === 5) {
    cyl(g, 0, .14, 0, .09, .25, palette.ink, 8); beam(g, [0, .25, 0], [.12, .55, 0], .065, palette.orange); beam(g, [.12, .55, 0], [-.15, .69, 0], .055, palette.steel);
    cyl(g, -.15, .70, 0, .09, .18, palette.steel, 8, [0, 0, Math.PI / 2]); box(g, -.27, .70, 0, .10, .11, .10, palette.gold);
  } else {
    sphere(g, 0, .19, 0, .15, .18, .13, palette.gold); for (let i = -2; i <= 2; i++) beam(g, [i * .045, .28, 0], [i * .075, .61, -.015], .028, palette.gold);
    sphere(g, -.18, .49, -.02, .05, .08, .05, palette.cream); sphere(g, .15, .53, .03, .05, .08, .05, palette.cream);
  }
  g.userData.grip = [0, 0, 0]; g.userData.swing = swing; return g;
}

const wheel = (g, x, z, r = .23) => {
  cyl(g, x, r, z, r, .18, palette.tire, 16, [Math.PI / 2, 0, 0]);
  add(g,new T.TorusGeometry(r*.82,r*.075,8,18),palette.tire,x,r,z,[0,0,0]);
  cyl(g,x,r,z+(z<0?-.101:.101),r*.48,.20,0xb8c7c3,14,[Math.PI/2,0,0]);
  cyl(g,x,r,z+(z<0?-.205:.205),r*.17,.215,palette.orange,12,[Math.PI/2,0,0]);
  for(let i=0;i<6;i++){const a=i*Math.PI/3;beam(g,[x,r,z+(z<0?-.215:.215)],[x+Math.cos(a)*r*.42,r+Math.sin(a)*r*.42,z+(z<0?-.219:.219)],.023,0xe8e0c8);}
};
// Both wheels on an axle share a pivot, so the tread, spokes and fasteners
// can be batched together without losing the spin.
const truckWheel = (g,z,r) => {
  const rubber=shiny(0x17201e,.02,.57), sidewall=shiny(0x26332d,.03,.44);
  const rim=shiny(0xc7d5d0,.72,.21), hub=shiny(0xe16a35,.48,.25), bolt=shiny(0xf2d9a2,.7,.18);
  cyl(g,0,0,z,r,.285,rubber,20,[Math.PI/2,0,0]);
  for(const side of [-1,1]){
    const face=z+side*.153;
    add(g,new T.TorusGeometry(r*.79,r*.047,8,20),sidewall,0,0,face);
    cyl(g,0,0,face+side*.014,r*.55,.046,rim,16,[Math.PI/2,0,0]);
    cyl(g,0,0,face+side*.045,r*.18,.068,hub,12,[Math.PI/2,0,0]);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3,ex=Math.cos(a)*r*.43,ey=Math.sin(a)*r*.43;
      beam(g,[0,0,face+side*.052],[ex,ey,face+side*.052],.021,rim);
      sphere(g,ex,ey,face+side*.062,.026,.026,.018,bolt);
    }
  }
  // Chunky alternating tread reads in the rear chase camera without texture maps.
  for(let i=0;i<14;i++){
    const a=i*Math.PI*2/14,yy=Math.sin(a)*(r+.012);
    const tread=rbox(g,Math.cos(a)*(r+.012),yy,z,.153,.069,.32,rubber,.014,1);
    tread.rotation.z=a+Math.PI/2;
  }
};
const fender = (g,x,z) => {
  add(g,new T.TorusGeometry(.49,.057,8,20,Math.PI),shiny(0xf6e7c7,.12,.29),x,.41,z);
};
const bed = (g, x, y, z, l, w) => {
  rbox(g,x,y,z,l,.14,w,palette.bark,.035,2);
  for (let i = -3; i <= 3; i++) { box(g,x+i*l/7,y+.10,z,l/36,.12,w+.06,palette.pale); }
};

export function vehicle(level = 1) {
  const g = new T.Group(); g.name = `Vehicle_${level}`;
  if (level === 1) {
    box(g, 0, .10, 0, 1.7, .14, .48, palette.wood); box(g, -.05, .18, 0, 1.2, .07, .36, palette.orange); cyl(g, -.38, .11, 0, .09, .22, palette.ink, 8, [0, 0, Math.PI / 2]);
    g.userData = { bed: [-.10, .29, 0], seat: [.22, .28, 0] };
  } else if (level === 2) {
    beam(g, [-.55, .35, 0], [.42, .43, 0], .045, palette.blue); beam(g, [.42, .43, 0], [.75, .76, 0], .04, palette.blue);
    for (const x of [-.56, .62]) wheel(g, x, 0, .30); box(g, -.12, .62, 0, .42, .08, .17, palette.ink); cyl(g, .75, .80, 0, .05, .47, palette.ink, 8, [0, 0, -.38]);
    g.userData = { bed: [-.45, .68, 0], seat: [-.10, .73, 0] };
  } else if (level === 3) {
    box(g, -.12, .45, 0, 1.45, .42, .62, palette.blue); box(g, .42, .70, 0, .43, .35, .60, palette.cream); for (const x of [-.55, .55]) wheel(g, x, 0, .31);
    cyl(g, .72, .77, 0, .05, .56, palette.ink, 8, [0, 0, -.42]); box(g, -.55, .77, 0, .52, .08, .48, palette.bark);
    g.userData = { bed: [-.55, .84, 0], seat: [-.05, .78, 0] };
  } else if (level === 4) {
    box(g, -.25, .49, 0, 1.75, .45, 1.05, palette.orange); box(g, .48, .80, 0, .44, .45, 1.0, palette.cream); for (const x of [-.65, .45]) wheel(g, x, -.52, .34); for (const x of [-.65, .45]) wheel(g, x, .52, .34);
    bed(g, -.72, .80, 0, .72, .86); cyl(g, .78, .91, 0, .05, .65, palette.ink, 8, [0, 0, -.5]); g.userData = { bed: [-.72, .96, 0], seat: [-.03, .91, 0] };
  } else if (level === 5) {
    // Cream retro mini-truck. The bed is deliberately open and deep enough for
    // the runtime's log rack; trim and windows are separate low-cost meshes.
    const cream=0xf6e7c7, orange=0xe65b31, teal=0x123f45, chrome=0xc7d5d0, black=0x182321;
    const glass=shiny(teal,.42,.12), paint=shiny(cream,.12,.28), stripe=shiny(orange,.18,.25);
    // A compact 4x4 work truck. Body panels stay separate from its low dark
    // chassis, giving the undercarriage and wheel arches clear depth.
    rbox(g,-.10,.38,0,3.48,.22,1.16,black,.08,3);
    rbox(g,-.12,.49,0,3.42,.22,1.28,0x89513b,.08,3);
    mesh(g,new RoundedBoxGeometry(3.35,.48,1.30,4,.13),paint,-.10,.57,0);
    rbox(g,.76,.99,0,1.18,.72,1.20,cream,.13,4);
    rbox(g,.69,1.62,0,1.47,.115,1.42,cream,.05,3);
    rbox(g,.70,1.259,0,1.29,.58,1.26,teal,.068,3);
    for(const side of [-1,1]){
      for(const x of [.072,1.31])rbox(g,x,1.28,side*.614,.083,.67,.075,cream,.024,1);
      rbox(g,.29,1.24,side*.64,.039,.61,.05,cream,.01,1);
      rbox(g,.24,.926,side*.63,.17,.05,.066,black,.012,1);
      beam(g,[1.12,1.21,side*.64],[1.22,1.31,side*.78],.026,black);
      rbox(g,1.22,1.36,side*.797,.09,.21,.13,chrome,.026,2);
      for(const a of [-1.25,.72])rbox(g,a,.75,side*.69,.91,.08,.17,cream,.036,2);
      for(const a of [-1.25,.72])fender(g,a,side*.705);
      // Raised side steps and door pull handles make the approach side legible.
      rbox(g,.10,.49,side*.748,.82,.075,.16,0x33413d,.025,2);
      rbox(g,.26,1.01,side*.683,.23,.043,.06,chrome,.018,2);
    }
    // Windshield, rear window and two door windows with a pale gradient-like highlight.
    mesh(g,new T.PlaneGeometry(.80,.43),glass,1.365,1.16,0,[0,Math.PI/2,0]);
    mesh(g,new T.PlaneGeometry(.45,.42),glass,.80,1.28,-.645,[0,Math.PI,0]);
    mesh(g,new T.PlaneGeometry(.45,.42),glass,.80,1.28,.645,[0,0,0]);
    mesh(g,new T.PlaneGeometry(.24,.08),shiny(0x75b7bd,.6,.08),.69,1.35,-.612,[0,0,0]);
    mesh(g,new T.PlaneGeometry(.24,.08),shiny(0x75b7bd,.6,.08),.69,1.35,.612,[0,Math.PI,0]);
    // Orange beltline stripe crosses both doors and continues around the nose.
    for(const z of [-.662,.662]) rbox(g,.30,.82,z,2.38,.105,.035,orange,.018,2);
    rbox(g,1.46,.82,0,.06,.105,1.23,orange,.018,2);
    // Wood cargo box, rails, tailgate, tie-downs and a visible empty load volume.
    rbox(g,-1.012,.807,0,1.76,.19,1.24,orange,.036,2);
    rbox(g,-1.8,.519,0,.30,.42,1.28,cream,.045,2);
    for(const z of [-.56,.56]){
      rbox(g,-1.12,1.209,z,1.56,.135,.045,0xbd8148,.015,2);
      rbox(g,-1.12,1.374,z,1.56,.13,.045,0x965229,.015,2);
    }
    bed(g,-1.08,.91,0,1.55,1.08);
    for(const z of [-.55,.55]){
      beam(g,[-1.82,1.04,z],[-.34,1.04,z],.055,palette.pale);
      beam(g,[-1.82,1.04,z],[-1.82,1.45,z],.055,palette.pale);
      beam(g,[-.34,1.04,z],[-.34,1.45,z],.055,palette.pale);
      beam(g,[-1.82,1.45,z],[-.34,1.45,z],.05,palette.pale);
      for(const x of [-1.54,-1.12,-.70]) beam(g,[x,1.05,z],[x,1.43,z],.035,palette.bark);
    }
    rbox(g,-1.90,1.17,0,.08,.52,1.10,palette.bark,.02,2);
    // Tailgate joinery, latches and horizontal timber courses.
    for(const y of [.98,1.14,1.30])rbox(g,-1.952,y,0,.055,.073,1.08,palette.pale,.012,1);
    for(const z of [-.45,.45]){
      rbox(g,-1.983,1.26,z,.055,.16,.105,chrome,.012,1);
      sphere(g,-2.015,1.27,z,.026,.026,.026,0xf5c557);
    }
    for(const z of [-.39,.39]) add(g,new T.TorusGeometry(.07,.017,6,10),chrome,-1.68,1.08,z,[0,Math.PI/2,0]);
    // Front fascia: bumper, grille, paired round lamps, mirrors and wipers.
    rbox(g,1.61,.48,0,.12,.19,1.28,black,.035,2);
    rbox(g,1.64,.64,0,.055,.23,.54,0x273532,.012,2);
    for(const z of [-.43,.43]){
      mesh(g,new T.SphereGeometry(.145,16,10),shiny(0xfff1a7,.1,.16),1.63,.77,z);
      add(g,new T.TorusGeometry(.15,.025,8,16),chrome,1.64,.77,z,[0,Math.PI/2,0]);
      beam(g,[.82,1.11,z*1.02],[.82,1.26,z*1.20],.028,black);
      sphere(g,.82,1.28,z*1.24,.08,.055,.06,chrome);
    }
    for(const z of [-.22,.22]) beam(g,[1.38,1.11,z],[1.38,1.28,z+.09*(z<0?-1:1)],.017,black);
    // Tail lamps, plate, recovery hooks and body seams make it read at first-person distance.
    for(const z of [-.43,.43]) sphere(g,-1.94,.70,z,.055,.10,.10,0xd94331);
    rbox(g,-1.95,.60,0,.035,.18,.34,chrome,.01,2); rbox(g,-1.97,.60,0,.02,.10,.22,0x263a35,.004,1);
    rbox(g,-2.02,.43,0,.17,.10,1.38,black,.035,2);
    for(const z of [-.48,.48]){
      add(g,new T.TorusGeometry(.065,.018,6,10),chrome,-2.04,.35,z,[0,Math.PI/2,0]);
      rbox(g,-1.76,.38,z,.34,.10,.06,chrome,.016,1);
    }
    for(const x of [-1.23,.12,.92]) rbox(g,x,.61,-.666,.025,.33,.018,chrome,.006,1);
    const radius=.40;
    const axles=[-1.25,.72].map(x=>{
      const axle=new T.Group();
      axle.position.set(x,radius,0);
      for(const z of [-.68,.68])truckWheel(axle,z,radius);
      g.add(axle);
      return axle;
    });
    // Interior seat and steering wheel, used by world.js through userData.seat.
    rbox(g,.56,.94,0,.38,.18,.70,0x9b523b,.05,2);
    beam(g,[.96,1.01,0],[1.08,1.25,0],.028,black);
    add(g,new T.TorusGeometry(.14,.025,6,12),black,1.08,1.28,0,[0,Math.PI/2,0]);
    g.userData = { bed: [-1.10, 1.18, 0], seat: [.55, 1.18, 0], roll(distance){
      for(const axle of axles)axle.rotation.z-=distance/((radius+.045)*g.scale.x);
    }};
  } else {
    box(g, -1.5, .62, 0, 5.2, .68, 1.28, palette.bark); box(g, 2.05, 1.15, 0, 1.15, .95, 1.22, palette.red); for (const x of [-3.15, -1.45, 1.55, 2.52]) for (const z of [-.64, .64]) wheel(g, x, z, .42);
    bed(g, -1.45, 1.04, 0, 3.7, 1.08); for (const z of [-.61, .61]) beam(g, [-3.15, 1.05, z], [.25, 1.05, z], .07, palette.pale);
    cyl(g, 2.64, 1.58, 0, .06, .88, palette.ink, 8, [0, 0, -.4]); g.userData = { bed: [-1.45, 1.20, 0], seat: [1.76, 1.55, 0] };
  }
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

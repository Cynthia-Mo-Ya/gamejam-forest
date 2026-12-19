import * as T from './vendor/three.module.min.js';

const makeMat = (color, roughness = .82, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
const add = (g, geo, material, position, scale = [1, 1, 1], rotation = [0, 0, 0]) => {
  const mesh = new T.Mesh(geo, material); mesh.position.set(...position); mesh.scale.set(...scale); if(rotation.length)mesh.rotation.set(...rotation); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); return mesh;
};
const sphere = (g, material, p, s) => add(g, new T.SphereGeometry(1, 18, 12), material, p, s);
const wedge = (g, material, p, radius, depth, rotation = []) => add(g, new T.ConeGeometry(radius, depth, 10, 2), material, p, [1, 1, 1], rotation);
const tube = (g, material, a, b, radius) => {
  const av = new T.Vector3(...a), delta = new T.Vector3(...b).sub(av), mesh = add(g, new T.CylinderGeometry(radius, radius * .82, delta.length(), 10), material, av.clone().add(delta.multiplyScalar(.5)).toArray());
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize()); return mesh;
};

const palettes = {
  ranger: { fur: 0x6b3625, dark: 0x281b18, mid: 0x9d5034, muzzle: 0xb98761, scar: 0xc84a32, eye: 0xd7ab50, shoulder: 2.02 },
  heavy: { fur: 0x252725, dark: 0x101211, mid: 0x424640, muzzle: 0x6d6255, scar: 0x4a4c49, eye: 0xefbd54, shoulder: 2.29 },
  brush: { fur: 0x4a3d2c, dark: 0x1e221b, mid: 0x746044, muzzle: 0x967b58, scar: 0x7d9c54, eye: 0xf1c260, shoulder: 1.91 },
  river: { fur: 0x887660, dark: 0x302d2a, mid: 0xb5a78d, muzzle: 0xd3b98f, scar: 0x3b4d50, eye: 0xc89549, shoulder: 1.84 },
};

function leg(group, material, claw, x, z, size, joints) {
  const pivot = new T.Group(); pivot.position.set(x,1.29*size,z); group.add(pivot);
  const upper = sphere(pivot, material, [0, -.31 * size, 0], [.33 * size, .56 * size, .38 * size]);
  const lower = sphere(pivot, material, [0, -.77 * size, .04], [.23 * size, .47 * size, .22 * size]);
  sphere(pivot, claw, [0, -1.13 * size, .14], [.30 * size, .20 * size, .38 * size]);
  for (const dx of [-.15, 0, .15]) wedge(pivot, claw, [dx * size, -1.20 * size, .38 * size], .055 * size, .22 * size, [Math.PI / 2, 0, 0]);
  joints.legs.push({ pivot, phase: z > 0 ? (x > 0 ? 0 : Math.PI) : (x > 0 ? Math.PI : 0), upper, lower });
}

function mane(group, palette, scale) {
  const fur = makeMat(palette.dark), mid = makeMat(palette.mid);
  const rows = [[[-.48, 1.84, -.65], [0, 2.08, -.82], [.48, 1.84, -.65]], [[-.52, 1.72, -.18], [0, 2.0, -.20], [.52, 1.72, -.18]]];
  rows.flat().forEach((p, i) => wedge(group, i % 2 ? mid : fur, [p[0] * scale, p[1] * scale, p[2] * scale], .18 * scale, .53 * scale, [i % 2 ? -.38 : .36, 0, i % 3 * .2]));
}

function face(group, p, joints, scale) {
  const dark = makeMat(p.dark), muzzle = makeMat(p.muzzle), tooth = makeMat(0xe9d8b4, .42), scar = makeMat(p.scar);
  const skull = new T.Group(); skull.position.set(0, p.shoulder - .49*scale, 1.03 * scale); skull.rotation.x = -.17; group.add(skull); joints.head = skull;
  sphere(skull, makeMat(p.fur), [0, .02 * scale, .1 * scale], [.58 * scale, .52 * scale, .63 * scale]);
  const lip = makeMat(0x26191a),black=makeMat(0x191412,.36);
  const amber = new T.MeshStandardMaterial({color:p.eye,emissive:0xe98b12,emissiveIntensity:.62});
  sphere(skull, dark, [0,-.21*scale,.64*scale],[.40*scale,.215*scale,.494*scale]);
  sphere(skull, lip, [0,-.266*scale,.773*scale],[.379*scale,.186*scale,.43*scale]);
  sphere(skull, muzzle,[0,-.39*scale,.65*scale],[.34*scale,.117*scale,.44*scale]);
  sphere(skull, muzzle,[0,-.085*scale,.70*scale],[.415*scale,.228*scale,.494*scale]);
  sphere(skull, black,[0,-.014*scale,1.105*scale],[.23*scale,.142*scale,.164*scale]);
  for (const s of [-1,1]) {
    const point=(x,y,z)=>[s*x*scale,y*scale,z*scale];
    const brow=sphere(skull,dark,point(.33,.133,.499),[.173*scale,.101*scale,.086*scale]);
    brow.rotation.z=s*.37;
    sphere(skull,amber,point(.335,.126,.58),[.074*scale,.042*scale,.037*scale]);
    sphere(skull,black,point(.33,.122,.61),[.021*scale,.04*scale,.012*scale]);
    const ridge=sphere(skull,makeMat(p.mid),point(.354,.223,.511),[.279*scale,.075*scale,.125*scale]);
    ridge.rotation.z=s*.424;
    sphere(skull,dark,point(.435,.42,.098),[.17*scale,.177*scale,.127*scale]);
    sphere(skull,makeMat(p.mid),point(.444,.421,.206),[.105*scale,.104*scale,.037*scale]);
    wedge(skull,tooth,point(.25,-.326,.989),.087*scale,.267*scale,[.12,0,Math.PI+s*.13]);
    wedge(skull,tooth,point(.148,-.272,1.064),.043*scale,.145*scale,[.11,0,Math.PI]);
    for(let i=0;i<4;i++)wedge(skull,i%2?dark:makeMat(p.fur),point(.475,.14-.1*i,.34-.07*i),.146*scale,.54*scale,[.29,0,Math.PI+s*.66]);
    for(let i=0;i<5;i++)wedge(group,i%2?dark:makeMat(p.mid),point(.68+.054*Math.sin(i),1.98-.11*i,.51-.07*i),.197*scale,.69*scale,[.58,0,Math.PI+s*.68]);
    for(let j=0;j<3;j++)sphere(skull,lip,point(.234+j*.029,-.122+.034*j,1.076-j*.045),[.018*scale,.017*scale,.014*scale]);
  }
  if(p===palettes.ranger){
    tube(skull,scar,[-.475*scale,.368*scale,.5*scale],[-.207*scale,.07*scale,.622*scale],.028*scale);
    tube(skull,scar,[-.378*scale,.35*scale,.558*scale],[-.14*scale,.12*scale,.646*scale],.016*scale);
  }
  return skull;
}

function variant(group, kind, p, scale) {
  if (kind === 'heavy') {
    const rock = makeMat(0x353835, .95); for (const x of [-.72, -.36, .36, .72]) {
      add(group, new T.DodecahedronGeometry(.34 * scale, 1), rock, [x * scale, p.shoulder-.03*scale, -.33 * scale], [1.2, .55, .9], [0, x * .45, 0]);
    }
  } else if (kind === 'brush') {
    const moss = makeMat(0x70844c), leaf = makeMat(0x3c6340); for (const [x, y, z] of [[-.62, 1.45, -.35], [.59, 1.55, -.18], [-.45, 1.86, .08], [.42, 1.77, -.65]]) {
      add(group, new T.IcosahedronGeometry(.22 * scale, 2), moss, [x * scale, y * scale, z * scale], [1, .38, .86]);
      for (let i = 0; i < 3; i++) wedge(group, leaf, [(x + (i - 1) * .09) * scale, (y + .12) * scale, (z + .03 * i) * scale], .10 * scale, .34 * scale, [i * .4, 0, .8]);
    }
  } else if (kind === 'river') {
    const stripe = makeMat(p.scar); for (const z of [-.72, -.36, .02]) {
      tube(group, stripe, [-.73 * scale, 1.36 * scale, z * scale], [-.48 * scale, 1.47 * scale, (z + .12) * scale], .045 * scale);
      tube(group, stripe, [.73 * scale, 1.36 * scale, z * scale], [.48 * scale, 1.47 * scale, (z + .12) * scale], .045 * scale);
    }
  } else {
    const scar = makeMat(p.scar); tube(group, scar, [.52 * scale, 1.52 * scale, -.80 * scale], [.66 * scale, 1.30 * scale, -.47 * scale], .032 * scale);
  }
}

export function guardian(kind = 'ranger') {
  const p = palettes[kind] || palettes.ranger, scale = p.shoulder / 2.02;
  const g = new T.Group(); g.name = `Guardian_${kind}`; const joints = { legs: [], head: null, chest: null };
  const fur = makeMat(p.fur), mid = makeMat(p.mid), dark = makeMat(p.dark), claw = makeMat(0x201d18, .7);
  // Low nose and high shoulders create a running silhouette instead of an upright mascot.
  sphere(g, fur, [0, 1.28 * scale, -.25 * scale], [.85 * scale, .72 * scale, 1.42 * scale]);
  joints.chest = sphere(g, mid, [0, p.shoulder-.44*scale, .30 * scale], [.90 * scale, .76 * scale, .67 * scale]);
  sphere(g, dark, [0, 1.12 * scale, -1.28 * scale], [.56 * scale, .48 * scale, .65 * scale]);
  sphere(g, fur, [0, 1.37 * scale, -.83 * scale], [.70 * scale, .70 * scale, .75 * scale]);
  mane(g, p, scale); face(g, p, joints, scale);
  const shoulders = {legs: joints.legs};
  leg(g, mid, claw, -.61 * scale, .48 * scale, scale, shoulders); leg(g, mid, claw, .61 * scale, .48 * scale, scale, shoulders);
  leg(g, fur, claw, -.58 * scale, -1.00 * scale, scale * .94, shoulders); leg(g, fur, claw, .58 * scale, -1.00 * scale, scale * .94, shoulders);
  // Ragged tail and loose back tufts keep the silhouette natural from a chase camera.
  tube(g, dark, [0, 1.18 * scale, -1.64 * scale], [0, 1.08 * scale, -2.04 * scale], .15 * scale);
  for (const x of [-.55, -.25, .25, .55]) wedge(g, fur, [x * scale, 1.64 * scale, -1.05 * scale], .13 * scale, .43 * scale, [.48, 0, x * .23]);
  variant(g, kind, p, scale);
  g.userData.animate = (timeSeconds = 0, chasing = false, stunSeconds = 0) => {
    const speed = chasing ? 10 : 3.2, phase = timeSeconds * speed;
    const stunned = stunSeconds > 0;
    joints.legs.forEach(({ pivot, phase: offset, upper, lower }) => {
      const swing = stunned ? 0 : Math.sin(phase + offset) * (chasing?.52:.028);
      pivot.rotation.x = swing; upper.rotation.x = -swing * .13; lower.rotation.x = swing * .18;
    });
    joints.chest.scale.y = .71 * scale + (stunned ? 0 : Math.sin(timeSeconds * 2.3) * .022);
    joints.head.rotation.x = stunned ? .62 : .08 + Math.sin(phase) * (chasing ? .07 : .025);
    joints.head.rotation.z = stunned ? Math.sin(timeSeconds * 18) * .13 : 0;
    g.position.y = stunned ? Math.sin(timeSeconds * 20) * .025 : Math.abs(Math.sin(phase)) * (chasing ? .035 : .012);
  };
  return g;
}

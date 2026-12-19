import * as T from './vendor/three.module.min.js';

// Render-only canyon dressing. It deliberately has no colliders, so roads,
// sightlines and movement remain owned by the simulation and terrain systems.
const fract = x => x - Math.floor(x);
const hash = (x, y, z = 0) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);


function rockGeometry(seed, hard = true) {
  const geo = new T.SphereGeometry(1, hard ? 26 : 19, hard ? 16 : 14);
  const pos = geo.attributes.position;
  const color = new Float32Array(pos.count * 3);
  const warm = new T.Color(0xc97643), sun = new T.Color(0xf0ad69), shade = new T.Color(0x754536);
  const c = new T.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = .5+.24*Math.sin(x*4+z*5+seed+y*2)+.19*Math.cos(z*7+y*3+x*6)+.08*Math.sin(y*12+z*5);
    const ledge = hard ? Math.sign(y || 1) * Math.pow(Math.abs(y), .78) : y * .92;
    const radius = 1 + (n - .5) * (hard ? .24 : .16) + Math.sin((y + 1.2) * 8 + seed) * .035;
    pos.setXYZ(i, (x * radius + z * .10 * y), ledge * (1 + (n - .5) * .12), (z * radius - x * .07 * y));
    const light = Math.max(0, y) * .56 + Math.max(0, -x) * .12 + (n - .5) * .12;
    c.copy(shade).lerp(warm, .55 + light).lerp(sun, Math.max(0, light - .42) * .85);
    color[i * 3] = c.r; color[i * 3 + 1] = c.g; color[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new T.BufferAttribute(color, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Warm canyon cliffs around the existing map perimeter and legacy ridge points.
 * Three instanced layers provide hard faces, softer shoulder rocks, and thin
 * strata ledges with only three material draws.
 */
export function cliffs(scene,layout,lane) {
  const hardGeo = rockGeometry(71, true), softGeo = rockGeometry(181, false);
  const ledgeGeo = rockGeometry(106, false).scale(1,.28,1);
  const hard = [], soft = [], ledges = [];
  const object = new T.Object3D(), color = new T.Color();
  const push = (bucket, x, y, h, sx, sz, turn, tone) => {
    const clearance=Math.max(sx,sz)*1.3+1;
    if(lane(x,y)<clearance||layout.trees.some(t=>Math.hypot(t.x-x,t.y-y)<clearance))return;
    bucket.push({ x, y, h, sx, sz, turn, tone });
  };
  const rim=[];
  for(let x=-12;x<layout.width+18;x+=10)rim.push([x,-15],[x,layout.height+15]);
  for(let y=0;y<layout.height+8;y+=10)rim.push([-15,y],[layout.width+15,y]);
  for (let i = 0; i < rim.length; i++) {
    const [x,y]=rim[i];
    const r = hash(i, 2), h = 9 + 15 * r + 5 * Math.sin(i * .58);
    push(hard, x, y, h * .31, 7 + 6 * hash(i, 3), 7 + 7 * hash(i, 4), hash(i, 5) * 6.28, .78 + hash(i, 6) * .32);
    push(soft, x + (hash(i, 7) - .5) * 11, y + (hash(i, 8) - .5) * 9, h * .17, 4 + 5 * hash(i, 9), 4 + 5 * hash(i, 10), hash(i, 11) * 6.28, .9 + hash(i, 12) * .28);
    for (let layer = 0; layer < 2; layer++) push(ledges, x + (hash(i, 14 + layer) - .5) * 5, y + (hash(i, 16 + layer) - .5) * 4, h * (.27 + layer * .24), 6 + hash(i, 18 + layer) * 4, 6 + hash(i, 20 + layer) * 4, hash(i, 22 + layer) * 6.28, .72 + hash(i, 24 + layer) * .32);
  }
  // Clear the tree approaches as well as the driveable width of each curve.
  for (const [x, y] of [[17,77],[70,9],[61,87],[88,10],[99,17],[114,26],[123,38],[layout.width-10,29],[160,62],[198,11],[242,62],[180,121],[225,119],[69,115],[98,114],[116,85],[32,112],[57,109],[6,56]]) {
    for (let j = 0; j < 4; j++) {
      const a = hash(x, y, j) * 6.28, d = 1.3 + hash(y, x, j) * 3.4, h = 1 + hash(j, x, y) * 3;
      push(soft, x + Math.cos(a) * d, y + Math.sin(a) * d, h * .40, 1.0 + hash(j, y) * 1.9, 1.2 + hash(x, j) * 1.8, a, .85 + hash(y, j) * .28);
      if (j < 2) push(ledges, x + Math.cos(a) * (d + .7), y + Math.sin(a) * (d + .7), h * .32, 1.5 + hash(j, 8) * 1.5, 1.2 + hash(j, 9) * 1.2, a, .84);
    }
  }
  const paint = (items, geo, material, name) => {
    const mesh = new T.InstancedMesh(geo, material, items.length);
    mesh.name = name;
    items.forEach((rock, i) => {
      object.position.set(rock.x - 96, rock.h, rock.y - 64);
      object.rotation.set((hash(i, rock.x) - .5) * .12, rock.turn, (hash(rock.y, i) - .5) * .12);
      const height = name==='Canyon_HardFaces'?rock.h*2.25:name==='Canyon_Strata'?Math.min(3.5,rock.h*.96):rock.h*1.42;
      object.scale.set(rock.sx,height,rock.sz); object.updateMatrix();
      mesh.setMatrixAt(i, object.matrix);
      color.setRGB(rock.tone, rock.tone * .83, rock.tone * .66); mesh.setColorAt(i, color);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere(); scene.add(mesh);
  };
  paint(hard, hardGeo, new T.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0 }), 'Canyon_HardFaces');
  paint(soft, softGeo, new T.MeshStandardMaterial({ vertexColors: true, roughness: .86, metalness: 0 }), 'Canyon_SoftShoulders');
  paint(ledges, ledgeGeo, new T.MeshStandardMaterial({ vertexColors:true, roughness: .98 }), 'Canyon_Strata');
}

import * as T from './vendor/three.module.min.js';

/* High-density trees for close play, with instanced outer woodland for phones. */
function softCushion(segments = 9, rings = 5) {
  /* A lumpy, soft canopy volume. It avoids both sphere clumps and flat cards. */
  const positions = [], indices = [];
  for (let row = 0; row <= rings; row++) {
    const v = row / rings, phi = -Math.PI / 2 + Math.PI * v;
    for (let col = 0; col < segments; col++) {
      const a = col / segments * Math.PI * 2;
      const ripple = 1 + .09 * Math.sin(a * 3 + row * 1.7) + .045 * Math.cos(a * 5 - row);
      const belly = Math.cos(phi) * ripple;
      positions.push(Math.cos(a) * belly, Math.sin(a) * belly, Math.sin(phi) * (1 + .07 * Math.sin(a * 2)*Math.cos(phi)));
    }
  }
  for (let row = 0; row < rings; row++) for (let col = 0; col < segments; col++) {
    const a = row * segments + col, b = row * segments + (col + 1) % segments;
    indices.push(a, b, a + segments, b, b + segments, a + segments);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setIndex(indices); g.computeVertexNormals();
  return g.toNonIndexed();
}

function leafTip() {
  /* Biconvex miniature leaf, solid in all directions and deliberately not a plane. */
  const p = [0,0,.12, .5,0,0, 0,.18,0, -.5,0,0, 0,-.18,0, 0,0,-.12];
  const f = [0,1,2, 0,2,3, 0,3,4, 0,4,1, 5,2,1, 5,3,2, 5,4,3, 5,1,4];
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setIndex(f); g.computeVertexNormals();
  return g.toNonIndexed();
}

const GEO = {
  // Join.mesh performs the z-up to Three.js y-up conversion after merging.
  // Cylinders are Y-axis primitives; rods are authored along Z before the final conversion.
  trunk: new T.CylinderGeometry(.88, 1, 1, 16, 1, false).rotateX(Math.PI / 2).toNonIndexed(),
  branch: new T.CylinderGeometry(.72, 1, 1, 8, 1, false).rotateX(Math.PI / 2).toNonIndexed(),
  root: new T.CylinderGeometry(.72, 1, 1, 7, 1, false).rotateX(Math.PI / 2).toNonIndexed(),
  cushion: softCushion(),
  cushionLow: softCushion(7, 3),
  tip: leafTip(),
};

const SPECS = {
  pine:  { trunk:'#593920', bark:'#7a5030', leaves:['#103f3c','#16544a','#236957','#2c7b5e'], height:8.9 },
  birch: { trunk:'#e8d6a2', bark:'#6d6250', leaves:['#91ae3d','#b5c64c','#d3d568','#769438'], height:6.3 },
  maple: { trunk:'#6e3e27', bark:'#92502e', leaves:['#a73c24','#d8582d','#ed8235','#f2aa4c'], height:7.6 },
  oak:   { trunk:'#74462a', bark:'#9b6235', leaves:['#43783f','#619247','#7faa50','#b0bd63'], height:6.5 },
};

const up = new T.Vector3(0, 0, 1), tmpV = new T.Vector3(), tmpN = new T.Vector3();
const tmpQ = new T.Quaternion(), tmpM = new T.Matrix4(), tmpNM = new T.Matrix3();

function seeded(value) {
  let state = (value * 1103515245 + 12345) >>> 0;
  return () => ((state = (state * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function tint(hex, amount) {
  return new T.Color(hex).multiplyScalar(amount);
}

class Join {
  constructor() { this.position = []; this.normal = []; this.color = []; }
  add(geometry, position, scale, color, quaternion = null) {
    const pos = geometry.getAttribute('position');
    const norm = geometry.getAttribute('normal');
    tmpM.compose(position, quaternion || new T.Quaternion(), scale);
    tmpNM.getNormalMatrix(tmpM);
    for (let i = 0; i < pos.count; i++) {
      tmpV.fromBufferAttribute(pos, i).applyMatrix4(tmpM);
      this.position.push(tmpV.x, tmpV.y, tmpV.z);
      if (norm) tmpN.fromBufferAttribute(norm, i).applyMatrix3(tmpNM).normalize();
      else tmpN.set(0, 0, 1);
      this.normal.push(tmpN.x, tmpN.y, tmpN.z);
      this.color.push(color.r, color.g, color.b);
    }
  }
  rod(a, b, radius, color, geometry = GEO.branch) {
    const d = tmpV.copy(b).sub(a), length = d.length();
    if (length < .001) return;
    tmpQ.setFromUnitVectors(up, d.normalize());
    this.add(geometry, new T.Vector3().addVectors(a, b).multiplyScalar(.5), new T.Vector3(radius, radius, length), color, tmpQ.clone());
  }
  mesh(material) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.color, 3));
    geometry.rotateX(-Math.PI/2); geometry.computeBoundingSphere();
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

function treeMaterials() {
  return {
    trunk: new T.MeshStandardMaterial({vertexColors:true, roughness:.91, metalness:0}),
    leaves: new T.MeshStandardMaterial({vertexColors:true, roughness:.84, metalness:0, side:T.DoubleSide,flatShading:false}),
  };
}

function trunkParts(j, spec, random, height, dense) {
  const bark = new T.Color(spec.trunk), dark = new T.Color(spec.bark);
  const segments = dense ? 5 : 3;
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < segments; i++) {
    const next = new T.Vector3(x + (random()-.5)*.17, y + (random()-.5)*.17, height*(i+1)/segments*.9);
    j.rod(new T.Vector3(x,y,z), next, height*(.042-i*.004), spec === SPECS.birch ? bark : (i%2 ? bark : dark), GEO.trunk);
    x=next.x; y=next.y; z=next.z;
  }
  if(spec===SPECS.birch && dense)for(let i=0;i<7;i++){
    const z=.42+i*.41;
    j.rod(new T.Vector3(0,0,z), new T.Vector3(0,0,z+.06), height*.044*(1-i*.043),dark,GEO.trunk);
  }
  if(dense && spec!==SPECS.birch){
    for(let i=0;i<14;i++){
      const a=i*2.399, start=height*(.01+.23*random()),x=Math.cos(a),y=Math.sin(a);
      j.rod(new T.Vector3(x*.041*height,y*.041*height,start),
        new T.Vector3(x*.037*height,y*.037*height,start+.08*height*random()),.022,bark,GEO.root);
    }
  }
  const roots = dense ? 6 : 4;
  for (let i=0; i<roots; i++) {
    const a = i / roots * Math.PI*2 + random()*.3;
    j.rod(new T.Vector3(0,0,height*.057), new T.Vector3(Math.cos(a)*height*.13,Math.sin(a)*height*.13,-height*.012), height*.022, dark, GEO.root);
  }
  return new T.Vector3(x,y,z);
}

function makePine(spec, seed, high) {
  const random = seeded(seed), j = new Join(), leaf = new Join();
  const h = spec.height*(.88+random()*.24), rings = high?9:7, fans=high?10:8;
  trunkParts(j,spec,random,h,high);
  const batch=(a,b,c)=>{
    for(const v of [a,b,c]){
      leaf.position.push(...v.p);leaf.color.push(...v.c);leaf.normal.push(...v.n);
    }
  };
  // Stagger broad sprays. Each tier overlaps the next, with a lit fold,
  // a dark underside and a scalloped fringe of smaller trailing tips.
  for(let band=0;band<rings;band++){
    const t=band/rings,base=h*(.493+.634*t);
    const r=h*(.261-.22*t);
    for(let i=0;i<fans;i++){
      const a=(i+.16*random())*2*Math.PI/fans+band*1.82;
      const length=r*(.82+.26*random()),drop=h*(.214-.078*t)*(.88+random()*.23);
      const paint=tint(spec.leaves[(i+band)%4],.82+t*.65+random()*.2);
      const tip=(side,reach,dz,lum)=>{
        const theta=a+side*4.65/fans;
        const pos=[Math.cos(theta)*length*reach,Math.sin(theta)*length*reach,base-drop*dz];
        const normal=[Math.cos(theta)*.73,Math.sin(theta)*.73,.67];
        return {p:pos,c:[paint.r*lum,paint.g*lum,paint.b*lum],n:normal};
      };
      const top=tip(0,0,-.04,.65),mid=tip(0,.53,.36,1.07),end=tip(0,1,1,1.25);
      if(high && band<4)j.rod(new T.Vector3(...top.p),new T.Vector3(...mid.p),.048,new T.Color(spec.bark));
      for(const dir of [-1,1]){
        const shoulder=tip(dir*.84,.48,.48,.78);
        const face=(a,b,c)=>dir===1?batch(a,b,c):batch(a,c,b);
        face(top,mid,shoulder);
        let prev=shoulder;
        const count=high?4:2;
        for(let k=0;k<count;k++){
          const f=k/count;
          const outer=tip(dir*(1-.92*f),.76+.25*f+random()*.08,.82+.17*f+random()*.13,1.09);
          const inner=tip(dir*(.72-.82*f),.62+.29*f,.62+.26*f,.91);
          face(mid,outer,prev);face(mid,inner,outer);
          prev=inner;
        }
        face(mid,end,prev);
      }
    }
  }
  return {trunk:j.mesh(treeMaterials().trunk),leaves:leaf.mesh(treeMaterials().leaves)};
}

function makeBroadleaf(spec, seed, high) {
  const random = seeded(seed), j = new Join(), leaf = new Join();
  const h = spec.height * (.87 + random()*.22), levels = high ? 5 : 4, perLevel = high ? 6 : 4;
  trunkParts(j, spec, random, h, high);
  for (let level = 0; level < levels; level++) {
    const u = level / Math.max(1, levels - 1), z = h * (.57 + u*.24);
    const reach = h * (.265 - u*.075);
    for (let k = 0; k < perLevel; k++) {
      const i = level * perLevel + k, a = k / perLevel * Math.PI * 2 + level * .76 + random()*.33;
      const radial = reach * (.72 + random()*.38);
      const end = new T.Vector3(Math.cos(a)*radial, Math.sin(a)*radial, z + h*(random()-.5)*.075);
      if (high) j.rod(new T.Vector3(0,0,h*(.38+level*.075)), end, h*.011, new T.Color(spec.bark));
      const size = h * (.132 + random()*.044) * (1-u*.13);
      const q = new T.Quaternion().setFromEuler(new T.Euler((random()-.5)*.45, (random()-.5)*.45, a));
      leaf.add(high ? GEO.cushion : GEO.cushionLow, end,
        new T.Vector3(size*(1.36+random()*.18),size*(.92+random()*.17),size*(.84+random()*.18)),
        tint(spec.leaves[i%spec.leaves.length], .78 + u*.2 + random()*.2), q);
      if (high && (i % 2 === 0)) {
        const out = end.clone().multiplyScalar(1.1);
        leaf.add(GEO.tip, out, new T.Vector3(h*.075,h*.045,h*.068), tint(spec.leaves[(i+2)%4], 1.08), q);
      }
    }
  }
  return {trunk:j.mesh(treeMaterials().trunk), leaves:leaf.mesh(treeMaterials().leaves)};
}

function makeTree(type, seed, high) {
  const spec = SPECS[type] || SPECS.oak;
  return type === 'pine' ? makePine(spec, seed, high) : makeBroadleaf(spec, seed, high);
}

function addCuttableTree(scene, layoutTree, index, names, ground) {
  const group = new T.Group();
  group.name = 'ForestTree_' + String(index).padStart(3,'0');
  group.position.set(layoutTree.x-96, ground(layoutTree.x,layoutTree.y), layoutTree.y-64);
  group.userData.treeIndex=index;
  group.userData.grove=layoutTree.grove;
  const high = new T.Group(), medium = new T.Group();
  high.name='near'; medium.name='mid';
  const near = makeTree(layoutTree.kind,index*37+13,true), mid = makeTree(layoutTree.kind,index*37+13,false);
  high.add(near.trunk,near.leaves); medium.add(mid.trunk,mid.leaves);
  group.add(high,medium); scene.add(group);
  // Lift the lowest leaves above eye level even on the smallest saplings.
  for(const crown of [near.leaves,mid.leaves]) {
    crown.geometry.computeBoundingBox();
    crown.position.y=Math.max(0,2.68/layoutTree.scale-crown.geometry.boundingBox.min.y);
  }
  group.updateMatrixWorld(true);
  const suffix=String(index).padStart(3,'0');
  const old=names['Tree_'+layoutTree.grove+'_'+suffix];
  if(old) old.visible=false;
  // Only the hive falls with its tree. Roaming swarms stay in world space.
  high.scale.setScalar(layoutTree.scale);medium.scale.setScalar(layoutTree.scale);
  const hive=names['Hive_'+suffix];
  if(hive) group.attach(hive);
  group.userData.near=high; group.userData.mid=medium;
  return group;
}

function addOuterForest(scene, layout, ground, trees) {
  const root=new T.Group(); root.name='ForestInstancedOuter';
  const kinds=['pine','birch','maple','oak'];
  const batches=[];
  for(const kind of kinds) {
    // A single valley-sized bound sends every offscreen spruce to the GPU
    // twice (colour and shadow passes). Split the shared geometry by grove.
    const tiles=new Map();
    layout.trees.forEach((tree,index)=>{
      if(tree.grove||tree.kind!==kind)return;
      const key=Math.floor(tree.x/38)+Math.ceil(layout.width/38)*Math.floor(tree.y/32);
      if(!tiles.has(key))tiles.set(key,[]);
      tiles.get(key).push({tree,index,proxy:trees[index]});
    });
    if(!tiles.size)continue;
    const base=makeTree(kind,276,false);
    base.leaves.geometry.computeBoundingBox();
    for(const set of tiles.values()){
      const trunk=new T.InstancedMesh(base.trunk.geometry,base.trunk.material,set.length);
      const leaves=new T.InstancedMesh(base.leaves.geometry,base.leaves.material,set.length);
      trunk.castShadow=leaves.castShadow=trunk.receiveShadow=leaves.receiveShadow=true;
      const leafLift=Math.max(0,2.55-base.leaves.geometry.boundingBox.min.y);
      for(let i=0;i<set.length;i++){
        const {tree,index,proxy}=set[i],random=seeded(index*991+tree.x*17),s=tree.scale;
        // Empty scene proxy: gameplay mutates this, sync copies it to the instance.
        proxy.position.set(tree.x-96,ground(tree.x,tree.y)-.06,tree.y-64);
        proxy.rotation.y=random()*6.28;
        proxy.scale.set(s,s*(.88+random()*.30),s);
        proxy.userData.treeIndex=index;
        proxy.userData.grove=tree.grove;
        proxy.userData.instanced=true;
        tmpQ.setFromAxisAngle(new T.Vector3(0,1,0),proxy.rotation.y);
        tmpM.compose(proxy.position,tmpQ,proxy.scale);
        trunk.setMatrixAt(i,tmpM);
        tmpM.elements[13]+=leafLift*s;
        leaves.setMatrixAt(i,tmpM);
        leaves.setColorAt(i,new T.Color(1.12,1,.81).multiplyScalar(.74+random()*.53));
      }
      root.add(trunk,leaves); batches.push({set,trunk,leaves,leafLift});
    }
  }
  scene.add(root);
  const hidden=new T.Matrix4().makeScale(0,0,0), leafOffset=new T.Matrix4();
  function sync() {
    for(const {set,trunk,leaves,leafLift} of batches) {
      for(let i=0;i<set.length;i++) {
        const proxy=set[i].proxy;
        proxy.updateMatrixWorld(true);
        if(!proxy.visible) { trunk.setMatrixAt(i,hidden); leaves.setMatrixAt(i,hidden); continue; }
        trunk.setMatrixAt(i,proxy.matrixWorld);
        leafOffset.makeTranslation(0,leafLift,0);
        tmpM.multiplyMatrices(proxy.matrixWorld,leafOffset);
        leaves.setMatrixAt(i,tmpM);
      }
      trunk.instanceMatrix.needsUpdate=true; leaves.instanceMatrix.needsUpdate=true;
    }
  }
  return {root,sync};
}

export function plantForest(scene,layout,names,ground) {
  // The GLB woodland is retained for gameplay references but visually replaced.
  for(const [name,object] of Object.entries(names)) {
    if(name.startsWith('Tree_') || name.startsWith('Grove_') || name==='Understory') object.visible=false;
  }
  scene.updateMatrixWorld(true);
  const trees=layout.trees.map((tree,index)=>{
    if(tree.grove) return addCuttableTree(scene,tree,index,names,ground);
    const proxy=new T.Group();
    proxy.name='ForestTree_'+String(index).padStart(3,'0');
    scene.add(proxy);
    return proxy;
  });
  const exterior=addOuterForest(scene,layout,ground,trees);
  const cameraPos=new T.Vector3();
  function update(state,cam,time=0) {
    if(!cam) return;
    cam.getWorldPosition(cameraPos);
    for(const group of trees) {
      const distance=group.position.distanceTo(cameraPos);
      group.visible=distance<155;
      if(group.userData.near) group.userData.near.visible=distance<24;
      if(group.userData.mid) group.userData.mid.visible=distance>=24 && distance<125;
      // A tiny sway is only for standing trees. Callers can override rotation for felling.
      const tree=state?.trees?.[group.userData.treeIndex];
      if(!tree?.cut && distance<75) group.rotation.z=Math.sin(time*.85+group.userData.treeIndex)*.007;
    }

  }
  return {trees,update,sync:exterior.sync};
}

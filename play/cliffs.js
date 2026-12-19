import * as T from './vendor/three.module.min.js';

// The renderer and the collision hulls use the same seeded rock instances.
const fract = x => x - Math.floor(x);
const hash = (x, y, z = 0) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);


// Bevelled, sheared strata. Stations around each ring are shared across
// elevations so the same fractures travel up the full height of a face.
function sandstone(seed, slab, mobile) {
  const points=[],colors=[],indices=[];
  const count=mobile?9:13, c=new T.Color();
  const rings=slab?
    [[-.95,.62],[-.69,.92],[-.24,1],[.34,.93],[.79,.82],[.96,.66],[1,.12]]:
    [[-.88,.81],[-.42,1.02],[.03,1],[.39,.91],[.79,.8],[.94,.68],[1,.37],[1.03,.07]];
  const random=(i,j)=>hash(seed,i,j)-.5;
  for(const [k,[e,r]] of rings.entries()){
    for(let i=0;i<count;i++){
      const a=(i+.32*random(i,1))*Math.PI*2/count;
      const sharp=x=>Math.sign(x)*Math.pow(Math.abs(x),.7);
      const radius=r*(1+.24*random(i,2)+.095*random(i,k+8));
      const y=e+.125*random(i,3)+.067*random(i,19+k);
      const x=radius*sharp(Math.cos(a))+.22*y;
      const z=radius*sharp(Math.sin(a))-.12*y+.058*Math.cos(e*7+seed);
      points.push(x,y,z);
      const light=Math.max(0,(y+.17)/1.2);
      c.set(0x9f4f32).lerp(new T.Color(0xea9662),Math.min(1,.1+light*1.05));
      if(e>.77)c.lerp(new T.Color(0xffc788),.37);
      c.multiplyScalar(1+.21*random(i,12)+.12*random(i,k+20));
      colors.push(c.r,c.g,c.b);
      if(k>0){
        const u=k*count+i, v=k*count+(i+1)%count;
        indices.push(u-count,u,v,v,v-count,u-count);
      }
    }
  }
  const last=(rings.length-1)*count;
  for(let i=1;i<count-1;i++)indices.push(last,last+i+1,last+i);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

function rockMaterial(grain){
  const m=new T.MeshLambertMaterial({vertexColors:true});
  m.customProgramCacheKey=()=> 'sandstone';
  m.onBeforeCompile=s=>{
    s.uniforms.grain={value:grain};
    const vary='varying vec3 cliff;\n';
    s.vertexShader=vary+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncliff=(instanceMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader=vary+'uniform sampler2D grain;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 plane=vec2(cliff.x+.73*cliff.z,cliff.y+.22*cliff.x-.13*cliff.z);
        vec4 swale=texture2D(grain,plane*.041);
        vec4 wash=texture2D(grain,plane*vec2(.065,.193)+swale.rg*.21);
        vec4 fleck=texture2D(grain,plane*.36+cliff.xz*.084);
        float line=wash.r+.57*swale.r+.06*wash.g;
        float fault=1.-smoothstep(.001,.018,abs(line-.78));
        float scratch=smoothstep(.52,.72,swale.g)*fault;
        float value=1.+.58*(swale.r-.5)+.38*(wash.g-.5)+.34*(fleck.g-.5)
          +.12*(fleck.b-.5)-.41*scratch+.14*smoothstep(.79,.805,line);
        diffuseColor.rgb*=value*mix(vec3(.80,.64,.59),vec3(1.1,1.06,1.),smoothstep(.28,.65,swale.g));
        diffuseColor.rgb*=.62+.38*smoothstep(-.1,2.3,cliff.y);
      `).replace('#include <normal_fragment_maps>',`
        vec3 face=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        normal=normalize(mix(normal,face,.4)+vec3(.024*(wash.g-.5),.12*(fleck.g-.5),.03*(swale.b-.5)));
      `);
  };
  return m;
}

// Compute the same exclusion mask on touch and desktop. A trunk is buried if
// a cliff face rises through its centre or its outer bark above ground level.
// Keep authored IDs stable: the hives and the cutting animation use them.
export function buriedTrees(layout, ground) {
  const buried=new Set();
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  const box=new T.Box3(), local=new T.Matrix4(), hits=[];
  const probe=new T.Mesh();
  for(const mobile of [false,true]){
    const rocks=new T.Group();
    cliffs(rocks,null,mobile);
    for(const wall of rocks.children){
      probe.geometry=wall.geometry;
      probe.geometry.computeBoundingBox();
      for(let i=0;i<wall.count;i++){
        wall.getMatrixAt(i,local);
        probe.matrixWorld.copy(local);
        box.copy(probe.geometry.boundingBox).applyMatrix4(local);
        layout.trees.forEach(({x,y,scale},id)=>{
          x-=96;y-=64;
          const r=scale*.41;
          if(x<box.min.x-r||x>box.max.x+r||y<box.min.z-r||y>box.max.z+r||buried.has(id))return;
          ray.far=50-ground(x+96,y+64)-.21;
          for(const [u,v] of [[0,0],[r,0],[-r,0],[0,r],[0,-r]]){
            ray.ray.origin.set(x+u,50,y+v);
            hits.length=0;
            probe.raycast(ray,hits);
            if(hits.length){buried.add(id);break}
          }
        });
      }
    }
  }
  return buried;
}

export function cliffs(scene,grain,mobile) {
  const hard = [], soft = [], ledges = [];
  const object = new T.Object3D(), color = new T.Color();
  const push = (bucket, x, y, h, sx, sz, turn, tone) => bucket.push({ x, y, h, sx, sz, turn, tone });
  // Same perimeter placement as the old cliffs. Nothing is added across roads.
  for (let i = 0; i < 68; i++) {
    const north = i < 23;
    const x = north ? i * 9 : i < 36 ? -6 : i < 50 ? 198 : (i - 50) * 12;
    const y = north ? -4 : i < 36 ? (i - 23) * 10 : i < 50 ? (i - 36) * 10 : 135;
    const r = hash(i, 2), h = 9 + 15 * r + 5 * Math.sin(i * .58);
    push(hard, x, y, h * .31, 7 + 6 * hash(i, 3), 7 + 7 * hash(i, 4), hash(i, 5) * 6.28, .78 + hash(i, 6) * .32);
    push(soft, x + (hash(i, 7) - .5) * 11, y + (hash(i, 8) - .5) * 9, h * .17, 4 + 5 * hash(i, 9), 4 + 5 * hash(i, 10), hash(i, 11) * 6.28, .9 + hash(i, 12) * .28);
    for (let layer = 0; layer < 2; layer++) push(ledges, x + (hash(i, 14 + layer) - .5) * 5, y + (hash(i, 16 + layer) - .5) * 4, h * (.27 + layer * .24), 6 + hash(i, 18 + layer) * 4, 6 + hash(i, 20 + layer) * 4, hash(i, 22 + layer) * 6.28, .72 + hash(i, 24 + layer) * .32);
  }
  // Existing interior cluster locations only. These frame spaces without closing paths.
  for (const [x, y] of [[17,77],[70,9],[61,87],[88,10],[99,17],[114,26],[123,38],[182,29],[69,115],[98,114],[116,85],[32,112],[57,109],[6,56]]) {
    for (let j = 0; j < 4; j++) {
      const a = hash(x, y, j) * 6.28, d = 1.3 + hash(y, x, j) * 3.4, h = 1 + hash(j, x, y) * 3;
      push(soft, x + Math.cos(a) * d, y + Math.sin(a) * d, h * .40, 1.0 + hash(j, y) * 1.9, 1.2 + hash(x, j) * 1.8, a, .85 + hash(y, j) * .28);
      if (j < 2) push(ledges, x + Math.cos(a) * (d + .7), y + Math.sin(a) * (d + .7), h * .32, 1.5 + hash(j, 8) * 1.5, 1.2 + hash(j, 9) * 1.2, a, .84);
    }
  }
  const m=rockMaterial(grain);
  function paint(items,geometry,name,flat){
    const mesh=new T.InstancedMesh(geometry,m,items.length);
    mesh.name=name;
    for(const [i,r] of items.entries()){
      object.position.set(r.x-96,r.h,r.y-64);
      object.rotation.set((hash(i,r.x)-.5)*.16,r.turn,(hash(r.y,i)-.5)*.16);
      const dy=flat ? Math.min(1.6,r.h*.35) : r.h*(name==='Canyon_HardFaces'?2.25:1.42);
      object.scale.set(r.sx,dy,r.sz);object.updateMatrix();
      // The relief of the east rim must stop behind the storefronts.
      // Compress along world X about the existing anchor, never move a shop.
      if(r.x>191 && r.y>30 && r.y<117){
        const m=object.matrix.elements;
        const reach=1.42*(Math.abs(m[0])+Math.abs(m[4])+Math.abs(m[8]));
        const k=Math.min(1,(r.x-187.7)/reach);
        m[0]*=k;m[4]*=k;m[8]*=k;
      }
      // Fit the west-bank outcrop to its dry shelf. The flat ledges need
      // buried bases here, since the bank falls away by over a metre.
      if(r.x>112&&r.x<124&&r.y>80&&r.y<90){
        const v=object.matrix.elements;
        v[12]=116-96-3.52+(r.x-116)*.28;
        v[0]*=.59;v[4]*=.59;v[8]*=.59;
        if(flat)v[13]=dy*.55;
      }
      mesh.setMatrixAt(i,object.matrix);
      mesh.setColorAt(i,color.setScalar(r.tone));
    }
    mesh.castShadow=!flat||!mobile;
    mesh.receiveShadow=true;
    mesh.computeBoundingSphere();scene.add(mesh);
  }
  paint(hard,sandstone(71,false,mobile),'Canyon_HardFaces');
  paint(soft,sandstone(181,true,mobile),'Canyon_SoftShoulders');
  paint(ledges,sandstone(106,true,mobile),'Canyon_Strata',true);
}

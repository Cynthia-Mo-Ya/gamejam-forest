import {foothillRise,caveWest,caveEast} from './north-cave.js';
import {effects} from './gpu/effects.js';
import {sceneInstances} from './editor/layout.js';
import {elevation} from './mountain.js';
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
  if(effects&&grain)return effects.sandstone(m,grain);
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

// Verify the authored positions against both actual meshes. Never hide a
// harvest target to compensate for an intersection with the canyon.
export function buriedTrees(layout, ground) {
  const buried=new Set();
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  const box=new T.Box3(), local=new T.Matrix4(), hits=[];
  const probe=new T.Mesh();
  for(const mobile of [false,true]){
    const rocks=new T.Group();
    cliffs(rocks,null,mobile,layout);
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
          const base=ground(x+96,y+64);
          ray.far=50-.21;
          for(const [u,v] of [[0,0],[r,0],[-r,0],[0,r],[0,-r]]){
            ray.ray.origin.set(x+u,base+50,y+v);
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

// The collision mesh and both render tiers share one deterministic set of
// anchors. Keep room around all harvest targets, curved lanes and shop paths.
const placements=new WeakMap();
function rockPlacement(layout) {
  if(placements.has(layout)) return placements.get(layout);
  const {width,height,nodes={}}=layout;
  const trees=layout.originalTrees??layout.trees??[];
  const hard=[],soft=[],ledges=[],lanes=[];
  function lane([x,y],[u,v],radius) {
    const dx=u-x, dy=v-y;
    lanes.push({x,y,dx,dy,inv:1/(dx*dx+dy*dy||1),radius});
  }
  for(const edge of Object.values(layout.edges)) {
    for(let j=1;j<edge.path.length;j++) lane(edge.path[j-1],edge.path[j],edge.width/2);
  }
  for(const [i,key] of [...'LVYIZ'].entries()) {
    const shop=nodes[key],pad=nodes[String(i+1)];
    if(shop&&pad)lane([pad.x,pad.y],[shop.x,shop.y],10);
  }
  for(const [x,y,u,v] of Object.values(layout.buildings_minxy_maxxy||{}))
    lane([x,(y+v)/2],[u,(y+v)/2],(v-y)/2+2);
  if(nodes.T)lane([nodes.T.x,nodes.T.y],[nodes.T.x,nodes.T.y],14);
  function push(bucket,x,y,h,sx,sz,turn,tone) {
    const clearance=1.38*Math.max(sx,sz)+1.22;
    for(const s of lanes) {
      const u=x-s.x,v=y-s.y, f=Math.min(1,Math.max(0,(u*s.dx+v*s.dy)*s.inv));
      if((u-f*s.dx)**2+(v-f*s.dy)**2<(clearance+s.radius)**2) return;
    }
    for(const tree of trees) {
      if((tree.x-x)**2+(tree.y-y)**2<clearance**2) return;
    }
    bucket.push({x,y,h,sx,sz,turn,tone});
  }
  const rim=[];
  for(let x=-12;x<width+18;x+=10)rim.push([x,-15],[x,height+15]);
  for(let y=0;y<height+8;y+=10)rim.push([-15,y],[width+15,y]);
  for (let i = 0; i < rim.length; i++) {
    const [x,y]=rim[i];
    const r = hash(i, 2), h = 9 + 15 * r + 5 * Math.sin(i * .58);
    push(hard, x, y, h * .31, 7 + 6 * hash(i, 3), 7 + 7 * hash(i, 4), hash(i, 5) * 6.28, .78 + hash(i, 6) * .32);
    push(soft, x + (hash(i, 7) - .5) * 11, y + (hash(i, 8) - .5) * 9, h * .17, 4 + 5 * hash(i, 9), 4 + 5 * hash(i, 10), hash(i, 11) * 6.28, .9 + hash(i, 12) * .28);
    for (let layer = 0; layer < 2; layer++) push(ledges, x + (hash(i, 14 + layer) - .5) * 5, y + (hash(i, 16 + layer) - .5) * 4, h * (.27 + layer * .24), 6 + hash(i, 18 + layer) * 4, 6 + hash(i, 20 + layer) * 4, hash(i, 22 + layer) * 6.28, .72 + hash(i, 24 + layer) * .32);
  }
  // Clear harvest approaches and the compact new mountain's road approaches.
  for (const [x, y] of [[17,77],[70,9],[61,87],[88,10],[99,17],[114,26],[123,38],[198,11],[220,72],[240,92],[240,108],[276,114],[276,82],[276,38],[312,60],[312,102],[330,137],[348,102],[348,54]]) {
    for (let j = 0; j < 4; j++) {
      const a = hash(x, y, j) * 6.28, d = 1.3 + hash(y, x, j) * 3.4, h = 1 + hash(j, x, y) * 3;
      push(soft, x + Math.cos(a) * d, y + Math.sin(a) * d, h * .40, 1.0 + hash(j, y) * 1.9, 1.2 + hash(x, j) * 1.8, a, .85 + hash(y, j) * .28);
      if (j < 2) push(ledges, x + Math.cos(a) * (d + .7), y + Math.sin(a) * (d + .7), h * .32, 1.5 + hash(j, 8) * 1.5, 1.2 + hash(j, 9) * 1.2, a, .84);
    }
  }
  // Seat the exposed sandstone on the uphill side of the switchbacks.
  // A shared placement pass keeps the rock collision outlines and LODs aligned.
  if(nodes.F){
    // The terrain is intentionally compact on the 378 x 176 map.  These
    // columns frame the new bends without growing into a tall old-map canyon.
    for(const [x,y0,y1] of [[226,50,69],[253,82,121],[286,18,66],[326,43,148],[365,54,158]]){
      for(let y=y0;y<y1;y+=7){
        const u=x+4*hash(x,y,7),v=y+3*hash(x,y,8),r=hash(x,y,5);
        const sx=3.8+2.7*r,sz=4.2+3.2*hash(x,y,9),h=2+3.2*r;
        push(hard,u,v,h,sx,sz,.42*hash(x,y,3),.86+.19*r);
        push(soft,u-3.5,v+3,1.25+r,3.1,4.3,.27,.87+.12*r);
      }
    }
  }
  const result={hard,soft,ledges};
  placements.set(layout,result);
  return result;
}

// Continue the actual ground up to the offset cliff bases. Match the
// nonuniform boundary grid exactly, including the mobile riverbank. This
// skirt is entirely outside the walkable rectangle and has no collision.
function foothills(terrain) {
  const {attributes,parameters}=terrain.geometry;
  const {position:p,color,normal}=attributes;
  const {width,height,widthSegments:w,heightSegments:h}=parameters;
  const row=w+1, edge=[];
  // The phone terrain has metre-wide cells here. Subdivide just the
  // flat north seam so the cave slope matches the shared physics mesh.
  for(let i=0;i<w;i++){
    edge.push(i);
    const x=p.getX(i)+96;
    if(x>=caveWest && x<caveEast && p.getX(i+1)-p.getX(i)>.5)edge.push(i+.5);
  }
  for(let j=0;j<h;j++)edge.push(j*row+w);
  for(let i=w;i>0;i--)edge.push(h*row+i);
  for(let j=h;j>0;j--)edge.push(j*row);
  const vertices=[],colors=[],indices=[],c=new T.Color(),soil=new T.Color('#9c5c3c');
  for(const [i,sample] of edge.entries()) {
    const k=Math.floor(sample);
    const x=p.getX(k)+(sample-k),y=p.getY(k),z=p.getZ(k);
    const dx=2*(x-p.getX(0))/width-1,dz=2*(z-p.getZ(0))/height-1;
    const rise=foothillRise(x,z);
    vertices.push(x,y,z, x+dx*4,y+.82*rise,z+dz*4, x+dx*22,y+7*rise,z+dz*22);
    c.fromBufferAttribute(color,k).toArray(colors,9*i);
    c.lerp(soil,.72).multiplyScalar(.78).toArray(colors,9*i+3);
    c.lerp(soil,.75).toArray(colors,9*i+6);
    const a=3*i,b=3*((i+1)%edge.length);
    indices.push(a,b,a+1,b,b+1,a+1,a+1,b+1,a+2,b+1,b+2,a+2);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setAttribute('trail',new T.BufferAttribute(new Float32Array(6*edge.length).fill(5),2));
  geo.setIndex(indices);geo.computeVertexNormals();
  edge.forEach((k,i)=>geo.attributes.normal.copyAt(3*i,normal,Math.floor(k)));
  const mesh=new T.Mesh(geo,terrain.material);
  mesh.name='Canyon_Foothills';
  mesh.receiveShadow=true;
  return mesh;
}

export function cliffs(scene,grain,mobile,layout,terrain) {
  const {hard,soft,ledges}=rockPlacement(layout);
  const object=new T.Object3D(), color=new T.Color();
  const m=rockMaterial(grain),batches=[];
  function paint(items,geometry,name,flat){
    const instances=items.flatMap((rock,i)=>{
      const id='rock-'+name.slice(7)+'-'+String(i).padStart(3,'0');
      const edits=layout.sceneDraft?sceneInstances(layout.sceneDraft,id):[{}];
      return edits.map(edit=>({rock,i,...edit}));
    });
    const mesh=new T.InstancedMesh(geometry,m,instances.length);
    const pivot=new T.Object3D();
    mesh.name=name;
    for(const [slot,{rock:r,i,pose,paint}] of instances.entries()){
      object.position.set(r.x-96,r.h,r.y-64);
      object.rotation.set((hash(i,r.x)-.5)*.16,r.turn,(hash(r.y,i)-.5)*.16);
      const dy=flat ? Math.min(1.6,r.h*.35) : r.h*(name==='Canyon_HardFaces'?2.25:1.42);
      object.scale.set(r.sx,dy,r.sz);object.updateMatrix();
      // Isolated slabs in the valley have no underlying cliff to support
      // them. Seat the base in the soil, including the new freight corridor.
      if(flat && r.x>0 && r.x<layout.width && r.y>0 && r.y<layout.height) {
        object.matrix.elements[13]=dy*.55;
      }
      object.matrix.elements[13]+=elevation(r.x,r.y);
      if(pose){
        // Use the same ground pivot as the editor proxies. Collision hulls
        // and jump surfaces both derive from this exact instance matrix.
        object.matrix.elements[12]=object.matrix.elements[14]=0;
        object.matrix.elements[13]-=elevation(r.x,r.y);
        pivot.position.fromArray(pose.p);
        pivot.rotation.set(...pose.r.map(T.MathUtils.degToRad));
        pivot.scale.fromArray(pose.s.map(v=>Math.min(4,Math.max(.25,v))));
        pivot.updateMatrix();
        object.matrix.premultiply(pivot.matrix);
      }
      mesh.setMatrixAt(slot,object.matrix);
      color.setScalar(r.tone);
      if(paint?.all)color.lerp(new T.Color(paint.all.tint).multiplyScalar(2.4),paint.all.mix/100);
      mesh.setColorAt(slot,color);
    }
    mesh.castShadow=!flat||!mobile;
    mesh.receiveShadow=true;
    mesh.computeBoundingSphere();scene.add(mesh);batches.push(mesh);
  }
  paint(hard,sandstone(71,false,mobile),'Canyon_HardFaces');
  paint(soft,sandstone(181,true,mobile),'Canyon_SoftShoulders');
  paint(ledges,sandstone(106,true,mobile),'Canyon_Strata',true);
  if(terrain)scene.add(foothills(terrain));
  return batches;
}

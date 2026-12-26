import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {GLTFLoader} from '../play/vendor/GLTFLoader.js';
import {riverX,waterLevel,crossings} from '../packages/gameplay/travel.ts';
import layout from '../design/layout.json' with {type:'json'};

const {abs,max}=Math;
const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);

// The GLB combines all the old ellipsoids, water and whitecaps into one mesh.
// Weld just the exposed peaks to recover each original stone's x/z and height.
function riverStones(model,layout){
  if(!model)return [];
  const {index,attributes:{position:p}}=model.geometry;
  const peaks=new Map(),other=new Set(),stones=[];
  const key=i=>Math.round(p.getX(i)*10000)+','+Math.round(p.getZ(i)*10000);
  for(let j=0;j<index.count;j+=3){
    const tri=[index.getX(j),index.getX(j+1),index.getX(j+2)];
    const top=max(...tri.map(i=>p.getY(i)));
    if(top+model.position.y<waterLevel+.06)continue;
    for(const i of tri){
      if(p.getY(i)<top-.0001)other.add(key(i));
      else peaks.set(key(i),i);
    }
  }
  const rand=rng(131),offset=rng(885);
  const spans=Object.values(crossings(layout));
  for(const [id,i] of peaks){
    if(other.has(id))continue;
    let x=p.getX(i)+model.position.x+96,y=p.getZ(i)+model.position.z+64;
    const top=p.getY(i)+model.position.y;
    const radius=(top+.73)/.43;
    const angle=(rand()-.5)*2.8;
    // Move old source stones clear of every bridge mouth.  The GLB still
    // contains the former ford row, but no crossing is a ford any longer.
    for(const span of spans){
      const clearance=span.halfWidth+radius+.55;
      if(abs(y-span.y)>=clearance)continue;
      const ny=span.y+(Math.sign(y-span.y)||1)*(clearance+offset()*2.1);
      if(layout)x+=riverX(layout,ny)-riverX(layout,y);
      y=ny;
    }
    stones.push({x,y,angle,rx:radius,rz:radius*(.57+.28*rand()),top});
  }
  return stones;
}

// Extract once when the scene changes. Rooms never need to parse the GLB.
export async function extractStones(){
  const buf=await readFile(new URL('../scene/valley.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'');
  return riverStones(scene.getObjectByName('River_Water'),layout);
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const rows=(await extractStones()).map(stone=>'  '+JSON.stringify(stone));
  await writeFile(new URL('../design/river-stones.json',import.meta.url),'[\n'+rows.join(',\n')+'\n]\n');
}

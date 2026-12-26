import * as T from '../../vendor/three.module.min.js';
import {broadCrown} from './broadleaf.ts';
import {treeMaterials} from './needles.ts';
import {seeded,rootDepth} from '../../../packages/gameplay/trunk-frame.ts';

export interface TreeShape {height:number;radius:number;bark:string;leaves:string[]}
type Ring=[T.Vector3,number,number];

const specs = {
  pine:  {height:9.65, radius:.36, bark:'#985730', leaves:['#477f3e','#5e923c','#729d39','#428347']},
  birch: {height:7.7,  radius:.26, bark:'#efdfbd', leaves:['#69982c','#82a943','#aac149','#5c9130']},
  maple: {height:8.5,  radius:.32, bark:'#995332', leaves:['#bd4820','#eb7121','#ee9e2f','#be351c']},
  oak:   {height:8.1,  radius:.32, bark:'#985732', leaves:['#466d2c','#64892d','#8ea13b','#427236']},
};
export type Kind=keyof typeof specs;
export function treeKind(name?:string):Kind{
  if(!name||!Object.hasOwn(specs,name))throw Error('没有对应的树木模型 '+name);
  return name as Kind;
}
const {cos,sin,PI} = Math;
const up = new T.Vector3(0,1,0);
function radial(angle:number,r:number,y:number) { return new T.Vector3(r*cos(angle),y,r*sin(angle)); }

export class TreeSurface {
  vertices:number[] = []; normals:number[] = []; colors:number[] = []; uv:number[] = []; indices:number[] = [];
  point(p:T.Vector3,n:T.Vector3,c:T.Color,f:number,u:number,v:number) {
    this.vertices.push(p.x,p.y,p.z); this.normals.push(n.x,n.y,n.z);
    this.colors.push(c.r*f,c.g*f,c.b*f); this.uv.push(u,v);
  }
  strip(offset:number,length:number) {
    for (let i=offset;i<offset+length-1;i++) this.indices.push(i,i+length,i+1, i+1,i+length,i+1+length);
  }
  geometry() {
    const geo=new T.BufferGeometry();
    for(const [key,values,size] of [['position',this.vertices,3],['normal',this.normals,3],['color',this.colors,3],['uv',this.uv,2]] as const)
      geo.setAttribute(key,new T.Float32BufferAttribute(values,size));
    geo.setIndex(this.indices); geo.computeBoundingBox(); geo.computeBoundingSphere();
    return geo;
  }
}

// Continuous tapered rings, flared at the soil, with bark flowing up the grain.
function limb(mesh:TreeSurface,rings:Ring[],color:T.Color,sides:number) {
  const axis=rings.at(-1)![0].clone().sub(rings[0][0]).normalize();
  const q=new T.Quaternion().setFromUnitVectors(up,axis);
  for(let j=0;j<rings.length;j++) {
    const [center,radius,shade]=rings[j], offset=mesh.vertices.length/3;
    for(let i=0;i<=sides;i++) {
      const a=i*PI*2/sides;
      const n=radial(a,1,0).applyQuaternion(q);
      const p=center.clone().addScaledVector(n,radius*(1+.062*cos(5*a)));
      mesh.point(p,n,color,shade*(.94+sin(a*3)*.11),i/sides,center.distanceTo(rings[0][0])*.38);
    }
    if(j) mesh.strip(offset-sides-1,sides+1);
  }
}

export function trunk(kind:Kind,distant=false) {
  const spec=specs[kind], h=spec.height, r=spec.radius, wood=new T.Color(spec.bark);
  const mesh=new TreeSurface(), rand=seeded(371);
  const top=kind==='pine' ? h*.916:h*.84;
  const base:Ring=[radial(0,0,-rootDepth),r*1.62,.24], waist:Ring=[radial(0,0,.76),r,.91];
  const stem:Ring=[radial(0,.05,3.1),r*.81,.89], tip:Ring=[radial(0,0,top),.031,.41];
  limb(mesh,[base,[radial(0,0,.14),r*1.29,.57],waist,stem,[radial(2,.1,top*.61),r*.57,.65],tip],wood,distant?7:13);
  const stemIndexCount=mesh.indices.length;
  for(let j=0;j<6;j++) {
    const a=j*PI/3+rand()*.43;
    const start:Ring=[radial(a,.04,.36+rand()*.095),r*.45,.72];
    const end:Ring=[radial(a+.19,.78+rand()*.28,-.19),.035,.32];
    if(distant)limb(mesh,[start,end],wood,3);
    else limb(mesh,[start,[radial(a,r*1.36,.087),r*.4,.58],end],wood,5);
  }
  const pine=kind==='pine', limbs=pine?10:7;
  for(let j=0;j<limbs;j++) {
    const a=j*2.4, y=2.92+j*(top-3.65)/limbs;
    const end=radial(a+.14,pine ? .41+rand()*.44:1.31+rand()*.55,y+(pine?rand()*.48:1.59));
    const fork=radial(a,pine?.41:.68,y+(pine?.09:.53));
    const start:Ring=[radial(0,0,y),r*(pine?.21:.44),.72];
    if(distant){
      limb(mesh,[start,[end,.019,.63]],wood,3);
      continue;
    }
    limb(mesh,[start,[fork,r*(pine?.11:.29),.74],[end,.019,.63]],wood,5);
    if(!pine) {
      limb(mesh,[[fork,r*.19,.65],[radial(a-.46,1.52,y+1.48),.016,.51]],wood,4);
    }
  }
  const geometry=mesh.geometry();
  geometry.userData.stemIndexCount=stemIndexCount;
  return geometry;
}

// Curved spruce boughs. Fold the sides down either side of each main shoot,
// sweep tips up slightly, and keep clear air between consecutive whorls.
function spruce(spec:TreeShape,mobile:boolean,distant:boolean){
  const mesh=new TreeSurface(), rand=seeded(641);
  function bough(a:number,base:number,offset:number,reach:number,drop:number,width:number,roll:number,shade:number,color:T.Color,rows=5){
    const dir=radial(a,1,0),side=radial(a+PI*.5,1,0);
    const twist=(rand()-.5)*.48, curve=rand()*.22-.12;
    // Fixed at startup. Keep every shoot and its full painted outline on touch.
    const cols=mobile||distant?3:5;
    if(distant)rows=3;
    else if(mobile)rows=Math.min(4,rows);
    for(let j=0;j<rows;j++){
      const t=j/(rows-1), start=mesh.vertices.length/3;
      const ridge=base+drop*t+width*(.094*cos(t*PI*2+.22)-.21*t+.165*t**6);
      for(let k=0;k<cols;k++){
        const u=k/(cols-1),v=2*u-1, arch=Math.abs(v);
        const swing=roll+twist*t;
        const p=dir.clone().multiplyScalar(offset+t*reach+width*.11*arch);
        p.addScaledVector(side,width*(v*(1-.39*t*t)+curve*t*t));
        p.y=ridge+width*(swing*v-(.76-.26*t*t)*arch+.06*sin(t*11+u*11));
        const n=dir.clone().multiplyScalar(.51+.31*t).addScaledVector(side,.54*v-swing);
        n.y=.79-.32*arch+.13*t;n.normalize();
        mesh.point(p,n,color,shade*(.19+1.02*t)*(1+.19*arch),u,t);
      }
      if(j)mesh.strip(start-cols,cols);
    }
  }
  for(let i=0;i<8;i++){
    const level=i/7, count=Math.round(7.4-3.55*level);
    for(let j=0;j<count;j++){
      const a=i*2.38+(j+.44*rand())*PI*2/count;
      const y=4.1+level*5.06+.43*(rand()-.5);
      const reach=(2.78-level*2.15)*(.85+.29*rand());
      const width=(1.15-level*.75)*(.91+rand()*.25);
      const drop=-1.18+.77*level+.43*(rand()-.5);
      const r=rand(), color=new T.Color(spec.leaves[Math.floor(r*4)]);
      const shade=(.98+.32*level)*(.95+.3*rand()),roll=(rand()-.5)*.55;
      bough(a,y,-.03,reach,drop,width,roll,shade,color);
      if((i+j)%3===0){
        const side=rand()<.5?-1:1;
        bough(a+.44*side,y+.33+drop*.21,reach*.19,reach*.63,drop*.83,width*.61,roll-side*.13,shade*.94,color,3);
      }
    }
  }
  for(let i=0;i<5;i++){
    bough(i*PI*.4,8.14,0,.24,1.89-i*.07,.38,.12,1.24,new T.Color(0x65963b),3);
  }
  return mesh.geometry();
}

export function crown(kind:Kind,mobile:boolean,distant=false){
  return kind==='pine' ? spruce(specs.pine,mobile,distant) : broadCrown(kind,specs[kind],new TreeSurface(),seeded,distant);
}

// A few story trees are individual meshes rather than instances. Keeping
// their source here makes their bark, bough spacing and needle cards exactly
// match the forest around them.
export function forestPineParts(mobile=false){
  const materials=treeMaterials();
  return {
    wood:trunk('pine'),
    foliage:crown('pine',mobile),
    woodMaterial:materials.wood,
    foliageMaterial:materials.leaves.pine,
  };
}

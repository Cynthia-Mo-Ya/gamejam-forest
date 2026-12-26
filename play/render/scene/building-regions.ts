// The existing town meshes batch many wooden panels into a single draw call.
// Resolve a panel's painted area from its source pigment and local centre.
interface Position {
  count:number;
  getX(i:number):number;
  getY(i:number):number;
  getZ(i:number):number;
}
interface Mesh {
  name:string;
  parent:{name:string};
  position:{x:number;z:number};
  geometry:{attributes:{position:Position;uv:Position;color?:unknown}};
}
interface Color {r:number;g:number;b:number;getHex():number}
interface Center {x:number;y:number;z:number}
type Pigment = number | undefined;
export type Region = (vertex:number, color:Color) => string;

const cream=0xffe5ad, oak=0x86502e, edge=0x623824, iron=0x433831, brass=0xeead54;
const shops: Record<string, [number,number,number]> = {
  // Source siding, shutter trim and roofing.
  tools:[0xb28c64,0x6d4736,0x634b41],
  pets:[0xb59a7b,0x506156,0x605249],
  denim:[0x899795,0x354752,0x4b5458],
  prize:[0xb0977c,0x514037,0x4a4e48],
};
const pigments=[
  cream,oak,edge,iron,brass,0xffffff,0xffc041,0xffbd45,0x6a3e2a,0xd9593d,0xa84d3c,0xd99652,
  0xb3422b,0xd5894b,0xffb86c,0xdb995d,0xb26f3a,0xa93c22,0xaa402b,0x9e3821,0xd96a40,
  0x244637,0x4c8461,0x254737,0xb75b36,0xa24c2e,0x944226,0x5e3b32,0xe2b47c,0x512f24,
  0xe4d6bc,0xcda981,0xbc9976,0xe7ae69,0x954f34,0x9f5132,0xe59663,0x87654f,0x9a805f,
  0x47653b,0x718941,0x246338,0xd5c39e,0x5e726a,0x3f504d,0x424947,0x706c61,0xbdbfb9,
  ...Object.values(shops).flat()
];

// Brightness varies by face. A normalized linear RGB key ignores that shading.
function colorKey({r,g,b}:Color){
  const scale=4095/(Math.max(r,g,b)||1);
  return (Math.round(r*scale)*4096+Math.round(g*scale))*4096+Math.round(b*scale);
}

// Walk the geometry once in vertex order. A face has four vertices, a box
// has six such faces. The first atlas patch belongs to the cabin shell.
function panelCenters(mesh:Mesh){
  const {position:p,uv}=mesh.geometry.attributes;
  let end=0;
  while(end<p.count&&uv.getX(end)===956/1024&&uv.getY(end)===1-980/1024)end++;
  const shell=end;
  const same=(a:number,b:number)=>p.getX(a)===p.getX(b)&&p.getY(a)===p.getY(b)&&p.getZ(a)===p.getZ(b);
  const center={x:0,y:0,z:0};
  return (i:number)=>{
    if(i<shell)return;
    if(i>=end){
      const box=i+24<=p.count&&same(i,i+11)&&same(i+1,i+10)&&same(i+4,i+9)&&same(i+5,i+8);
      const opposite=i+(box?7:2);
      center.x=(p.getX(i)+p.getX(opposite))/2+mesh.position.x;
      center.y=(p.getY(i)+p.getY(opposite))/2;
      center.z=(p.getZ(i)+p.getZ(opposite))/2+mesh.position.z;
      end=i+(box?24:4);
    }
    return center;
  };
}

function cabin(mesh:Mesh,i:number,color:Pigment,center:Center|undefined){
  if(!center){
    if(color===0xd9593d)return 'door';
    if(color===0xa84d3c)return 'walls';
    if(color===0xd99652)return 'roof';
    if(color!==0x6a3e2a)return '';
    const p=mesh.geometry.attributes.position;
    const x=p.getX(i)+mesh.position.x,z=p.getZ(i)+mesh.position.z;
    if(Math.abs(x-5.1)<.55&&Math.abs(z-2.8)<.6)return 'chimney';
    return Math.abs(z)<.15&&p.getY(i)>5.5?'roof':'trim';
  }
  const {x,y}=center,side=Math.abs(center.z);
  switch(color){
    case 0xb3422b:return 'roof';
    case 0xd5894b:return 'walls';
    case 0x244637:case 0x4c8461:case 0x254737:return 'shutters';
    case 0xa93c22:case 0xaa402b:return 'door';
    case 0xffb86c:case 0xb26f3a:return 'lining';
    case 0xdb995d:return 'floor';
    case 0x9e3821:case 0xd96a40:return 'porch';
    case 0xb75b36:case 0xa24c2e:case 0x944226:case 0x5e3b32:case 0xe2b47c:case 0x512f24:return 'chimney';
    case 0xffc041:return 'lights';
    case 0xffffff:return 'curtains';
    case iron:case brass:return y>7?'chimney':'metal';
  }
  if(x>8.8&&y>3)return 'eaves';
  if(x>6.2&&side<1.4&&y<3.2)return 'door';
  if(color===cream){
    if(x>7.6&&side<1&&y>3.8)return 'sign';
    return y<3?'windows':'eaves';
  }
  if(color===edge&&y>4)return side<.1?'roof':'eaves';
  if(color===oak&&Math.abs(side-3.25)<.01&&y<1.1)return 'windows';
  return 'trim';
}

function shop(id:string,color:Pigment,{x,y,z}:Center){
  const [walls,shutters,roof]=shops[id];
  const pets=id==='pets';
  const front=pets?-z-6:-x-7,side=Math.abs(pets?x:z),depth=pets?6:5;
  if(color===roof)return Math.abs(y-3.587)<.001?'porch':'roof';
  if(color===walls&&Math.abs(Math.max(Math.abs(x)-7,Math.abs(z)-depth)+.162)<.003)return 'lining';
  if(color===walls||color===0x954f34||color===0x87654f||color===0x9a805f)return 'walls';
  if(color===0xe4d6bc||color===0xbc9976)return 'lining';
  if(color===0xcda981||color===0xe7ae69||y<.2)return 'floor';
  if(color===0xffbd45)return 'lights';
  if(color===0x47653b||color===0x718941||color===0x246338||color===0xd5c39e)return 'plants';
  if(color===0x9f5132||color===0xe59663||(y>7.8&&(color===edge||color===iron)))return 'chimney';
  const sign=pets?front>.8&&front<.9&&side<1.4:front>(id==='denim' ? .76 : .33)&&front<1.41&&side<2.8;
  if(sign&&y>3.65)return 'sign';
  if(front>1.4&&y>3.2)return 'porch';
  if(front<0&&y>4&&Math.abs(z)<.01&&Math.abs(x)>7.38)return color===cream?'windows':'shutters';
  if(color===shutters&&y>1.7&&y<2.2)return 'shutters';
  if(front>-.2&&front<.3&&side<1.4&&y>1.4&&y<3.23&&color!==edge)return 'door';
  if(color===cream&&Math.abs(x)>6.9&&Math.abs(z)>depth-.1)return 'trim';
  if(color===cream)return y<3?'windows':'eaves';
  if(color===oak&&y>1&&y<1.3&&Math.abs(y-1.166)>.01)return 'windows';
  return color===iron||color===brass?'metal':'trim';
}

function garage(color:Pigment){
  if(color===0x5e726a)return 'roof';
  if(color===0x706c61||color===0xbdbfb9)return 'floor';
  if(color===cream||color===0x3f504d)return 'eaves';
  if(color===brass||color===0x424947)return 'metal';
  return 'trim';
}

function cable(name:string){
  if(name==='Cable_Deck')return 'floor';
  if(name==='Cable_Canopy')return 'roof';
  if(name.endsWith('_Sign'))return 'sign';
  if(name.endsWith('_Drive')||name==='Cable_Sheave')return 'machinery';
  if(name==='Cable_Entrance'||name==='Cable_Rear')return 'walls';
  return 'trim';
}

function mill(mesh:Mesh):Region{
  if(mesh.parent.name!=='WeighStation')return ()=>'scale';
  if(!mesh.geometry.attributes.color)return ()=>'sign';
  const p=mesh.geometry.attributes.position;
  return (i,rgb)=>{
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),color=rgb.getHex();
    if(y>4.5&&Math.abs(x+3.47)<.56&&Math.abs(z+.86)<.56)return 'chimney';
    if(Math.abs(x)<2.6&&z>2.45&&y>3.7&&y<5.2&&
      (color===0x79452c||color===0xffe2ab||color===0x21534a||color===0xf2ab47))return 'sign';
    if(color===0xb6412c&&y<3.6)return 'metal';
    if(color===0xb6412c||color===0xdb5933||color===0x962e1c)return 'roof';
    if(color===0x548b84)return 'windows';
    if(color===0xffd174)return 'lights';
    if(color===0x364549||color===0xf2ab47)return 'metal';
    if(color===0xab5d34||color===0x915037||color===0x995537||color===0xa15e35)return 'walls';
    return 'trim';
  };
}

export function buildingRegions(linear:(hex:number)=>Color){
  const colors=new Map(pigments.map(hex=>[colorKey(linear(hex)),hex]));
  return (id:string,mesh:Mesh):Region=>{
    if(id==='station-valley'||id==='station-mountain'){
      const part=cable(mesh.parent.name);
      return ()=>part;
    }
    if(id==='mill')return mill(mesh);
    if(id!=='cabin'&&id!=='garage'&&!Object.hasOwn(shops,id))return ()=>'';
    if(!mesh.name.startsWith('Carpentry_'))return ()=>'inside';
    if(id==='garage')return (_,rgb)=>garage(colors.get(colorKey(rgb)));
    const center=panelCenters(mesh);
    if(id==='cabin')return (i,rgb)=>cabin(mesh,i,colors.get(colorKey(rgb)),center(i));
    return (i,rgb)=>{
      const point=center(i);
      return point?shop(id,colors.get(colorKey(rgb)),point):'';
    };
  };
}

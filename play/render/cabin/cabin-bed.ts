import * as T from '../../vendor/three.module.min.js';
import {RoundedBoxGeometry} from '../../vendor/RoundedBoxGeometry.js';
import {floor,fixture,mesh,box,board,lathe,contact,wood,lamp} from './cabin-kit.ts';

const {PI,sin,cos}=Math;
const {oak,edge,walnut,honey}=wood;

function bedding(g:T.Object3D){
  // The flat centre stays at the walkable height used by cabin-collision.
  const mattress=new RoundedBoxGeometry(2.39,.28,3,2,.115);
  mesh(g,mattress,0xc1b499,0,.605,-.04).name='Mattress';

  const pillow=new T.BoxGeometry(2,2,2,16,1,10);
  const v=pillow.attributes.position;
  for(let i=0;i<v.count;i++){
    const u=v.getX(i),t=v.getZ(i);
    const puff=((1-u*u)*(1-t*t))**.42;
    const height=.014+puff*(.149+.018*sin(14*t)*u**4+.01*cos(17*u)*t**4);
    v.setXYZ(i,.68*u*(1-.06*t*t),v.getY(i)*height,.37*t*(1-.075*u*u));
  }
  pillow.computeVertexNormals();
  const cushion=mesh(g,pillow,0xe4ddc7,0,.89,-1.095);
  cushion.name='Pillow';
  cushion.rotation.set(.13,.035,0);
}

function headboard(g:T.Object3D){
  const z=-1.59;
  // A shallow bowed crest over a pine-tree marquetry panel. All relief
  // faces the room so the back clears the sash and curtain.
  const rail=board(g,oak,0,.803,z+.099,2.5,.134,.086);
  const arch=(r:number,y:number,base:number,color:number|T.Material,depth:number)=>{
    const shape=new T.Shape();
    shape.moveTo(-r,base);shape.lineTo(r,base);shape.lineTo(r,y);
    shape.bezierCurveTo(.65*r,y,.55*r,y+.27,0,y+.27);
    shape.bezierCurveTo(-.55*r,y+.27,-.65*r,y,-r,y);
    shape.closePath();
    const thick=depth>.11?.016:depth;
    const relief=new T.ExtrudeGeometry(shape,{depth:thick,curveSegments:9,bevelSegments:1,bevelSize:.014,bevelThickness:.012});
    if(color instanceof T.MeshStandardMaterial&&color.map){
      const {position:p,uv}=relief.attributes;
      for(let i=0;i<p.count;i++)uv.setXY(i,.5+.47*p.getX(i)/r,.985-.101*(p.getY(i)-base));
    }
    mesh(g,relief,color,0,0,z-.064+depth-thick);
  };
  arch(1.285,1.527,.375,walnut,.102);
  arch(1.255,1.486,.53,0xaf7147,.123);
  arch(1.202,1.444,.58,edge,.137);
  arch(1.173,1.416,.65,rail.material,.152);
  for(const [x,h] of [[-.37,.295],[.37,.295],[0,.441]]){
    const shape=new T.Shape([[0,1],[.25,.59],[.13,.59],[.36,.27],[.22,.27],[.465,0],[-.465,0],[-.22,.27],[-.36,.27],[-.13,.59],[-.25,.59]].map(([u,v])=>new T.Vector2(u*h,v*h)));
    const fir=new T.ExtrudeGeometry(shape,{depth:.017,bevelSegments:1,bevelSize:.006,bevelThickness:.005});
    mesh(g,fir,x===0?0x81442d:0x855234,x,1.134,z+.098);
  }
  // A pale offcut spans the split in the right-hand panel.
  board(g,walnut,.895,1.164,z+.102,.014,.507,.009,0).rotation.z=-.21;
  board(g,0xd69d67,.875,1.251,z+.115,.478,.137,.029,.006).rotation.z=.096;
  for(const s of [-1,1])peg(g,.875+s*.166,1.251+s*.016,z+.129);
}
function peg(g:T.Object3D,x:number,y:number,z:number){
  lathe(g,0x603621,x,y,z,[[.027,0],[.026,.008],[.023,.012],[0,.012]],8).rotation.x=PI/2;
}

function nightstand(parent:T.Object3D){
  const g=fixture(parent,'Nightstand');
  contact(g,0,floor+.003,0,.94,.88);
  // Flipped shipping crate. Even the 'this way up' stamp points down.
  const old=0x935535,newer=0xd3995c;
  for(const s of [-1,1]){
    for(const z of [-.19,.19])board(g,edge,.197*s,.45+floor/2,z,.084,.9-floor,.081,.007);
    for(let i=0;i<6;i++){
      const y=.088+i*.136;
      board(g,i===3?newer:old,0,y,s*.219,.516,.115,.042,.005);
      board(g,i%3===0?oak:newer,s*.245,y,0,.033,.115,.411,.005);
    }
    for(const y of [floor+.055,.812]){
      board(g,oak,0,y,s*.253,.574,.11,.031,.006);
      board(g,old,s*.272,y,0,.033,.11,.491,.005);
    }
    const brace=board(g,newer,0,.407,s*.251,.095,.76,.027,.008);
    brace.rotation.z=-.56*s;
    if(s>0)for(const y of [.128,.693])peg(g,(y-.407)*.627,y,.264);
  }
  for(let i=-1;i<=1;i++)board(g,i?oak:newer,i*.19,.885,0,.184,.05,.55,.006);
  for(const z of [-.075,.075]){
    box(g,0x512e1c,-.263,.43,z,.005,.204,.032,0);
    for(const s of [-1,1])box(g,0x512e1c,-.263,.362,z+.029*s,.005,.105,.031,0).rotation.x=s*.735;
  }
  box(g,0x512e1c,-.263,.57,0,.005,.029,.3,0);
  lamp(g,0,.91,0);
}

export function bed(parent:T.Object3D){
  const g=fixture(parent,'Bed');
  contact(g,0,floor+.004,0,4.22,4.72,.83);
  board(g,walnut,0,.386,0,2.46,.15,3.12);
  for(const s of [-1,1]){
    board(g,edge,s*1.233,.362,0,.117,.24,3.14);
    board(g,oak,s*1.285,.376,0,.039,.15,3.032);
    board(g,honey,s*1.276,.479,0,.066,.031,3.032);
    for(const [z,top] of [[-1.59,1.573],[1.526,.507]]){
      const x=s*1.285;
      board(g,walnut,x,.123+floor/2,z,.151,.246-floor,.151);
      board(g,oak,x,.08,z,.166,.068,.166);
      board(g,edge,x,(top+.176)/2,z,.173,top-.176,.175,.022);
      board(g,oak,x,(top+.203)/2,z+.084,.099,top-.263,.023);
      board(g,honey,x,top-.024,z,.19,.059,.19);
      lathe(g,oak,x,top,z,[[.091,0],[.08,.029],[.042,.055],[.078,.085],[.089,.126],[.068,.169],[.042,.19],[0,.202]],12);
      lathe(g,walnut,x,top,z,[[.05,.04],[.057,.047],[.057,.062],[.047,.07]],12);
    }
  }
  board(g,edge,0,.361,1.529,2.483,.265,.138);
  board(g,oak,0,.36,1.593,2.34,.166,.044);
  board(g,honey,0,.477,1.562,2.395,.052,.097);
  for(const s of [-1,1])peg(g,s*1.081,.36,1.615);
  headboard(g);
  bedding(g);
  nightstand(parent);
}

import * as T from '../../vendor/three.module.min.js';
import {batchRigid} from '../batch.ts';

// Floor origin, facing +Z. The inner brass lip overlaps the 2.12 × 2.35 m
// glass by 8 mm. The glass itself is a separate, live reflection.
export function makeMirrorFrame(){
  const frame=new T.Group();
  frame.name='Cabin_MirrorFrame';
  const wood=(color:number)=>new T.MeshStandardMaterial({color,roughness:.67});
  const walnut=wood(0x603521),cedar=wood(0xb96631),amber=wood(0xe69747);
  const pine=wood(0x246059);
  const brass=new T.MeshStandardMaterial({color:0xffc369,roughness:.36,metalness:.24});
  const add=(geo:T.BufferGeometry,material:T.Material,x:number,y:number,z:number)=>{
    const part=new T.Mesh(geo,material);
    part.position.set(x,y,z);
    part.castShadow=part.receiveShadow=true;
    frame.add(part);
    return part;
  };
  const box=(mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>add(new T.BoxGeometry(w,h,d),mat,x,y,z);
  // Trace half a moulding from its bottom edge, then reflect it about X=0.
  function carving(mat:T.Material,x:number,y:number,z:number,depth:number,line:number[][],bevel=.006){
    const points=line.concat(line.slice().reverse().map(([a,b])=>[-a,b]));
    const profile=new T.Shape(points.map(([a,b])=>new T.Vector2(a,b)));
    return add(new T.ExtrudeGeometry(profile,{
      depth,bevelSegments:1,bevelSize:bevel,bevelThickness:bevel
    }),mat,x,y,z);
  }
  // Panelled back, sill and glazing beads.
  box(walnut,0,1.33,-.076,2.19,2.49,.055);
  box(cedar,0,.105,.005,2.17,.102,.192);
  box(amber,0,.117,.102,2.16,.024,.016);
  for(const y of [.145,2.505])box(brass,0,y,.099,2.155,.026,.024);
  for(const side of [-1,1]){
    const x=side*1.145;
    box(walnut,x,1.344,-.013,.15,2.495,.234);
    box(brass,side*1.065,1.325,.097,.026,2.35,.024);
    carving(cedar,x,1.33,.103,.019,[
      [.058,-1.132],[.058,-.973],[.044,-.893],[.044,.893],[.058,.973],[.058,1.132]
    ],.011);
    box(amber,x,1.33,.134,.044,1.72,.007);
    for(const y of [.329,2.331]){
      box(walnut,x,y,.133,.079,.079,.012).rotation.z=Math.PI/4;
      box(brass,x,y,.143,.052,.052,.009).rotation.z=Math.PI/4;
    }
    // Flared shoe, narrow ankle and matching brass ferrules.
    carving(walnut,x,0,-.15,.28,[
      [.085,.01],[.085,.072],[.061,.11],[.061,.16],[.075,.188],[.075,.213]
    ],.01);
    for(const y of [.072,.201,2.462])box(brass,x,y,.002,.181,.022,.307);
  }

  carving(walnut,0,2.50,-.123,.22,[
    [1.19,.022],[1.227,.068],[1.227,.112],[.66,.138],[.44,.218],[.25,.296],[.12,.317]
  ],.013);
  carving(cedar,0,2.50,.095,.019,[
    [1.17,.049],[1.192,.094],[.598,.123],[.311,.218]
  ]);
  // Enamel cartouche with a gilt edge. The hanger is solid geometry so it
  // stays sharp beside the glass and costs no extra atlas or font.
  const crest=[[.237,-.118],[.347,-.027],[.347,.017],[.198,.094],[.08,.129]];
  carving(brass,0,2.656,.109,.015,crest);
  carving(pine,0,2.656,.127,.01,crest.map(([x,y])=>[x*.90,y*.85]));
  const hook=new T.Shape();
  hook.moveTo(-.046,.04);
  hook.bezierCurveTo(-.046,.114,.074,.092,.036,.023);
  hook.lineTo(.016,.006);
  hook.lineTo(.016,-.003);
  hook.lineTo(.155,-.053);
  hook.quadraticCurveTo(.18,-.086,.142,-.086);
  hook.lineTo(-.142,-.086);
  hook.quadraticCurveTo(-.18,-.086,-.155,-.053);
  hook.lineTo(-.012,-.003);
  hook.lineTo(-.012,.014);
  hook.bezierCurveTo(.051,.06,-.02,.078,-.02,.04);
  const opening=new T.Path();
  opening.moveTo(-.099,-.06);opening.lineTo(.099,-.06);opening.lineTo(0,-.024);
  hook.holes.push(opening);
  add(new T.ShapeGeometry(hook,6),brass,0,2.663,.145);
  batchRigid(frame);
  // Only the metalwork gets a warm glint in the shaded cabin.
  for(const part of frame.children){
    if(part instanceof T.Mesh&&part.material instanceof T.MeshStandardMaterial&&part.material.metalness){
      part.material.emissive.set(0x9d652d);
    }
  }
  return frame;
}

import * as T from '../../vendor/three.module.min.js';
import {beveledBox} from '../beveled-box.ts';
import {batchRigid} from '../batch.ts';
import {scooterRack} from '../../../packages/gameplay/tailgate.ts';

let template:T.Group|undefined;

// Two low timber saddles. Only the narrow end hoops extend beyond the
// planks, so the front wheel, battery and pillion pegs stay in view.
export function scooterCarrier(){
  if(template)return template.clone();
  const rack=new T.Group();
  rack.name='TimberRack';
  const paint=(hex:number)=>new T.MeshLambertMaterial({color:hex});
  const blue=paint(0x4f90a6),iron=paint(0x334450),rim=paint(0xffe1a5);
  const oak=paint(0xd28a4d),ash=paint(0xf0b768),bolt=paint(0xe1cbb1);
  const amber=paint(0xffa021),red=paint(0xf44b35),leather=paint(0x8c4726);
  const {x,side,top,length,rail,halfWidth,rim:height,innerRim,stop,stopTop,supports}=scooterRack;
  const pin=new T.CylinderGeometry(.014,.014,.009,8);
  const box=new T.BoxGeometry();
  function part(geometry:T.BufferGeometry,mat:T.Material,a:number,b:number,c:number){
    const mesh=new T.Mesh(geometry,mat);
    mesh.position.set(a,b,c);
    rack.add(mesh);
    return mesh;
  }
  function block(mat:T.Material,a:number,b:number,c:number,w:number,h:number,d:number,r=0){
    if(r)return part(beveledBox(w,h,d,r),mat,a,b,c);
    const mesh=part(box,mat,a,b,c);
    mesh.scale.set(w,h,d);
    return mesh;
  }
  // Form the bends with short lead-ins, leaving long straight spans
  // between them. Round tubing catches light at the normal chase distance.
  function pipe(mat:T.Material,r:number,points:number[][]){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),false,'catmullrom',.18);
    part(new T.TubeGeometry(path,(points.length-1)*2,r,8),mat,0,0,0);
  }
  for(const sign of [-1,1]){
    const z=sign*side,outer=sign*(side+halfWidth);
    // Bolted outriggers extend from the swingarm and the footboard.
    for(const a of supports){
      block(iron,a,.34,.5*sign,.092,.068,.83);
      block(blue,a,.323,.177*sign,.15,.126,.097);
      block(iron,a,.283,.39*sign,.065,.044,.48).rotation.x=-sign*.24;
    }
    for(const k of [-1,0,1]){
      const offset=z+k*.2;
      block(k?oak:ash,x,top-.03,offset,length,.06,.169,.018);
      for(const a of supports)part(pin,iron,a,top,offset);
    }
    for(const k of [-1,1]){
      // Turn the rail feet inward so they meet the cross members.
      const w=sign*(side+k*halfWidth),foot=w-sign*k*.03,h=(k>0?height:innerRim)-.028;
      const rear=x-rail/2,front=x+rail/2;
      pipe(k>0?blue:iron,.0275,[
        [supports[0],.34,foot],[rear+.04,.46,w],[rear,.54,w],[rear+.012,h-.045,w],
        [rear+.075,h,w],[rear+.23,h,w],[front-.23,h,w],[front-.075,h,w],
        [front-.012,h-.045,w],[front,.54,w],[front-.04,.46,w],[supports[1],.34,foot]
      ]);
    }
    // A rubber step on the lower rail sits just under the pillion's foot.
    block(iron,x,scooterRack.stepTop-.02,sign*(side-halfWidth-.012),.196,.04,.09,.01);
    for(const a of supports){
      // Leather collars protect the painted rail where ropes would rub.
      block(leather,a,height-.03,outer,.124,.074,.058,.013);
      block(rim,a,height-.03,outer,.032,.08,.062);
      part(pin,bolt,a,.34,outer+sign*.003).rotation.x=Math.PI/2;
    }
    for(const end of [-1,1]){
      const u=x+end*stop,foot=x+end*(length/2-.1);
      // A U-shaped stop cups each cut end without a full-width bulkhead.
      pipe(blue,.028,[
        [foot,.357,z-.114],[u-end*.13,.357,z-.114],[u-end*.04,.394,z-.114],
        [u,.476,z-.114],[u,stopTop-.09,z-.114],[u,stopTop-.041,z-.086],
        [u,stopTop-.028,z],[u,stopTop-.041,z+.086],[u,stopTop-.09,z+.114],
        [u,.476,z+.114],[u-end*.04,.394,z+.114],[u-end*.13,.357,z+.114],[foot,.357,z+.114]
      ]);
      const lamp=stopTop-.103;
      block(iron,u,lamp,z,.036,.106,.27,.014);
      block(rim,u+end*.019,lamp,z,.014,.075,.212);
      block(end>0?amber:red,u+end*.03,lamp,z,.01,.051,.18);
    }
  }
  // Bake both sides once; the garage and every player share the buffers.
  template=batchRigid(rack);
  return template.clone();
}

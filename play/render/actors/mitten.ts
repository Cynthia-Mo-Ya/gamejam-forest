import * as T from '../../vendor/three.module.min.js';

// One round of subdivision preserves the topology of the thumb opening.
// Open and closed hands use matching vertices for the punch morph.
function subdivide(points:T.Vector3[],faces:number[][]):[T.Vector3[],number[][]]{
  const vertices=points.map(()=>new T.Vector3()),counts=new Uint8Array(points.length);
  const edges=new Map<number,number>(),quads:number[][]=[];
  for(const face of faces){
    const center=new T.Vector3();
    for(const index of face)center.add(points[index]);
    center.divideScalar(face.length);
    const middle=vertices.push(center)-1;
    const sides=face.map((index,corner)=>{
      const next=face[(corner+1)%face.length];
      const key=Math.min(index,next)*points.length+Math.max(index,next);
      if(!edges.has(key)){
        const midpoint=points[index].clone().add(points[next]).multiplyScalar(.25);
        edges.set(key,vertices.push(midpoint)-1);
      }
      const edge=edges.get(key)!;
      vertices[edge].addScaledVector(center,.25);
      vertices[index].add(center).add(points[next]);
      counts[index]++;
      return edge;
    });
    face.forEach((index,corner)=>quads.push([index,sides[corner],middle,sides.at(corner-1)!]));
  }
  counts.forEach((count,index)=>{
    vertices[index].multiplyScalar(1/(count*count)).addScaledVector(points[index],1-2/count);
  });
  return [vertices,quads];
}

function handGeometry(spread:number|null=null,closed=false){
  const gripping=spread!==null;
  const points:T.Vector3[]=[],faces:number[][]=[];
  function ring(center:T.Vector3Tuple,first:T.Vector3Tuple,second:T.Vector3Tuple,notched=false){
    const origin=new T.Vector3(...center),width=new T.Vector3(...first),depth=new T.Vector3(...second);
    return Array.from({length:8},(_,side)=>{
      if(notched&&side===2)return -1;
      const angle=side*Math.PI/4;
      const point=origin.clone().addScaledVector(width,Math.cos(angle)).addScaledVector(depth,Math.sin(angle));
      return points.push(point)-1;
    });
  }
  function join(start:number[],end:number[]){
    for(let side=0;side<8;side++){
      const next=(side+1)%8;
      const face=[start[side],start[next],end[next],end[side]];
      if(!face.includes(-1))faces.push(face);
    }
  }
  const diagonal=gripping?spread*Math.SQRT1_2:0;
  const palm=gripping?[
    ring([.039,.068,.119+spread],[.012,.056,0],[0,0,.057]),
    ring([.102+diagonal,.018,.086+diagonal],[.018,.156,0],[.07,0,.07],true),
    ring([.13+spread,0,-.006],[0,.16,0],[.085,0,0]),
    ring([.09+diagonal,0,-.09-diagonal],[0,.154,0],[.052,0,-.052]),
    ring([0,-.003,-.116-spread],[0,.144,0],[0,0,-.073]),
    ring([-.081-diagonal,-.013,-.081-diagonal],[0,.127,0],[-.047,0,-.047]),
    ring([-.097-spread,-.032,-.022],[0,.099,0],[-.053,0,0]),
    ring([-.084-spread,-.045,.018],[0,.059,0],[-.034,0,.012])
  ]:closed?[
    ring([.021,-.218,0],[0,0,-.078],[-.10,0,0]),
    ring([.017,-.14,0],[0,0,-.086],[-.12,0,0],true),
    ring([.003,-.049,-.016],[0,0,-.121],[-.154,0,0]),
    ring([.002,.044,-.023],[0,0,-.137],[-.16,0,0]),
    ring([.003,.117,-.024],[0,0,-.112],[-.146,0,0]),
    ring([.005,.142,-.023],[0,0,-.062],[-.099,0,0])
  ]:[
    ring([.021,-.218,0],[0,0,-.078],[-.10,0,0]),
    ring([.017,-.14,0],[0,0,-.083],[-.121,0,0],true),
    ring([.009,-.016,0],[0,0,-.098],[-.146,0,0]),
    ring([.005,.116,-.008],[0,0,-.082],[-.14,0,0]),
    ring([-.035,.195,-.026],[0,0,-.06],[-.107,0,0]),
    ring([-.067,.226,-.045],[0,0,-.024],[-.047,0,0])
  ];
  const [start,mid,end]=palm;
  const socket=[start[2],start[3],mid[3],end[3],end[2],end[1],mid[1],start[1]];
  if(gripping){
    palm.unshift(
      ring([-.096-diagonal,.046,.081+diagonal],[-.006,.025,0],[-.016,0,.021]),
      ring([-.058,.077,.109+spread],[-.011,.051,0],[-.015,0,.049])
    );
  }
  for(let index=1;index<palm.length;index++)join(palm[index-1],palm[index]);
  faces.push(palm[0].slice().reverse(),palm.at(-1)!);
  const branch=gripping?[
    ring([.157+diagonal,-.08,.122+diagonal],[-.095,0,.095],[-.05,-.119,-.05]),
    ring([.173+diagonal,-.136,.143+diagonal],[-.078,0,.078],[-.047,-.092,-.047]),
    ring([.184+diagonal,-.165,.158+diagonal],[-.057,0,.057],[-.03,-.054,-.03])
  ]:closed?[
    ring([-.151,-.049,-.069],[-.054,-.037,-.008],[-.025,.025,.056]),
    ring([-.122,-.008,-.137],[-.043,.001,-.038],[-.018,.049,.022]),
    ring([-.055,.015,-.157],[-.006,.01,-.031],[-.007,.03,.011])
  ]:[
    ring([-.182,-.027,0],[-.052,-.045,0],[0,0,.064]),
    ring([-.209,.052,-.006],[-.047,-.017,0],[0,0,.046]),
    ring([-.218,.084,-.013],[-.019,-.003,0],[0,0,.022])
  ];
  join(socket,branch[0]);
  for(let index=1;index<branch.length;index++)join(branch[index-1],branch[index]);
  faces.push(branch.at(-1)!);
  const [vertices,quads]=subdivide(...subdivide(points,faces));
  const geometry=new T.BufferGeometry().setFromPoints(vertices);
  geometry.setIndex(quads.flatMap(([first,second,third,last])=>[first,second,third,first,third,last]));
  geometry.computeVertexNormals();
  return geometry;
}

export const openHand=handGeometry(),pinch=handGeometry(-.015),grip=handGeometry(.002);
const fist=handGeometry(null,true);
openHand.morphAttributes.position=[fist.attributes.position];
openHand.morphAttributes.normal=[fist.attributes.normal];

export function mitten(parent:T.Object3D,material:T.Material,side:number,geometry=openHand){
  const hand=new T.Group();parent.add(hand);hand.scale.x=side;
  hand.name=side===1?'RightHand':'LeftHand';
  const mesh=new T.Mesh(geometry,material);
  mesh.castShadow=mesh.receiveShadow=true;hand.add(mesh);
  return hand;
}

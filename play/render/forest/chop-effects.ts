import type {Surface} from '../model.ts';
import {effects} from '../../gpu/effects.ts';
import * as T from '../../vendor/three.module.min.js';
import type {Tree} from '../../../packages/physics/timber-types.ts';
import type {GameState} from '../../../packages/simulation/state.ts';
import type {TrunkView} from './timber.ts';
import {random} from '../random.ts';

const {sin,cos}=Math;

export function scarredBark(bark:T.Material){
  const m=bark.clone();
  const marks=Array.from({length:12},()=>new T.Vector4(0,0,0,0));
  m.onBeforeCompile=shader=>{
    shader.uniforms.scars={value:marks};
    shader.vertexShader='varying vec3 branch;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbranch=position;');
    shader.fragmentShader='varying vec3 branch;uniform vec4 scars[12];\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        for(int i=0;i<12;i++){
          vec4 scar=scars[i];
          if(scar.w<=0.) break;
          vec3 d=branch-scar.xyz;
          float across=dot(d.xz,normalize(vec2(scar.z,-scar.x)+vec2(.0001)));
          float cut=d.y+.14*across+.005*sin(across*53.);
          float inside=(.155+.14*scar.w-length(d.xz))*(.23+.18*scar.w)-abs(cut);
          if(inside>-.012){
            vec3 sap=mix(vec3(.54,.18,.042),vec3(1.,.72,.26),smoothstep(.0,.063,abs(cut)));
            sap*=.91+.07*sin(215.*cut+across*31.);
            diffuseColor.rgb=inside<.0?vec3(.165,.04,.01):sap;
            totalEmissiveRadiance+=sap*.09;
            break;
          }
        }
      `);
  };
  m.customProgramCacheKey=()=> 'split-bark';
  return {material:effects?effects.notch(m,marks):m,marks};
}

export function notch(near:TrunkView){
  return notchSurface(near.children[0]);
}

export function notchSurface(trunk:Surface){
  const bark=trunk.material;
  const {material,marks}=scarredBark(bark);
  trunk.material=material;
  return {
    update(tree:Pick<Tree,'marks'|'wood'>){
      marks.forEach((v,i)=>{
        const p=tree.marks.at(-1-i);
        if(p)v.set(p.x,p.y,p.z,Math.sqrt(p.damage/tree.wood.hp));
        else v.w=0;
      });
    },
    remove(){trunk.material.dispose();trunk.material=bark}
  };
}

export function woodChips(scene:T.Scene){
  const count=30;
  const pieces=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshLambertMaterial(),count);
  pieces.name='BarkChips';pieces.visible=false;
  pieces.frustumCulled=false;scene.add(pieces);
  const rand=random(481),shape=new T.Object3D();
  const chips=Array.from({length:count},(_,i)=>{
    pieces.setColorAt(i,new T.Color([0xffe9ae,0xe3a04d,0x965029,0xffce75][i%4]));
    return {a:(rand()-.5)*2.7,v:.6+2.5*rand(),rise:.4+2.3*rand(),size:.5+.65*rand()};
  });
  let age=1,angle=0;
  return {
    trigger(origin:T.Vector3,tree:Tree,s:Pick<GameState,'x'|'y'|'stroke'>){
      angle=Math.atan2(s.y-tree.y,s.x-tree.x);
      pieces.position.copy(origin);
      pieces.count=tree.cut?count:14;age=s.stroke?0:-.09;
    },
    update(dt:number){
      age+=dt;
      pieces.visible=age>=0&&age<.63;
      if(!pieces.visible)return;
      for(let i=0;i<pieces.count;i++){
        const {a,v,rise,size}=chips[i],r=v*age;
        shape.position.set(cos(angle+a)*r,age*(rise-6.4*age),sin(angle+a)*r);
        shape.rotation.set(age*14+a,age*20+i,a+age*7);
        const k=size*Math.min(1,(.63-age)*5);
        shape.scale.set(.089*k,.036*k,.017*k);shape.updateMatrix();
        pieces.setMatrixAt(i,shape.matrix);
      }
      pieces.instanceMatrix.needsUpdate=true;
    }
  };
}

// Use the same packed timber and grain as the player's load. Instance the
// original 4/3/2 stack so the cabin's nine logs still cost three draws.

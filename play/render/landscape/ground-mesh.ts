import * as T from '../../vendor/three.module.min.js';
import {effects} from '../../gpu/effects.ts';
import type {Valley} from '../../data/valley.ts';
import type {Water} from '../../gpu/river.ts';
import type {TerrainGrid} from '../../runtime/loading-steps.ts';
import {riverBounds} from '../../../packages/world/river-geometry.ts';
import {groundVisibility} from './terrain-visibility.ts';
import {type field,sampleGrid,gridGeometry} from './terrain-sample.ts';

export function* groundMesh(terrain:T.Mesh,sample:ReturnType<typeof field>,grain:T.Texture,
                            mobile:boolean,water:Water|null,layout:Valley,grid?:TerrainGrid){
  const {height}=layout,[left,right]=riverBounds(layout);
  const data=grid??(yield* sampleGrid(layout,mobile,sample));
  const geo=gridGeometry(layout,data);
  // Geometry is already in world coordinates. Blender centres the base mesh
  // at the new valley midpoint, while the game retains its original origin.
  terrain.position.set(0,0,0);
  terrain.geometry.dispose();
  const surface=Object.assign(terrain,{geometry:geo});
  const shore=water??{shore:{value:grain},riverTime:{value:0},grain:{value:grain},
    shoreRect:{value:new T.Vector3(left,right-left,height)}};
  const m=new T.MeshLambertMaterial({vertexColors:true});
  m.customProgramCacheKey=()=> 'ochre';
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,shore);
    s.vertexShader='attribute vec2 trail;varying vec4 soil;varying float bedY;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nsoil=vec4(position.xz,trail);bedY=position.y;');
    s.fragmentShader='uniform sampler2D grain,shore;uniform vec3 shoreRect;uniform float riverTime;varying float bedY;varying vec4 soil;\n'+s.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=soil.xy;
      vec4 a=texture2D(grain,p*.084);
      vec4 b=texture2D(grain,vec2(p.x*.38-.12*p.y,.12*p.x+.38*p.y));
      vec4 grit=texture2D(grain,p*.83);
      float d=abs(soil.z-.94-.16*(a.r-.5)-.068*(a.g-.5));
      float dust=smoothstep(.2,.59,a.r)*(.6+.58*b.r);
      float rut=((1.-smoothstep(.035,.265,d))*.19+.09*(1.-smoothstep(.0,.035,abs(d-.107))))*dust;
      float small=smoothstep(.61,.8,grit.g)*smoothstep(.46,.66,b.r);
      float light=1.+(a.r-.5)*.44+(a.g-.5)*.32+(b.g-.5)*.32+(grit.b-.5)*.16;
      diffuseColor.rgb*=light*(1.-small*.39-rut);
      diffuseColor.rgb+=vec3(.15,.1,.07)*smoothstep(.68,.74,b.b)*smoothstep(.41,.64,a.g);
      if(bedY<-.35){
        vec2 point=p+vec2(96.,64.);
        float pool=smoothstep(.47,1.45,-bedY+.34*(a.r-.5)+.18*(b.g-.5));
        float ao=texture2D(shore,(point-vec2(shoreRect.x,0.))/shoreRect.yz).r;
        vec2 phase=vec2(.013,.028)*riverTime;
        float u=texture2D(grain,p*.195+phase).g;
        float v=texture2D(grain,p*.137-phase.yx+vec2(.064*u,.0)).g;
        float focus=1.-smoothstep(.018,.069,abs(u+.8*v-.9));
        float soak=smoothstep(.35,.69,-bedY);
        vec3 tint=mix(vec3(1.),vec3(.147,.63,.80),pool);
        diffuseColor.rgb*=mix(vec3(1.),tint*(.88+.31*(v-.5)),soak);
        diffuseColor.rgb+=vec3(.063,.092,.075)*focus*smoothstep(.64,.84,-bedY);
        diffuseColor.rgb*=1.-ao*.6*soak;
      }
    `);
  };
  terrain.material=effects?effects.ground(m,shore):m;
  terrain.receiveShadow=true;
  return {surface,visibleGround:groundVisibility(surface,data.cols,data.rows)};
}

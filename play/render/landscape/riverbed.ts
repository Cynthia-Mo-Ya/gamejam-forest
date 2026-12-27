import type {Valley} from '../../data/valley.ts';
import type {Water} from '../../gpu/river.ts';
import type {RiverStone} from '../../../packages/world/layout.ts';
import {effects} from '../../gpu/effects.ts';
import * as T from '../../vendor/three.module.min.js';
import {riverX,waterLevel,smooth,crossings} from '../../../packages/gameplay/travel.ts';

const {cos,sin,PI,abs,min,max}=Math;
import {rng,riverBounds,bedSampler,stoneBuilder} from '../../../packages/world/river-geometry.ts';

// Bake a shoreline mask once, shared by all stones. Red darkens the contact
// on the riverbed, green ripples where a rock sticks through the surface.
function shoreMask(stones:RiverStone[],mobile:boolean,left:number,width:number,height:number){
  const w=mobile?256:512,h=w*4,bytes=new Uint8Array(w*h*2);
  for(const {x,y,rx,rz,angle,top} of stones){
    const cx=(x-left)*w/width,cy=y*h/height;
    const bound=Math.ceil(max(rx,rz)*1.68*max(w/width,h/height)+1),c=cos(angle),s=sin(angle);
    for(let v=max(0,Math.floor(cy-bound));v<min(h,cy+bound);v++){
      for(let u=max(0,Math.floor(cx-bound));u<min(w,cx+bound);u++){
        const dx=(u+.5-cx)*width/w,dz=(v+.5-cy)*height/h;
        const a=(dx*c+dz*s)/rx,b=(dz*c-dx*s)/rz;
        const d=Math.sqrt(a*a+b*b),i=2*(u+w*v);
        bytes[i]=max(bytes[i],255*(1-smooth((d-.61)/.98)));
        if(top>waterLevel+.019)bytes[i+1]=max(bytes[i+1],255*(1-smooth((d-.48)/1.1)));
      }
    }
  }
  const map=new T.DataTexture(bytes,w,h,T.RGFormat);
  map.minFilter=T.LinearMipMapLinearFilter;map.magFilter=T.LinearFilter;
  map.generateMipmaps=map.needsUpdate=true;
  return map;
}

export function riverbed(scene:T.Scene,layout:Valley,grain:T.Texture,mobile:boolean):Water{
  const banks=layout.stones??[],rand=rng(377),spans=Object.values(crossings(layout));
  const stones=[...banks],positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const bed=bedSampler(layout,mobile);
  // Secondary cobbles gather around the original outcrops and in broken
  // patches on the bottom. Bridge mouths stay clear for wheels.
  function gravel(x:number,y:number,r:number){
    if(y<.2||y>layout.height-.2||abs(x-riverX(layout,y))>7.75)return;
    for(const span of spans)if(abs(y-span.y)<span.halfWidth+.7)r=min(.10,r*.44);
    const floor=bed(x,y),top=floor+r*(.47+.31*rand());
    stones.push({x,y,rx:r,rz:r*(.59+.34*rand()),angle:rand()*PI,top,small:true});
  }
  for(const b of banks){
    for(let k=0;k<9;k++){
      const a=rand()*PI*2,d=b.rx*(.87+rand()*.84);
      gravel(b.x+cos(a)*d,b.y+sin(a)*d,(.055+rand()**2*.28)*(.55+.57*b.rx));
    }
  }
  for(let k=0;k<175;k++){
    const z=rand()*layout.height,x=riverX(layout,z)+(rand()-.5)*13.6;
    for(let i=0;i<7;i++)gravel(x+(rand()-.5)*1.9,z+(rand()-.5)*2.33,
      .049+rand()**2*.208);
  }
  const [left,right]=riverBounds(layout);
  const mask=shoreMask(stones,mobile,left,right-left,layout.height);
  const uniforms={riverTime:{value:0},shore:{value:mask},grain:{value:grain},
    shoreRect:{value:new T.Vector3(left,right-left,layout.height)},
    shallow:{value:new T.Vector2(-100,-1)}};
  // Only decorative gravel follows the render tier. Walkable surfaces
  // use the same bed sampling, seed and geometry on every device.
  const build=stoneBuilder(layout,mobile,bed);
  for(const b of stones)build(b,positions,indices,colors);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  mat.customProgramCacheKey=()=> 'river-stone';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    const vary='varying vec3 cobble;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncobble=position;');
    shader.fragmentShader=vary+'uniform sampler2D grain;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 uv=vec2(cobble.x+.46*cobble.z,cobble.y+.36*cobble.z-.07*cobble.x);
        vec3 rock=texture2D(grain,uv*vec2(.44,.82)).rgb;
        float fault=cobble.y+.18*cobble.x-.09*cobble.z+.103*rock.r+.023*rock.g;
        float vein=abs(fract(fault*3.3)-.5);
        float strata=(1.-smoothstep(.009,.055,vein))*smoothstep(.43,.68,rock.r);
        float value=.996+.45*(rock.r-.5)+.23*(rock.g-.5)+.12*(rock.b-.5);
        diffuseColor.rgb*=value;
        diffuseColor.rgb+=vec3(.17,.135,.09)*strata;
        float wet=1.-smoothstep(-.69,-.61,cobble.y+.036*(rock.r-.5));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.50,.61,.69),wet);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.043,.186,.174),.53*smoothstep(.70,1.5,-cobble.y));
      `).replace('#include <normal_fragment_maps>',`
        vec3 face=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        normal=normalize(mix(normal,face,.19)+vec3(.035*rock.g,.045*rock.b,.035*rock.r));
      `);
  };
  const rock=new T.Mesh(geo,effects?effects.cobbles(mat,grain):mat);
  rock.name='River_Cobbles';rock.receiveShadow=rock.castShadow=true;
  rock.userData.anchors=banks.length;rock.userData.stones=stones.length;
  scene.add(rock);
  return uniforms;
}

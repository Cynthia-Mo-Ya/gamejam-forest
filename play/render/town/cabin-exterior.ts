import {effects} from '../../gpu/effects.ts';
import {eastWindows,northWindows,southWindows,cabinDoor,windowHalfHeight,cabinRoof as roofLayout} from '../../../packages/gameplay/cabin-layout.ts';
import * as T from '../../vendor/three.module.min.js';
import type {Valley} from '../../data/valley.ts';
import {type Batch,type Facade,type Models} from './building-batch.ts';
import {white,cloth,planks} from './building-atlas.ts';
import {cream,iron,oak,edge,brass} from './shop-models.ts';

const {PI,abs,hypot}=Math;

// Same roof spans, ridge positions and pitch as the valley mesh. Exposed
// framing below the roof also hides the paper-thin profile at eye level.
function cabinRoof(b:Batch,bounds:number[],color:number){
  const {x,y:z,w,d,eave,ridge}=roofLayout(bounds);
  const pitch=Math.atan2(ridge-eave,d),len=hypot(ridge-eave,d);
  const end=b.facade(x,z,1,0);
  for(const side of [-1,1]){
    const offset=-side*d/2,y=(eave+ridge)/2;
    const theta=side*pitch;
    end.box(offset,y+.068,0,len,.12,w,color,white,theta);
    for(let j=.16;j<w;j+=.48){
      end.box(offset,y+.14,j-w/2,len,.07,.047,color,white,theta,1.38);
    }
    end.box(-side*d,eave,0,.165,.26,w+.08,oak,b.wood());
    for(const s of [-1,1]){
      end.box(offset,y,s*(w/2+.033),len+.23,.39,.19,edge,b.wood(),theta);
      end.box(offset,y+.048,s*(w/2+.142),len+.26,.24,.045,cream,b.wood(),theta);
      // Peaked timber bracing at each gable.
      const peak=b.facade(x+s*w/2,z,s,0);
      if(side===1)peak.box(0,eave,0,2*d,.22,.23,oak,b.wood());
      const span=d*.54;
      peak.box(side*span/2,eave+.64,.07,hypot(span,1.26),.18,.16,oak,b.wood(),side*Math.atan2(1.26,span));
    }
  }
  end.box(0,ridge+.104,0,.36,.23,w+.4,edge);
  for(const s of [-1,1])end.box(0,(eave+ridge)/2,s*w/2,.25,ridge-eave,.24,oak);
}

function cabinPorch(b:Batch,entry:Facade,x:number,z:number){
  // The porch is suspended from the existing jambs. All braces fit above
  // standing height, with the original 2.4 m opening and front path clear.
  const side=b.facade(x,z);
  side.box(.831,3.279,0,2.058,.151,4.692,0x9e3821,white,-.167);
  side.box(1.841,3.126,0,.162,.292,4.85,oak);
  for(let i=-5;i<=5;i++)side.box(.819,3.377,.441*i,2.056,.066,.073,0xd96a40,white,-.167);
  entry.box(0,3.016,1.914,4.769,.088,.129,cream);
  for(const s of [-1,1]){
    side.box(.782,2.768,2.125*s,1.557,.168,.138,oak,b.wood(),.521);
    side.box(.841,3.127,2.125*s,1.896,.173,.222,oak,b.wood(),-.162);
    side.box(.831,3.266,2.37*s,2.097,.22,.115,cream,b.wood(),-.167);
    entry.box(s*2.113,2.646,.174,.253,.737,.297,oak);
    entry.box(s*2.125,2.454,.337,.21,.132,.087,iron);
    entry.box(s*2.125,2.454,.396,.072,.081,.086,brass,white,PI/4);
    entry.box(s*2.111,3.123,1.952,.242,.239,.069,iron);
    entry.box(s*2.111,3.123,1.997,.089,.089,.061,brass,white,PI/4);
    // Dark window shutters and a narrow sill at the existing openings.
    for(const offset of [-1,1]){
      const u=s*3.25+offset*1.112;
      entry.box(u,1.717,.294,.487,1.617,.157,0x244637);
      entry.panel(u,1.717,.384,.406,1.488,0x4c8461,planks);
      for(const k of [-1,1])entry.box(u,1.717+.574*k,.387,.495,.088,.058,0x254737);
    }
    entry.box(s*3.25,.921,.196,2.063,.149,.357,oak,b.wood());
  }
  // Brick courses and a vent cap over the original chimney.
  const brick=b.facade(x-1.9,z+2.8);
  for(let i=0;i<8;i++){
    const h=4.903+i*.278;
    brick.box(0,h,0,1.05,.264,1.171,[0xb75b36,0xa24c2e,0x944226][i%3],b.wood());
    const dx=i%2?.241:-.241;
    brick.panel(dx,h,.591,.032,.266,0x5e3b32);
  }
  brick.box(0,7.276,0,1.31,.227,1.392,0xe2b47c);
  brick.box(0,7.534,0,.961,.321,1.063,iron);
  brick.box(0,7.783,0,1.271,.166,1.369,0x512f24);
}

export function cabinDress(b:Batch,layout:Valley,names:Models){
  const bounds=layout.buildings_minxy_maxxy.cabin;
  const [x0,z0,x1,z1]=bounds,midX=(x0+x1)/2,midZ=(z0+z1)/2;
  // Keep just the structural wood, open door, floor, chimney and original
  // gables. The source furniture and opaque window inserts are not used.
  const structure=[0x6a3e2a,0xd9593d,0xa84d3c,0xd99652].map(k=>new T.Color(k));
  b.include(names.Building_Cabin,c=>!structure.some(k=>abs(c.r-k.r)+abs(c.g-k.g)+abs(c.b-k.b)<.016));
  const sides:[Facade,number,number,number[][],boolean?][]=[
    [b.facade(x1,midZ,1,0),z1-z0,.55,eastWindows,true],
    [b.facade(midX,z0,0,-1),x1-x0,.36,northWindows],
    [b.facade(midX,z1),x1-x0,.36,southWindows],
    [b.facade(x0,midZ,-1,0),z1-z0,.55,[]]
  ];
  for(const [f,width,t,windows,door] of sides){
    const slots=[...windows];
    if(door)slots.push(cabinDoor);
    slots.sort((a,b)=>a[0]-b[0]);
    let start=-width/2;
    function wall(a:number,end:number,l:number,h:number){
      if(end-a<.01||h-l<.01)return;
      f.box((a+end)/2,(l+h)/2,-t/2,end-a,h-l,t,edge);
      for(let i=0;i<12;i++){
        const bottom=Math.max(.22+i*.261,l),top=Math.min(.22+(i+1)*.261,h);
        if(top-bottom<.01)continue;
        const dy=top-bottom,y=(bottom+top)/2;
        const light=(.925+b.r()*.15)*(y<.55||y>3?.75:1);
        f.panel((a+end)/2,y,.012,end-a,dy-.006,0xd5894b,b.wood(),light);
        f.panel((a+end)/2,y,-t-.012,end-a,dy-.006,0xffb86c,b.wood(),light);
      }
    }
    for(const [u,w,y,half=windowHalfHeight] of slots){
      wall(start,u-w/2,.22,3.35);
      wall(u-w/2,u+w/2,.22,y-half);
      wall(u-w/2,u+w/2,y+half,3.35);
      start=u+w/2;
    }
    wall(start,width/2,.22,3.35);
    for(const [u,w,y] of windows){
      for(const side of [-1,1]){
        f.box(u+w*.5*side,y,-t/2,.135,1.61,t+.22,cream);
        f.box(u,y+.73*side,-t/2,w+.36,.14,t+.27,cream,b.wood());
      }
      f.box(u,y,-.04,w,.068,.17,cream);
      f.box(u,y,-.04,.078,1.33,.16,cream);
    }
  }
  const low=b.count();
  cabinRoof(b,bounds,0xb3422b);
  const floor=b.facade(midX,midZ),entry=b.facade(x1,midZ,1,0),inside=b.facade(x1-.55,midZ,-1,0);
  for(let i=0;i<38;i++){
    const d=(i+.5)*.316-6;
    for(let j=0;j<3;j++)floor.top((j-1)*4.67,.249,d,4.661,.311,0xdb995d,b.wood(),.78+.27*b.r());
  }
  for(const [f,width,t,windows,door] of sides){
    f.box(0,3.25,-t-.051,width,.28,.25,oak,b.wood());
    for(const side of [-1,1]){
      f.box(side*(door?width/4+.6:width/4),.365,-t-.02,door?width/2-1.2:width/2,.23,.14,oak,b.wood());
      f.box(side*(width/2-.53),1.78,-t-.079,.21,3.12,.17,oak);
      f.box(side*(width/2-.06),1.75,0,.25,3.15,.25,oak);
    }
    for(const [u,w,y] of windows){
      f.box(u,y-.83,-t-.08,w+.52,.13,.32,oak,b.wood());
      f.box(u,y+.946,-t-.13,w+1.01,.058,.079,iron);
      for(const side of [-1,1]){
        f.box(u+side*(w/2+.49),y+.949,-t-.13,.12,.12,.12,brass);
        // Pinched checks, four real folds per panel.
        for(let k=0;k<4;k++){
          const part=(s:number,v:number)=>f.point(u+side*(w*.5+.014+(s/4-.36)*(.51-.27*Number(v===1))),y+.9-.856*v,-t-.164+(s%2)*.094);
          for(let l=0;l<2;l++)b.quad([part(k,l+1),part(k+1,l+1),part(k+1,l),part(k,l)],0xffffff,[cloth[0]+k*58,cloth[1]+l*108,58,108],k%2?1.22:.91);
        }
        f.box(u+side*(w*.5+.056),y+.044,-t-.146,.29,.095,.081,brass);
      }
    }
  }
  for(const side of [-1,1]){
    // New jambs are outside the original 2.4 m opening.
    inside.box(side*1.315,1.72,.045,.21,2.99,.19,oak);
    inside.box(side*1.23,1.64,.157,.056,2.85,.06,cream);
    entry.box(1.32*side,1.68,.204,.22,3.08,.18,oak);
    inside.box(side*1.796,2.69,.1,1.15,.15,.21,oak,b.wood(),side*.81);
    for(const h of [.52,2.79]){
      inside.box(side*1.315,h,.168,.21,.18,.067,iron);
      inside.box(side*1.315,h,.211,.055,.055,.03,brass,white,PI/4);
    }
    for(const f of [entry,inside]){
      // Sconces have bright glass, blackened steel caps and handles.
      const u=1.83*side,h=2.11,d=f===entry?.275:.1;
      f.box(u,h,d,.24,.48,.15,iron);
      f.box(u,h+.26,d+.116,.052,.059,.36,iron);
      f.box(u,h-.02,d+.24,.18,.29,.16,0xffc041,white,0,3.8);
      for(const s of [-1,1]){
        f.box(u+.092*s,h-.02,d+.312,.025,.29,.024,iron);
        f.box(u,h-.02+.174*s,d+.24,.29,.066,.25,iron);
      }
    }
  }
  inside.box(0,3.153,.1,3.31,.27,.27,edge,b.wood());
  cabinPorch(b,entry,x1,midZ);
  // Pine relief above the front canopy.
  for(const s of [-1,1])entry.box(s*.867,4.128,.649,1.59,.17,.171,cream,b.wood(),s*.672);
  entry.box(0,4.032,.702,.108,.814,.107,cream);
  for(let j=0;j<3;j++)for(const s of [-1,1]){
    entry.box(s*(.152-.033*j),3.986+.203*j,.729,.486-.104*j,.119,.093,cream,white,-s*.72);
  }
  // Slatted roof underlay on the inside, trusses and black iron straps.
  for(const side of [-1,1]){
    const pitch=side*Math.atan2(2.35,6.475);
    inside.box(side*3,4.48,6.3,6.34,.113,13.6,0xb26f3a,b.wood(),-pitch);
    for(let i=0;i<5;i++){
      const d=.21+i*2.98;
      inside.box(side*3,4.352,d,6.4,.21,.18,oak,b.wood(),-pitch);
      inside.box(side*4.2,3.82,d,2.36,.19,.17,oak,b.wood(),-side*.57);
    }
  }
  for(let i=0;i<5;i++){
    const d=.21+i*2.98;
    inside.box(0,3.352,d,11.69,.25,.21,oak,b.wood());
    inside.box(0,4.36,d,.21,2.034,.23,oak);
    for(const u of [0,-3.27,3.27])inside.box(u,3.352,d,.245,.285,.256,iron);
  }
  // Retain the original door's stop angle, adding timber battens and latch.
  const door=b.facade(x1+.68,midZ+1.15,0,-1);
  for(const s of [-1,1]){
    for(const h of [.42,2.48])door.box(0,h,s*.093,1.99,.18,.056,0xa93c22,b.wood());
    door.box(0,1.45,s*.096,2.57,.135,.06,0xaa402b,b.wood(),.8);
    door.box(-.836,1.41,s*.155,.123,.31,.15,iron);
    door.box(-.836,1.41,s*.249,.137,.117,.076,brass);
  }
  return low;
}

// The lanterns and doorway are fixed. Approximate their diffuse bounce on
// cabin surfaces without adding point lights to the forest or a second pass.
export function cabinLight(base:T.MeshLambertMaterial,layout:Valley){
  const mat=base.clone();
  const entry=layout.nodes.H;
  if(effects)return effects.cabin(mat,entry);
  mat.customProgramCacheKey=()=> 'cabin-bounce';
  mat.onBeforeCompile=shader=>{
    const coords='varying vec3 cabin;\n';
    shader.uniforms.door={value:new T.Vector3(entry.x-96,0,entry.y-64)};
    shader.vertexShader=coords+'uniform vec3 door;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ncabin=position-door;');
    shader.fragmentShader=coords+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 p=vec3(-cabin.x,cabin.y,abs(cabin.z));
      float room=smoothstep(.0,.42,p.x)*(1.-smoothstep(13.43,14.,p.x))
                 *(1.-smoothstep(5.62,6.,p.z))*(1.-smoothstep(3.15,4.72,p.y));
      float nearFloor=1.-smoothstep(.27,.88,p.y);
      float nearTrim=1.-smoothstep(.09,.6,min(abs(p.z-5.64),abs(abs(p.x-7.)-6.45)));
      vec3 lamp=p-vec3(.96,2.11,1.83);
      float flame=1./(1.+6.*dot(lamp,lamp));
      vec2 opening=vec2(abs(cabin.z+.26*p.x),p.y+.64*p.x);
      float skylight=(1.-smoothstep(.98,1.88,opening.x))*(1.-smoothstep(1.96,3.22,opening.y));
      float spill=(1.-smoothstep(.34,1.21,abs(opening.x-3.25)))*(1.-smoothstep(.49,1.01,abs(opening.y-1.72)));
      vec3 shade=vec3(.68,.62,.62)*(1.-.56*nearTrim*nearFloor);
      vec3 bounce=(skylight+spill)*vec3(1.85,1.42,.83)+flame*vec3(2.87,1.41,.54);
      outgoingLight*=mix(vec3(1.),shade+bounce,room);
      outgoingLight+=room*flame*flame*vec3(.18,.064,.013);
      float grey=dot(outgoingLight,vec3(.2126,.7152,.0722));
      outgoingLight=mix(outgoingLight,vec3(grey),.22*room);
      #include <opaque_fragment>`);
  };
  return mat;
}

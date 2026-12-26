import {clamp} from '../core/math.ts';

type Part = 'face' | 'upper' | 'lower' | 'nose_transform';
type Adjustment = [x: number, y: number, scale: number];
export type Face = Record<Part, Adjustment> & {
  version: 1;
  eyes: number;
  mouth: number;
  nose: number;
  skin: number | string;
};

// Keep the picker and the game on the same sRGB wheel as DoudouFace/model/avatar.gd.
// IDs in the Godot version 1 configuration start at 1.
export const skins=[
  '#e93534','#e65f32','#eb8546','#f2b343',
  '#fdf552','#9ac656','#4da55b','#4ba59d',
  '#2f66ca','#6821d9','#9e26c8','#cf2f6f',
];

// Preserve the original 1-based swatch IDs. A custom skin stores its sRGB hex directly.
export function skinColor({skin}:Pick<Face,'skin'>){
  return typeof skin==='string'?skin:skins[skin-1];
}

// Each row keeps its own original save IDs, independent of button order.
export const expressionIds={
  eyes:[1,2,3,4,5,6,7,8,10],
  mouth:[1,2,3,4,5,6,7,8],
};

export function shuffleFace(face:Face,random=Math.random){
  const other=(index:number,count:number)=>(index+1+Math.floor(random()*(count-1)))%count;
  const {eyes,mouth}=expressionIds,pairs=mouth.length*eyes.length;
  const current=mouth.indexOf(face.mouth)+mouth.length*eyes.indexOf(face.eyes)+pairs*(face.nose-1);
  const next=other(current,pairs*4);
  face.mouth=mouth[next%mouth.length];
  face.eyes=eyes[Math.floor(next/mouth.length)%eyes.length];
  face.nose=1+Math.floor(next/pairs);
  const swatch=skins.indexOf(skinColor(face));
  face.skin=1+(swatch<0?Math.floor(random()*skins.length):other(swatch,skins.length));
}

// Maximum offsets in thousandths of body height, then maximum scale.
export const bounds: Record<Part, Adjustment>={
  face:[43,58,1.22],upper:[37,49,1.25],lower:[66,49,1.48],nose_transform:[59,50,1.5],
};

export function defaults(): Face {
  return {
    version:1,mouth:3,eyes:4,nose:1,skin:4,
    face:[0,0,1],upper:[0,0,1],lower:[0,0,1],nose_transform:[0,0,1],
  };
}

const numeric=(n:unknown):n is number=>typeof n==='number' && Number.isFinite(n);

export function normalizeFace(input: unknown): Face {
  const face=defaults();
  if(!input || typeof input!=='object')return face;
  const data=input as Record<string,unknown>;
  if(data.version!==face.version)return face;
  for(const key of ['mouth','eyes'] as const){
    if(!numeric(data[key]))continue;
    // v1 had ten choices in each row. Retired IDs keep the part default.
    const id=clamp(Math.trunc(data[key]),1,10);
    if(expressionIds[key].includes(id))face[key]=id;
  }
  if(numeric(data.skin))face.skin=clamp(Math.trunc(data.skin),1,skins.length);
  else if(typeof data.skin==='string'&&/^#[\da-f]{6}$/i.test(data.skin))face.skin=data.skin.toLowerCase();
  for(const part of Object.keys(bounds) as Part[]){
    const [x,y,scale]=bounds[part];
    const v=data[part];
    if(Array.isArray(v)&&v.length===3&&v.every(numeric)){
      face[part]=[clamp(v[0],-x,x),clamp(v[1],-y,y),clamp(v[2],.7,scale)];
    }
  }
  // Early eye sprites included a nose. Separate it and preserve its alignment.
  if(data.nose===undefined&&(face.eyes===2||face.eyes===6)){
    face.nose=face.eyes===2?3:2;
    face.nose_transform=[...face.upper];
  }else if(numeric(data.nose)){
    const id=Math.trunc(data.nose);
    face.nose=id>=1&&id<=4?id:1;
  }
  return face;
}

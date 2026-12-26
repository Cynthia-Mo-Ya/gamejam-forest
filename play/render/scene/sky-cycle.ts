import {Color,MathUtils} from '../../vendor/three.module.min.js';
import {dayPhase,dayPhases} from '../../../packages/gameplay/day-cycle.ts';
import type {daylight} from '../../../packages/gameplay/lighting-presets.ts';
import type {sceneLighting} from './lighting.ts';

type Preset=typeof daylight;
type FieldsOf<T>={[K in keyof Preset]:Preset[K] extends T?K:never}[keyof Preset];
type Sky=Omit<Preset,FieldsOf<string>>&Record<FieldsOf<string>,Color>;

// Decide the interpolation rule once. The same six colour objects are reused
// for the full transition, including the wrap from moonlight to morning.
const keys=Object.keys(dayPhases[0].values) as (keyof Preset)[];
const colors=keys.filter((key):key is FieldsOf<string>=>typeof dayPhases[0].values[key]==='string');
const values=keys.filter((key):key is FieldsOf<number>=>typeof dayPhases[0].values[key]==='number'&&key!=='azimuth');
function skyColors(preset:Preset):Sky{
  return {...preset,sunColor:new Color(preset.sunColor),ambientColor:new Color(preset.ambientColor),
    groundColor:new Color(preset.groundColor),skyColor:new Color(preset.skyColor),
    horizonColor:new Color(preset.horizonColor),fogColor:new Color(preset.fogColor)};
}

export function dayLighting(lighting:ReturnType<typeof sceneLighting>,daytime?:Partial<Preset>){
  const skies=dayPhases.map(({values},i)=>skyColors(i===0&&daytime?{...values,...daytime}:values));
  const mixed=skyColors(dayPhases[0].values);
  let previous:number|undefined;
  return (seconds:number)=>{
    const phase=dayPhase(seconds);
    if(phase===previous)return lighting.update();
    previous=phase;
    const index=Math.floor(phase),t=phase-index;
    const a=skies[index],b=skies[(index+1)%skies.length];
    if(!t)return lighting.apply(a);
    for(const key of colors)mixed[key].lerpColors(a[key],b[key],t);
    for(const key of values)mixed[key]=MathUtils.lerp(a[key],b[key],t);
    mixed.azimuth=a.azimuth+((b.azimuth-a.azimuth+540)%360-180)*t;
    mixed.fogEnabled=a.fogEnabled;
    mixed.shadows=a.shadows;
    lighting.apply(mixed);
  };
}

export type LightSettings=Sky|Preset;

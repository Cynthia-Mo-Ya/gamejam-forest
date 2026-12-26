import pets from '../../content/pets.json' with {type:'json'};
import {check,series,positive,label} from './content-check.ts';

// Hit times are measured from the first animation frame. Asset tests compare
// each event with the animation exported in actions.json.
export function readPets(items:typeof pets){
  return series('pets',items,(pet,field)=>{
    check(label(pet.id)&&/^[A-Z][a-zA-Z0-9]*$/.test(pet.id)&&label(pet.note),field+'.id/note');
    check(positive(pet.duration)&&positive(pet.surfaceZ)&&positive(pet.damage)&&
      Number.isInteger(pet.damage),field+'.duration/surfaceZ/damage');
    check(Array.isArray(pet.hits)&&pet.hits.length>0,field+'.hits');
    let previous=-1;
    for(const hit of pet.hits){
      check(hit.length===3&&hit.every(Number.isFinite)&&hit[0]>=0&&
        hit[0]>previous&&hit[0]<=pet.duration,field+'.hits');
      previous=hit[0];
    }
  });
}
export const petCatalog=readPets(pets);
export const workers=Object.fromEntries(petCatalog.map(p=>[p.id,p]));
export const showCompanion=(s:{pet?:string;shop?:string;driving?:boolean;passenger?:unknown;rideHome?:unknown})=>!!s.pet&&!s.shop&&!s.driving&&!s.passenger&&!s.rideHome;
export const petScale=1.46;
export const petSize=(id:string)=>id==='Naiwa'?1:.85;
// The player-sized clearance would put the smaller raccoon's paws out of reach.
export const petRadius=(id:string)=>.28*petSize(id);

// Build time only. Keep the original GLBs intact for editing and development.
import {ok} from 'node:assert/strict';
import sharp from 'sharp';
import {petCatalog} from '../../packages/gameplay/pet-catalog.ts';
import {packCoatedRig} from '../bears/pack.mjs';

async function petJPEG(bytes,mimeType){
  ok(mimeType==='image/png'||mimeType==='image/jpeg','Expected an embedded pet albedo');
  return sharp(bytes).resize(768,768,{fit:'inside',withoutEnlargement:true})
    .removeAlpha().jpeg({quality:87,chromaSubsampling:'4:4:4',mozjpeg:true}).toBuffer();
}

export async function packPets(options){
  const pets={};
  for(const {id} of petCatalog){
    const rig=await packCoatedRig(`assets/pets/${id}.glb`,options,petJPEG);
    for(const name of ['Idle','Work']){
      ok(rig.clips.some(clip=>clip.name===name&&clip.duration>0),`Missing ${name} for ${id}`);
    }
    pets[id]=rig;
  }
  return pets;
}

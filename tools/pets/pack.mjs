// Build time only. Keep the original GLBs intact for editing and development.
import {ok} from 'node:assert/strict';
import {createRequire} from 'node:module';
import {petCatalog} from '../../play/pet-catalog.mjs';
import {packCoatedRig} from '../bears/pack.mjs';

const require=createRequire(import.meta.url);
const sharp=require(require.resolve('sharp',{paths:[
  '.work/pet-deps', '.work/bears/variants-deps'
]}));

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

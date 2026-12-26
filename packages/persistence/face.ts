import {normalizeFace, defaults} from '../gameplay/face-config.ts';

type StoragePort = Pick<Storage,'getItem' | 'setItem'>;
const storageKey='timber-valley.doudou-face.v1';

// Embedded browsers may deny even reading the localStorage property.
export function loadFace(storage?: Pick<StoragePort,'getItem'>){
  try{
    const saved=(storage??globalThis.localStorage).getItem(storageKey);
    return saved ? normalizeFace(JSON.parse(saved)) : defaults();
  }catch{
    return defaults();
  }
}

export function saveFace(config: unknown,storage?: Pick<StoragePort,'setItem'>){
  try{
    (storage??globalThis.localStorage).setItem(storageKey,JSON.stringify(normalizeFace(config)));
    return true;
  }catch{
    return false;
  }
}

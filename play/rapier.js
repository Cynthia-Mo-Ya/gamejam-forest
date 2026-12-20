import * as R from './vendor/rapier.min.js';
import {rapierWorld} from './rapier-world.js';
import {rapierBytes} from './rapier-bytes.js';

export async function initRapier(){
  await R.init(await rapierBytes());
  return rapierWorld(R);
}

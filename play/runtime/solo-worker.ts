import type {SoundEvent} from '../../packages/core/sound-events.ts';
import {editLocal, type DevChange} from '../../packages/simulation/dev-commands.ts';
import {initRapier} from '../../packages/physics/rapier.ts';
import {createSim} from '../../packages/simulation/sim.ts';
import {soloTicks} from '../../packages/simulation/solo-ticks.ts';
import {apply} from '../../packages/persistence/solo-record.ts';
import {cabinMirror, mirrorEntrance} from '../../packages/gameplay/cabin-mirror.ts';
import type {Command, Reply, Setup} from './solo-channel.ts';

declare const __DEV_TOOLS__: boolean;
async function initialize(data: Setup) {
  const cues: SoundEvent[] = [];
  const sim = createSim(data.terrain, (...args) => cues.push(args), Math.random, await initRapier());
  apply(sim, data.record);
  sim.state.tutorial = data.tutorial;
  sim.state.thirdPerson = data.thirdPerson;
  const mirror = data.studio && cabinMirror(sim.layout);
  if (mirror) {
    Object.assign(sim.state, mirrorEntrance(mirror));
    sim.step(0);
  }
  sim.physics.prepare();
  cues.length = 0;
  return {
    ...soloTicks(sim,cues),
    edit: typeof __DEV_TOOLS__==='undefined'||__DEV_TOOLS__
      ? (change:DevChange)=>editLocal(sim,change) : undefined
  };
}

let ticks: Awaited<ReturnType<typeof initialize>> | undefined;
const reply = (message: Reply) => self.postMessage(message);
self.onmessage = async ({data}: MessageEvent<Command>) => {
  try {
    if (data.type === 'init') {
      ticks = await initialize(data);
      reply({type:'ready', delta:ticks.capture()});
    } else if (!ticks) {
      throw Error('单人模拟尚未初始化');
    } else if (data.type === 'edit') {
      if(ticks.edit)reply({type:'edited',ok:ticks.edit(data.change),delta:ticks.capture()});
    } else if (data.type === 'resume') {
      ticks.resume();
    } else {
      reply({type:'frames', frames:ticks.run(data)});
    }
  } catch (error) {
    reply({type:'error', message:String(error)});
  }
};

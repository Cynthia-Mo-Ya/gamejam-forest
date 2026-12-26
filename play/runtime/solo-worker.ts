import {initRapier} from '../../packages/physics/rapier.js';
import {createSim} from '../../packages/simulation/sim.js';
import {soloTicks} from '../../packages/simulation/solo-ticks.ts';
import {apply} from '../../packages/persistence/solo-record.ts';
import {cabinMirror, mirrorEntrance} from '../../packages/gameplay/cabin-mirror.ts';
import type {Command, Reply, Setup} from './solo-channel.ts';

async function initialize(data: Setup) {
  const cues: unknown[][] = [];
  const sim = createSim(data.terrain, (...args: unknown[]) => cues.push(args), Math.random, await initRapier());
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
  return soloTicks(sim, cues);
}

let ticks: ReturnType<typeof soloTicks> | undefined;
const reply = (message: Reply) => self.postMessage(message);
self.onmessage = async ({data}: MessageEvent<Command>) => {
  try {
    if (data.type === 'init') {
      ticks = await initialize(data);
      reply({type:'ready', delta:ticks.initial()});
    } else if (!ticks) {
      throw Error('单人模拟尚未初始化');
    } else if (data.type === 'resume') {
      ticks.resume();
    } else {
      reply({type:'frames', frames:ticks.run(data)});
    }
  } catch (error) {
    reply({type:'error', message:String(error)});
  }
};

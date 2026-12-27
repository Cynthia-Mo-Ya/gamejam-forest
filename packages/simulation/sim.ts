import type {Cue} from '../core/sound-events.ts';
import type {WorldConstructor} from '../physics/rapier.ts';
import type {GameMap} from './state.ts';
import {createSession} from './sim-session.ts';
import {createPrompts} from './sim-prompts.ts';

export type Simulation=ReturnType<typeof createSession>;

// Local play and client prediction share the same visible cues.
export function createSim(terrain:GameMap,cue?:Cue,random?:()=>number,PhysicsWorld?:WorldConstructor){
  return createSession(terrain,{cue,random,PhysicsWorld,prompts:createPrompts});
}

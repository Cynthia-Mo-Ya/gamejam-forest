import type {SoundEvent} from '../core/sound-events.ts';
import type {Controls} from '../core/controls.ts';
import {tickSeconds} from '../core/game-clock.ts';
import {viewWriter, type ViewDelta} from './view-delta.ts';

export type Buttons = Controls<number>;
export type TickView = {delta: ViewDelta; cues: SoundEvent[]};
export interface SoloInput {
  type: 'step';
  inputs: Buttons[];
  skipTutorial: boolean;
}

interface Simulation {
  state: Parameters<typeof viewWriter>[0] & {
    carrying: object | null;
    tutorial: boolean;
    openMirror?: boolean;
  };
  step(dt: number, input: Controls): void;
}

// Input lives on the browser clock. One reply contains all fixed ticks for
// a frame, including short-lived events. Never run extra ticks while paused.
export function soloTicks(sim: Simulation, cues: SoundEvent[]) {
  const {state} = sim;
  const writer = viewWriter(state);
  let mirror = false;
  return {
    capture: writer.capture,
    resume() { mirror = false; },
    run({inputs, skipTutorial}: SoloInput) {
      const frames: TickView[] = [];
      if (skipTutorial) state.tutorial = false;
      for (const input of inputs) {
        if (mirror) break;
        const {woodLog, ...actions} = input;
        const controls: Controls = actions;
        // A press on a released log must not throw the next log picked up.
        if (woodLog !== undefined && state.carrying && writer.id(state.carrying) === woodLog) {
          controls.woodLog = state.carrying;
        }
        sim.step(tickSeconds, controls);
        frames.push({delta: writer.capture(), cues: cues.splice(0)});
        mirror = !!state.openMirror;
      }
      return frames;
    }
  };
}

import type {DevChange} from '../../packages/simulation/dev-commands.ts';
import type {Controls} from '../../packages/core/controls.ts';
import type {Command, Reply} from './solo-channel.ts';
import {viewReader, type ViewDelta} from '../../packages/simulation/view-delta.ts';
import type {Buttons} from '../../packages/simulation/solo-ticks.ts';
import {snapshot,type SaveSource} from '../../packages/persistence/solo-record.ts';

declare const __DEV_TOOLS__: boolean;
declare const __SOLO_WORKER_URL__: string;
type State = SaveSource & Parameters<typeof viewReader>[0] & {tutorial: boolean; thirdPerson: boolean};
type Sim = {state: State; layout: {paperArt?: unknown}; physics: {reset(): void}};
export type ApplyTick = (controls: Controls, update: () => void, cues: unknown[][]) => void;

export interface SoloThread {
  readonly ready: boolean;
  edit?(change: DevChange): Promise<boolean>;
  tick(input: Controls): void;
  flush(): void;
  receive(apply: ApplyTick): void;
  resume(): void;
  stop(): void;
}

export function prepareSolo(sim: Sim, studio: boolean, onCrash: (message: string) => void) {
  const {state} = sim;
  let reader: ReturnType<typeof viewReader>;
  const flight: Controls[][] = [];
  const completed: Extract<Reply,{type:'frames'|'edited'}>[] = [];
  const edits: ((ok:boolean)=>void)[]=[];
  let queue: Controls[] = [];
  let waiting = 0;
  let closed = false;
  let worker: Worker;
  const post = (command: Command) => worker.postMessage(command);
  const stop = () => {
    closed = true;
    worker?.terminate();
    for(const resolve of edits.splice(0))resolve(false);
  };

  function start(initial: ViewDelta): SoloThread | null {
    if (closed) return null;
    sim.physics.reset();
    reader = viewReader(state);
    reader.apply(initial);
    return {
      // Backpressure bounds both memory and input latency on a slow device.
      // Do not drain edge-triggered keys from the HUD until there is room.
      get ready() {return waiting + queue.length < 6;},
      edit: typeof __DEV_TOOLS__==='undefined'||__DEV_TOOLS__ ? change=>{
        if(closed)return Promise.resolve(false);
        return new Promise<boolean>(resolve=>{
          edits.push(resolve);
          post({type:'edit', change});
        });
      } : undefined,
      tick(input: Controls) {queue.push(input);},
      flush() {
        if (!queue.length || closed) return;
        const inputs: Buttons[] = queue.map(({woodLog,...rest}) => ({
          ...rest, woodLog: woodLog ? reader.id(woodLog) : undefined
        }));
        waiting += queue.length;
        flight.push(queue);
        queue = [];
        post({type:'step', inputs, skipTutorial: !state.tutorial});
      },
      receive(apply: ApplyTick) {
        for (const message of completed) {
          // Commands cannot overtake the final walking frame before pause.
          if(message.type==='edited'){
            reader.apply(message.delta);
            edits.shift()?.(message.ok);
            continue;
          }
          const {frames}=message;
          const inputs = flight.shift()!;
          waiting -= inputs.length;
          frames.forEach(({delta, cues}, i) => apply(inputs[i], () => reader.apply(delta), cues));
        }
        completed.length = 0;
      },
      resume() {post({type:'resume'});},
      stop
    };
  }

  return new Promise<null | (() => ReturnType<typeof start>)>(resolve => {
    const timer = setTimeout(() => fail('启动超时'), 12000);
    function fail(message: string) {
      if (closed) return;
      clearTimeout(timer);
      stop();
      if (reader) return onCrash(message);
      console.warn('模拟线程不可用，使用单线程模式', message);
      resolve(null);
    }
    try {
      const url = typeof __SOLO_WORKER_URL__ === 'string' ? __SOLO_WORKER_URL__ : '/play/runtime/solo-worker.ts';
      worker = new Worker(url, {type: 'module', name: 'valley-solo'});
      worker.onerror = event => {event.preventDefault(); fail(event.message);};
      worker.onmessageerror = () => fail('无法读取模拟数据');
      worker.onmessage = ({data}: MessageEvent<Reply>) => {
        if (data.type === 'error') return fail(data.message);
        if (data.type === 'ready') {
          clearTimeout(timer);
          resolve(() => start(data.delta));
        } else completed.push(data);
      };
      const {paperArt, ...terrain} = sim.layout;
      post({
        type:'init', terrain, record:snapshot(state, 'current'), studio,
        tutorial:state.tutorial, thirdPerson:state.thirdPerson
      });
    } catch (error) {fail(String(error));}
  });
}

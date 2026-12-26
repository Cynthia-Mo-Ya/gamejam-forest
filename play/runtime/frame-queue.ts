// Check the age of submitted work without waiting on the main thread.
// No timer drives the game. WebGL backends use the browser's own pacing.
import type {Renderer} from './renderer.ts';
interface FrameSource {
  backend?: {isWebGPUBackend?: boolean; device?: {queue: {onSubmittedWorkDone(): Promise<unknown>}}};
}
export type FrameRenderer = Renderer | FrameSource;
// Three exposes the device on its native backend after init(). Its public
// base Backend type also covers WebGL and does not declare that field.
export function deviceQueue(renderer:FrameRenderer){
  if(!('backend' in renderer))return;
  const backend=renderer.backend as FrameSource['backend'];
  if(backend?.isWebGPUBackend)return backend.device?.queue;
}
export function frameQueue(renderer: FrameRenderer){
  const queue=deviceQueue(renderer);
  if(!queue)return null;
  const pending: number[]=[];
  let last=-Infinity,skipped=false;
  function completed(){pending.shift()}
  return {
    submitted(now: number){
      // Sample at most once per ~16 ms, even in an uncapped browser.
      if(now-last<16)return;
      last=now;
      pending.push(now);
      queue.onSubmittedWorkDone().then(completed,completed);
    },
    busy(now: number){
      // A single slow submission isn't a backlog. Let multiple late
      // batches catch up for one refresh. Only skip consecutive draws
      // when the device is still more than five samples behind.
      const age=pending.length>1?now-pending[0]:0;
      skipped=age>=(skipped?80:32);
      return skipped;
    }
  };
}

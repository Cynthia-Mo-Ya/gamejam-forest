// Check the age of submitted work without waiting on the main thread.
// No timer drives the game. WebGL backends use the browser's own pacing.
export function frameQueue(renderer){
  if(!renderer.backend?.isWebGPUBackend)return null;
  const queue=renderer.backend.device.queue;
  const pending=[];
  let last=-Infinity,skipped=false;
  function completed(){pending.shift()}
  return {
    submitted(now){
      // Sample at most once per ~16 ms, even in an uncapped browser.
      if(now-last<16)return;
      last=now;
      pending.push(now);
      queue.onSubmittedWorkDone().then(completed,completed);
    },
    busy(now){
      // A single slow submission isn't a backlog. Let multiple late
      // batches catch up for one refresh. Only skip consecutive draws
      // when the device is still more than five samples behind.
      const age=pending.length>1?now-pending[0]:0;
      skipped=age>=(skipped?80:32);
      return skipped;
    }
  };
}

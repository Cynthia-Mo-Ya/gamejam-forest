// The editor and tools need a synchronous build. The game consumes the
// same generator in batches, preserving object order and random samples.
export function buildNow<T>(steps: Iterator<unknown,T>){
  let step;
  do{step=steps.next()}while(!step.done);
  return step.value;
}

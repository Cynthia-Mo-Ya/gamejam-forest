// Gameplay stays at the original 60 Hz. Log physics has its own 90 Hz
// accumulator. Sampling controls *inside* the tick consumes a click once,
// even if a frame has zero or several updates.
export const tickSeconds=1/60;
const maxTicks=6;

/** @param {(seconds:number) => boolean | void} tick Return false to suspend. */
export function gameClock(tick: (seconds: number) => boolean | void){
  let remainder=0;
  function reset(){remainder=0}
  return {
    reset,
    get alpha(){return remainder},
    /** @param {number} elapsed Seconds since the last displayed frame. */
    advance(elapsed: number){
      if(!Number.isFinite(elapsed)||elapsed<=0)return 0;
      remainder+=Math.min(maxTicks,elapsed/tickSeconds);
      const steps=Math.floor(remainder+1e-9);
      remainder=Math.max(0,remainder-steps);
      for(let i=1;i<=steps;i++){
        if(tick(tickSeconds)===false){
          reset();
          return i;
        }
      }
      return steps;
    }
  };
}

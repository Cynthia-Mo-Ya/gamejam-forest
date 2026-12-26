// Gameplay stays at 60 Hz. The log solver advances independently at 90 Hz.
export const tickSeconds=1/60;
export const maxTicks=6;

// Count elapsed ticks once, retaining only the fractional part. The server
// can spend this budget on queued controls. A renderer also needs the fraction.
export function stepBudget(){
  let remainder=0;
  return {
    reset(){remainder=0},
    get alpha(){return remainder},
    take(elapsed:number){
      if(!Number.isFinite(elapsed)||elapsed<=0)return 0;
      remainder+=Math.min(maxTicks,elapsed/tickSeconds);
      const steps=Math.floor(remainder+1e-9);
      remainder=Math.max(0,remainder-steps);
      return steps;
    }
  };
}

// Sample controls inside each tick so a click is consumed exactly once,
// including frames with zero or several updates.
export function gameClock(tick:(seconds:number)=>boolean|void){
  const budget=stepBudget();
  return {
    reset:budget.reset,
    get alpha(){return budget.alpha},
    advance(elapsed:number){
      const steps=budget.take(elapsed);
      for(let i=1;i<=steps;i++){
        if(tick(tickSeconds)===false){
          budget.reset();
          return i;
        }
      }
      return steps;
    }
  };
}

import {maxTicks,stepBudget,tickSeconds} from '../packages/core/game-clock.ts';
import {batchSize} from '../packages/protocol/input.ts';

// A packet carries three past inputs. When the connection jitters, up to
// two recently unused server ticks may be consumed per turn. Only a backlog
// larger than two packets can carry unused time into another turn.
// Idle menus cannot bank ticks, and a slow frame still has the global cap.
export function inputClock(consume:(dt:number)=>void,onIdle:(dt:number)=>void){
  const budget=stepBudget();
  const idleLimit=Math.round(.2/tickSeconds);
  let missed=0;
  return (elapsed:number,queued:number)=>{
    const due=budget.take(elapsed);
    if(!due)return;
    const extra=missed>=idleLimit?0:Math.min(missed,batchSize-1);
    const count=Math.min(queued,due+extra,maxTicks);
    for(let i=0;i<count;i++)consume(tickSeconds);
    if(!count)missed+=due;
    else if(queued>batchSize*2 && missed<idleLimit)missed=Math.max(0,missed+due-count);
    else missed=Math.max(0,due-count);
    const idle=Math.min(due,missed-idleLimit);
    for(let i=0;i<idle;i++)onIdle(tickSeconds);
  };
}

import {batchSize,InputBuffer,type Input} from '../packages/protocol/input.ts';

const limit=18;

// Preserve a one-tick action together with its original target and sequence.
// Held controls and continuous camera/axis changes can be replaced sooner.
function isTap(i:Input){
  return i.jump||i.strike||i.released||i.snap||i.board||i.trade||i.pet||i.wood||
    i.dodge||i.returnHome||i.camera||i.reset||i.cable||i.cancel||i.map||
    i.attack||i.woodRelease!=null||i.bet!=null;
}

export class PlayerInputs {
  private readonly incoming:InputBuffer;
  private readonly pending:{seq:number;input:Input}[]=[];
  dropped=0;
  constructor(treeCount:number,bearCount:number){
    this.incoming=new InputBuffer(treeCount,bearCount);
  }
  get latest(){return this.incoming.latest}
  get length(){return this.pending.length}
  discard(){this.dropped+=this.pending.length;this.pending.length=0}
  next(){return this.pending.shift()}

  accept(packet:unknown){
    // Validate the complete packet and its sequence before evicting any
    // previously accepted input. Only the server decides what to simulate.
    if(!this.incoming.accept(packet))return false;
    const queue=this.pending;
    while(this.incoming.length)queue.push(this.incoming.next()!);
    while(queue.length>limit){
      // Keep the latest batch. After two windows even taps lose priority.
      const end=queue.length-batchSize;
      let discard=0;
      while(discard<end&&this.latest-queue[discard].seq<2*limit&&isTap(queue[discard].input))discard++;
      queue.splice(discard===end?0:discard,1);
      this.dropped++;
    }
    return true;
  }
}

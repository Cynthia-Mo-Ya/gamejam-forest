// Keep clock probes separate from simulation confirmations. The reliable channel delivers an
// ordered stream, so even a very late reply is not evidence of packet loss.
const limit=20;
const ms=(value:number|undefined)=>value===undefined?'—':Math.round(value);
function p95(values:number[]){
  return values.length?values.sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]:undefined;
}

export function networkMonitor(){
  const probes:{sent:number;rtt?:number}[]=[];
  // One timestamp per simulation tick. Match the exact sequence even if
  // the server confirms several batches at once or trims its input queue.
  const times=new Float64Array(256);
  const confirmations=new Float32Array(128);
  let latest=0,confirmed=0,count=0,skipped=0;
  function reset(){
    probes.length=0;
    latest=confirmed=count=skipped=0;
    times.fill(-1);
  }
  reset();
  return {
    reset,
    probe(sent:number){
      if(probes.length===limit)probes.shift();
      probes.push({sent});
    },
    reply(sent:number,now:number){
      const probe=probes.find(p=>p.sent===sent);
      if(probe&&probe.rtt===undefined&&now>=sent)probe.rtt=now-sent;
    },
    input(first:number,length:number,now:number){
      if(!latest)confirmed=first-1;
      latest=first+length-1;
      for(let id=first;id<=latest;id++)times[id%times.length]=now;
    },
    confirm(seq:number,now:number,dropped=0){
      skipped=dropped;
      if(seq<=confirmed||seq>latest)return;
      confirmed=seq;
      const sent=times[seq%times.length];
      if(latest-seq<times.length&&sent>=0&&sent<=now)
        confirmations[count++%confirmations.length]=now-sent;
    },
    report(now:number,buffered:number){
      const replies:number[]=[];
      let delayed=0,total=0,difference=0;
      for(const {sent,rtt} of probes){
        if(rtt!==undefined){
          if(replies.length)difference+=Math.abs(rtt-replies[replies.length-1]);
          replies.push(rtt);
        }else if(now-sent<1000)continue;
        total++;
        if((rtt??now-sent)>=1000)delayed++;
      }
      const stale=probes.some(p=>p.rtt===undefined&&now-p.sent>=1000);
      const current=stale?'超时':ms(replies.at(-1));
      const jitter=replies.length>1?ms(difference/(replies.length-1)):'—';
      const ack=p95(Array.from(confirmations.subarray(0,Math.min(count,confirmations.length))));
      count=0;
      return 'RTT '+current+' · P95 '+ms(p95(replies))+' · 抖动 '+jitter+' ms'+
        '\n≥1秒 '+delayed+'/'+total+' · 确认 P95 '+ms(ack)+' ms'+
        '\n待确认 '+(latest-confirmed)+' · 跳过 '+skipped+' 步 · 排队 '+(buffered/1000).toFixed(1)+' KB';
    },
  };
}

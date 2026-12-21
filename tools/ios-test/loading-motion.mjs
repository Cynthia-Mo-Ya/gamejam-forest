// Offline analysis for --capture. The compositor can animate the HTML
// loader while WebKit's JavaScript thread is busy. Decode in display order
// with the original PTS, without interpolating or duplicating frames.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const file=resolve(process.argv[2]||'.work/ios/player-loading.mov');
assert.match(file,/\.mov$/i);
const timestamps=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v:0',
  '-show_frames','-show_entries','frame=best_effort_timestamp_time','-of','json',file],
  {encoding:'utf8',maxBuffer:16*1024**2})).frames.map(f=>Number(f.best_effort_timestamp_time));
const size=168*136;
const decoder=spawn('ffmpeg',['-nostdin','-v','error','-i',file,'-an','-vf',
  'crop=trunc(ih*0.64/2)*2:trunc(ih*0.52/2)*2,scale=168:136:flags=area,format=gray',
  '-enc_time_base:v','1:1200','-fps_mode','passthrough','-f','rawvideo','-'],
  {stdio:['ignore','pipe','inherit']});
const done=once(decoder,'close');
let index=0,tail=Buffer.alloc(0),previous;
const paper=[],motion=[];
for await(const chunk of decoder.stdout){
  // Retain only one frame of pixels, even for long cold starts.
  tail=tail.length?Buffer.concat([tail,chunk]):chunk;
  while(tail.length>=size){
    const frame=tail.subarray(0,size),time=timestamps[index++];
    tail=tail.subarray(size);
    let beige=0,ink=0,changed=0;
    for(let i=0;i<size;i++){
      if(frame[i]>220&&frame[i]<246)beige++;
      if(frame[i]<193)ink++;
      if(previous&&Math.abs(frame[i]-previous[i])>15)changed++;
    }
    // Ignore the host's initial blank surface and the reveal/menu.
    if(beige/size>.62&&ink/size>.012){
      paper.push(time);
      if(!motion.length||changed>=6)motion.push(time);
    }
    previous=frame;
  }
}
assert.equal((await done)[0],0,'ffmpeg failed');
assert.equal(index,timestamps.length);
assert.equal(tail.length,0);
assert.ok(paper.length>1,'No paper animation in this capture');
function timing(times){
  const ms=times.slice(1).map((time,i)=>Math.round((time-times[i])*1000)).sort((a,b)=>b-a);
  return {frames:times.length,p99:ms[Math.floor(ms.length/100)]??null,
    over100:ms.filter(n=>n>100).length,max:ms[0]??null};
}
const result={seconds:+(paper.at(-1)-paper[0]).toFixed(3),capture:timing(paper),motion:timing(motion)};
console.table({capture:result.capture,motion:result.motion});
await writeFile(file.replace(/\.mov$/i,'.motion.json'),JSON.stringify(result,null,2)+'\n');

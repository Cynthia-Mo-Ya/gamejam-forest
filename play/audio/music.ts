type Schedule=(name:string,level:number,rate:number,pan:number,at:number,hold?:number)=>void;

// 豆豆谷 · 松果小跑. Each bar is eight swung eighths. Digits are scale
// degrees (1 = G4, 8 = G5), dots are rests and dashes hold the recorder.
const tune=[
  ['G','35.65.23'], ['D','2-..0.2.'], ['e','35.65.31'], ['b','2-..5-..'],
  ['C','.46.8-64'], ['G','3.5-..31'], ['a','2.4.36.4'], ['D','2-...012'],
  ['G','35.65.23'], ['D','2-..0.2.'], ['e','35.68.65'], ['b','3-..2-..'],
  ['C','4.6-8.64'], ['G','5.3.1-..'], ['D','2.40.2.0'], ['G','1-......'],
  ['C','6--.56.8'], ['C','4-...346'], ['b','5--.35.7'], ['e','3-....23'],
  ['a','4.26..42'], ['e','3.15..31'], ['a','2-..4.6.'], ['D','5-...012'],
  ['G','35.65.23'], ['D','2.40.2..'], ['e','35.68.65'], ['b','3-..2-..'],
  ['C','.46.8-64'], ['G','5.31..53'], ['a','4.2.1.23'], ['D','2-..0.2.']
];

// Root, alternate bass, then a close three-string voicing, in scale degrees.
const chords:Record<string,number[]>={
  G:[1,5,3,5,8], D:[-2,2,2,4,7], e:[-1,3,3,5,8],
  b:[3,0,3,5,7], C:[4,1,4,6,8], a:[2,-1,4,6,8]
};
const major=[0,2,4,5,7,9,11],minor=[0,2,3,5,7,8,10],harmonic=[0,2,3,5,7,8,11];
const roots={pizz:43,uke:62,marimba:69,recorder:72,chime:86};

function arrange(play:Schedule,step:number,at:number,beat:number,chase:boolean){
  const bar=Math.floor(step/8),i=step%8;
  const [symbol,line]=tune[bar],chord=chords[symbol];
  const scale=chase?(symbol==='D'?harmonic:minor):major;
  function note(name:keyof typeof roots,degree:number,octave:number,gain:number,pan:number,delay=0,hold?:number){
    const pitch=(chase?69:67)+scale[(degree+6)%7]+12*(octave+Math.floor((degree-1)/7));
    play(name,gain,2**((pitch-roots[name])/12),pan,at+delay,hold);
  }

  // Keep the hook across the key change. The recorder answers the mallets.
  const lead=line[i];
  if(lead!=='.'&&lead!=='-'){
    const flute=bar>=16&&bar<24||bar%4===1||bar%4===3;
    const accent=i%2?.81:1;
    if(flute){
      let length=1;
      while(line[i+length]==='-')length++;
      note('recorder',+lead,0,.37*accent,.14,0,beat*(length*.5-.13));
    }else note('marimba',+lead,0,.83*accent,-.09);
    if((i===0&&bar%4===0)||lead==='8')note('chime',+lead,1,.18,.44,.012);
  }

  // A skipping bass and a lightly rolled offbeat strum. While running,
  // the bass doubles its steps and a short picked figure fills the gaps.
  if(i%4===0)note('pizz',chord[i/4],-2,i?.73:.91,0,0,beat*(chase?.6:1.12));
  if(chase&&i%4===2)note('pizz',chord[0],-1,.5,0,0,beat*.45);
  if(i===2||i===6){
    for(let j=0;j<3;j++)note('uke',chord[2+j],-1,i===2?.46:.39,-.32,j*.012,beat*.48);
    if(chase||bar%2===0)play('block',chase?.27:.16,i===2?1:.86,.31,at);
  }else if(chase&&i%2){
    note('uke',chord[[2,3,4,3][(i-1)/2]],-1,.52,.32,.006,beat*.3);
  }
  if(chase||i%2)play('shaker',i%2?.24:.13,i%4===3?1.09:.94,.41,at+.008);
  if(chase&&(i%4===0||i===7))play('tom',i===7?.29:.58,i===7?1.32:1,0,at);
}

// Schedule against the audio clock. A slow visual frame must never fire
// a backlog of missed notes or move a transition back to the first bar.
export function createScore(play:Schedule){
  let step=0,next=0,bpm=104;
  return function update(now:number,chase:boolean){
    if(next<=now)next=now+.025;
    while(next<now+.22){
      const target=chase?150:104;
      bpm+=Math.sign(target-bpm)*Math.min(Math.abs(target-bpm),chase?16:6);
      const beat=60/bpm,swing=chase?.51:.57;
      arrange(play,step,next,beat,chase);
      next+=beat*(step%2?1-swing:swing);
      step=(step+1)%(8*tune.length);
    }
  };
}

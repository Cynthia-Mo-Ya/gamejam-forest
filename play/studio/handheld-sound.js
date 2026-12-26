// Original handheld one-shots have their own mute control and pitch changes.
export function handheldSound(clips){
  const players=new Map();
  let lastTick=-Infinity;
  function stop(){
    for(const player of players.values())player.pause();
  }
  function play(name,pitch=1,gain=0){
    if(name==='tick'){
      const now=performance.now();
      if(now-lastTick<82)return;
      lastTick=now;
    }
    if(!players.has(name)){
      const audio=new Audio(clips[name]);
      audio.preservesPitch=false;
      players.set(name,audio);
    }
    const audio=players.get(name);
    audio.volume=10**((gain-4.5)/20);
    audio.currentTime=0;
    audio.playbackRate=pitch;
    audio.play().catch(()=>{});
  }
  return {play,stop};
}

// Original handheld one-shots have their own mute control and pitch changes.
export function handheldSound(clips:Record<string,string>){
  const players=new Map<string,HTMLAudioElement>();
  let lastTick=-Infinity;
  function stop(){
    for(const player of players.values())player.pause();
  }
  function play(name:string,pitch=1,gain=0){
    if(name==='tick'){
      const now=performance.now();
      if(now-lastTick<82)return;
      lastTick=now;
    }
    let audio=players.get(name);
    if(!audio){
      audio=new Audio(clips[name]);
      audio.preservesPitch=false;
      players.set(name,audio);
    }
    audio.volume=10**((gain-4.5)/20);
    audio.currentTime=0;
    audio.playbackRate=pitch;
    audio.play().catch(()=>{});
  }
  return {play,stop};
}

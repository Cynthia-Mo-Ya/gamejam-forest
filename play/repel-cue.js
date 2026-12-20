const finiteUnit=value=>Number.isFinite(value)&&value>=0&&value<=1;

// The world owns projection. The HUD only decides whether that projected
// point is useful as an immediate input cue.
export function repelCueState(state={},live=false,reading=false){
  const head=state.headScreen;
  // In first person the avatar is intentionally absent from the camera, so
  // retain the cue beside the centre reticle rather than dropping the warning.
  const reticleFallback=state.thirdPerson===false&&!finiteUnit(head?.x);
  const visible=!!live&&!reading&&!state.rideHome&&!state.driving&&
    !state.carrying&&!state.mapOpen&&!state.shop&&!!state.repelPrompt&&
    (finiteUnit(head?.x)&&finiteUnit(head?.y)||reticleFallback);
  return {visible,x:reticleFallback ? .5 : head?.x??0,y:reticleFallback ? .5 : head?.y??0,
    urgent:visible&&(state.windup||0)>0};
}

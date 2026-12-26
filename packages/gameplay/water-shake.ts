import {deckHeight} from './fleet.ts';

// Three sways. The droplets and splashes leave on alternating beats.
export const shakeDuration=1.25, firstBeat=.21, beatInterval=.14, beats=6;

interface WetPlayer {
  driving: boolean; passenger: string | null; rideHome: unknown; defeat: unknown;
  soaked: boolean; shakeTime: number; wading: number; air: number; onRock: boolean;
  skating: boolean; repelTime: number; swing: number; snapTime: number; dodge: number;
  throwAim: unknown; throwTime: number; reaction: unknown; bearRecoil: unknown;
  rescue: unknown; mapOpen: boolean;
}

export function stepWaterShake(s: WetPlayer,dt: number){
  if(s.driving||s.passenger||s.rideHome||s.defeat){
    s.soaked=false;
    s.shakeTime=0;
    return;
  }
  // Wading measures the bed, even underneath a jump. Remember a real
  // immersion through the shallows until the feet touch dry ground.
  if(s.wading-s.air-(s.skating?deckHeight:0)>=.35)s.soaked=true;
  const ashore=!s.wading&&!s.air&&!s.onRock;
  const start=ashore&&s.soaked;
  if(ashore)s.soaked=false;
  if(!ashore||s.repelTime||s.swing||s.snapTime||s.dodge||s.throwAim||s.throwTime||
    s.reaction||s.bearRecoil||s.rescue||s.mapOpen){
    s.shakeTime=0;
    return;
  }
  s.shakeTime=start?shakeDuration:Math.max(0,s.shakeTime-dt);
}

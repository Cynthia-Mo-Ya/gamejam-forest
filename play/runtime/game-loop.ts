import type {SoundEvent} from '../../packages/core/sound-events.ts';
import {gameClock,tickSeconds} from '../../packages/core/game-clock.ts';
import {frameQueue, type FrameRenderer} from './frame-queue.ts';
import type {Point} from '../../packages/core/math.ts';
import type {Controls, Hit} from '../../packages/core/controls.ts';
import type {SoloThread} from './solo-client.ts';

// The loop only needs the fields for audio, reticle, pause and motion.
// World state, ownership, combat and physics stay in their own systems.
interface FrameState extends Point {
  driving: boolean;
  skating: boolean;
  passenger: string | null;
  passengerTruck: {speed: number} | null;
  air: number;
  onRock: boolean;
  onBed: boolean;
  openMirror?: boolean;
  mapOpen: boolean;
  carrying: object | null;
  defeat: object | null;
  rescue: object | null;
}

interface DisplayView {
  (seconds: number, input: Controls, time: number, alpha: number): void;
  motion: {reset():void; capture():void};
  monitor?: boolean;
  heading: number;
  paused: boolean;
  aim(point?: Point): Hit | null;
  bearAt(point: Point): number;
}

interface LoopServices {
  sim: {state: FrameState; step(dt: number, input: Controls): void};
  hud: {
    paused: boolean; resetPending?: boolean;
    read(): Controls;
    update(state: FrameState, heading: number, elapsed: number): void;
    start(): void;
    suspend(): void;
  };
  draw: DisplayView;
  graphics: {renderer: FrameRenderer; failed: boolean; restoring: Promise<void> | null};
  audio: {
    cue(...args:SoundEvent):void;
    update(state: FrameState, input: Controls, seconds: number, movement: number): void;
    pause(value: boolean): void;
    manual(paused: boolean, resetting?: boolean): void;
  };
  net: {
    connected: boolean;
    recovering?:boolean;
    tick(dt: number, paused: boolean, frameDt?: number): void;
    input?(input: Controls): void;
  };
  display: {reset(): void; frame(now: number, ms: number, started: number): void};
  devTools?: {open: boolean; bindThread?(thread:SoloThread):void};
  enterStudio(resume: () => void, editing: boolean): void;
  warning: Pick<HTMLElement,'hidden'>;
}

interface FrameHost {
  schedule?(fn: FrameRequestCallback): void;
  now?(): number;
  page?: {hidden: boolean};
}

// One loop per run. Stopping during the mirror, recovery or a queued
// frame must never start a second animation chain.
export function createGameLoop({sim,hud,draw,graphics,audio,net,display,devTools,enterStudio,warning}: LoopServices,
  {schedule=requestAnimationFrame,now=()=>performance.now(),page=document}: FrameHost={}){
  const {state:s}=sim;
  const {renderer}=graphics;
  let stopped=false,started=false,thread: SoloThread | null | undefined;
  const reticle={x:0,y:0};
  let last=0,paused=false,controls: Controls={},resetView=false,zoomDelta=0;
  const clock=gameClock(tick);
  const queue=frameQueue(renderer);
  let drawDt=0;
  function resetClock(){
    last=now();
    drawDt=0;
    zoomDelta=0;
    resetView=false;
    clock.reset();
    draw.motion.reset();
    display.reset();
  }
  function applyTick(c: Controls, apply: () => void, cues: SoundEvent[] | null, dt=tickSeconds){
    const x=s.x,y=s.y,driving=s.driving,skating=s.skating;
    draw.motion.capture();
    apply();
    if(cues)for(const args of cues)audio.cue(...args);
    if(net.connected)net.input?.(c);
    if(s.openMirror)return false;
    // Ignore entering/exiting the vehicle, respawns and other teleports.
    const distance=Math.hypot(s.x-x,s.y-y);
    const movement=s.passenger?Math.abs(s.passengerTruck!.speed)*dt:driving===s.driving&&skating===s.skating&&!c.reset&&distance<=dt*(driving?16:s.skating?12:8.1)+.01?distance:0;
    audio.update(s,c,dt,s.air>0&&!s.onRock&&!s.onBed?0:movement);
  }
  function tick(dt: number){
    if(thread&&!thread.ready)return false;
    const c=controls=hud.read();
    resetView ||= !!c.reset;
    // Deliver each wheel event once, even if this frame has several ticks.
    zoomDelta+=c.zoom||0;
    if(!s.defeat&&!s.rescue&&!s.mapOpen&&!c.map&&!s.driving&&!s.passenger&&!s.carrying){
      const center=draw.aim();
      c.lock=center?.index??-1;
      c.aimPoint=center?.point;
      if(c.strike||c.holding){
        c.hit=c.aim?draw.aim(c.aim):center;
        if(c.aim||c.mouseLook){
          const index=draw.bearAt(c.aim||reticle);
          if(index>=0){c.bearIndex=index;c.hit=null}
        }
      }
    }else c.lock=-1;
    if(thread)return thread.tick(c);
    return applyTick(c,()=>sim.step(dt,c),null,dt);
  }
  function resume(){
    if(stopped||graphics.failed)return;
    if(graphics.restoring){graphics.restoring.then(resume);return}
    thread?.resume();
    hud.start();
    audio.pause(false);
    resetClock();
    schedule(animate);
  }
  function animate(now: number){
    if(stopped)return;
    let dt=Math.max(0,Math.min(.1,(now-last)/1000));
    last=now;
    const suspended=hud.paused||!!devTools?.open||!!net.recovering;
    if(net.recovering)hud.read(); // Drain taps instead of executing them after recovery.
    if(suspended!==paused){
      paused=suspended;
      draw.paused=paused;
      audio.manual(paused,hud.resetPending);
      resetClock();
      dt=0;
    }
    if(!paused&&!page.hidden&&warning.hidden){
      const before=draw.monitor?performance.now():0;
      thread?.receive(applyTick);
      const steps=s.openMirror?0:clock.advance(dt);
      thread?.flush();
      // Interpolate peers even on a high-refresh frame between physics ticks.
      if(net.connected)net.tick(steps*tickSeconds,false,dt);
      if(s.openMirror){
        s.openMirror=false;
        hud.suspend();
        audio.pause(true);
        enterStudio(resume,true);
        return;
      }
      // Input, simulation and LAN stay live under GPU pressure. Retain
      // elapsed animation time, reset and wheel input until the next draw.
      drawDt+=dt;
      if(!resetView&&!controls.photo&&queue?.busy(now)){
        schedule(animate);
        return false;
      }
      const simMs=draw.monitor?performance.now()-before:0;
      controls.reset=resetView;
      controls.zoom=zoomDelta;
      // Bound the 3D animation step, but let the HUD catch up across skips.
      draw(Math.min(.1,drawDt),controls,now/1000,clock.alpha);
      queue?.submitted(now);
      hud.update(s,draw.heading,drawDt);
      drawDt=0;
      zoomDelta=0;
      resetView=false;
      display.frame(now,simMs,draw.monitor?performance.now()-before:0);
    }else if(net.connected)net.tick(dt,true);
    else if(devTools?.open)thread?.receive(applyTick);
    schedule(animate);
  }
  return {
    animate,resetClock,
    get paused(){return paused},
    get threaded(){return !!thread},
    start(simulation?: SoloThread | null){
      if(stopped||started)return;
      started=true;
      thread=simulation;
      if(thread)devTools?.bindThread?.(thread);
      resetClock();
      schedule(animate);
    },
    stop(){stopped=true;thread?.stop()},
  };
}

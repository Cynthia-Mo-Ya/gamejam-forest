import {showDialog} from '../runtime/dialog.ts';
import {woodWipe} from './opening-wipe.ts';

// Room admission is asynchronous and can outlast mobile audio activation.
// Keep the face editor and gameplay clock stopped until the picture is covered.
interface Stage {
  frame(time:number,clock:number):void;
  dispose():void;
}
type Opening=((canvas:HTMLCanvasElement)=>Stage)&{dispose?():void};
interface Graphics {failed:boolean;restoring:Promise<void>|null}
type Transition='skip'|'ended';
type Task=()=>unknown;

const holdMs = 900, duration = 46;

// Import into the live document. A clone owned by the inert template
// document does not fetch audio in WebKit until it is attached.
export function preloadOpening() {
  const content = document.querySelector<HTMLTemplateElement>('#opening')?.content;
  if (!content?.firstElementChild) return;
  const dialog = document.importNode(content.firstElementChild, true) as HTMLDialogElement;
  const audio = dialog.querySelector('audio');
  if (audio) {
    audio.preload = 'auto';
    audio.load?.();
  }
  return dialog;
}

// WebKit grants activation per element. Prime the same soundtrack inside
// the click/submit handler, before module loading or room admission yields.
const muted = () => !!document.querySelector('.rg-menu-sound[aria-pressed=false]');
export function activateOpening(prepared?:HTMLDialogElement) {
  const media = prepared?.querySelector?.('audio');
  if (!media?.play || !media.pause || muted()) return;
  try {
    media.muted = true;
    media.play()?.catch(() => {});
    media.pause();
    // Assigning zero to an already primed element can start a new seek.
    if (media.currentTime > 0) media.currentTime = 0;
  } catch {
    // Playback can still start normally once the first picture is ready.
  }
}

export function playOpening(next:()=>void|Promise<void>, preparation:Task[] = [], graphics?:Graphics,
  opening?:Opening, prepared?:HTMLDialogElement, prewarm?:Task) {
  // The director owns the gameplay camera until the wipe covers the frame.
  // Stage the cabin and handheld only after the director releases it.
  let step = 0;
  async function ready(batched = false):Promise<void> {
    while (step < preparation.length) {
      if (graphics?.failed) return;
      if (graphics?.restoring) return graphics.restoring.then(() => ready(batched));
      await preparation[step++]();
      if (graphics?.failed) return;
      if (graphics?.restoring) return graphics.restoring.then(() => ready(batched));
      if (batched && step < preparation.length && !document.hidden) {
        await new Promise<number>(resolve=>requestAnimationFrame(resolve));
      }
    }
    if (graphics?.failed) return;
    if (graphics?.restoring) return graphics.restoring.then(() => ready(batched));
    return next();
  }
  const template = document.querySelector<HTMLTemplateElement>('#opening');
  if (!template || !opening) {
    opening?.dispose?.();
    return ready();
  }
  if (document.querySelector('.rg-opening')) throw Error('开场已经在播放');
  const dialog = prepared && !prepared.querySelector('audio')?.error
    ? prepared : template.content.firstElementChild!.cloneNode(true) as HTMLDialogElement;
  const audio = dialog.querySelector('audio');
  if (!audio) {
    opening.dispose?.();
    return ready();
  }
  const media = audio;
  let complete!:(leaving:Promise<void>)=>void;
  const completion = new Promise<void>(resolve => { complete = resolve; });
  let holding:string|number|null = null, holdTimer:ReturnType<typeof setTimeout>|undefined, finished = false;
  let stage:Stage|null=null, raf=0, time = 0, silent = false, lastFrame=0, lastProgress=0;

  let waiting = false, retried = false;
  function frame(stamp?:number) {
    if (finished || document.hidden || !stage) return;
    if (graphics?.failed) return finish();
    if (graphics?.restoring) {
      if (waiting) return;
      waiting = true;
      media.pause();
      return graphics.restoring.then(() => {
        waiting = false;
        if (!finished && !document.hidden) play();
      });
    }
    const now = performance.now();
    if (silent) {
      time += (now - lastFrame) / 1000;
      if (time >= duration) return finish('ended');
    } else if (media.currentTime !== time) {
      time = media.currentTime;
      lastProgress = now;
    } else if (now - lastProgress > 12000) {
      // Don't leave an otherwise playable room stuck on a stalled audio request.
      continueSilently();
    } else if (!retried && time < 1 / 30 && now - lastProgress > 2000 &&
      media.readyState >= media.HAVE_FUTURE_DATA && !media.paused && !media.seeking && !media.ended) {
      // A ready element can stay at the first sample despite play() succeeding.
      // Retry once without seeking or extending the original stall deadline.
      retried = true;
      requestPlayback(true);
    }
    lastFrame = now;
    dialog.classList.toggle('is-title', time >= duration - 2.5);
    try {
      stage.frame(time, (stamp ?? now) / 1000);
      raf = requestAnimationFrame(frame);
    } catch (error) {
      console.error('开场渲染失败，直接进入游戏', error);
      finish();
    }
  }
  media.muted = muted();
  dialog.style.setProperty('--hold-time', holdMs + 'ms');

  function cancelHold() {
    clearTimeout(holdTimer);
    holding = null;
    dialog.classList.remove('is-holding');
  }
  function hold(id:string|number) {
    if (finished || holding !== null || document.hidden) return;
    holding = id;
    dialog.classList.add('is-holding');
    holdTimer = setTimeout(() => finish('skip'), holdMs);
  }
  function finish(reason?:Transition) {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    cancelHold();
    window.removeEventListener('blur', cancelHold);
    document.removeEventListener('visibilitychange', visibility);
    media.onerror = media.onended = null;
    media.pause();
    dialog.classList.add('is-leaving');
    // Adopt the whole RAF/async chain so entry can surface a retry dialog.
    complete(leave(reason));
  }
  async function leave(reason?:Transition) {
    try {
      if (!reason) return await handoff();
      if (!graphics?.failed && !graphics?.restoring) {
        const failed = (error:unknown) => console.warn('预热失败，将在交接时重试', error);
        try { Promise.resolve(prewarm?.()).catch(failed); } catch (error) { failed(error); }
      }
      await woodWipe(dialog, handoff, reason === 'skip');
    } finally {
      if (stage) disposeStage();
      if (dialog.open) close();
    }
  }
  function close() {
    dialog.close();
    dialog.remove();
  }
  function disposeStage() {
    const current = stage;
    stage = null;
    if (current) current.dispose();
    else opening?.dispose?.();
  }
  async function handoff() {
    try {
      media.removeAttribute('src');
      media.load();
      disposeStage();
      // On loss, let the recovery dialog replace the film immediately.
      if (graphics?.restoring) close();
      await ready(true);
    } finally {
      if (dialog.open) close();
    }
  }

  // A short press, interrupted gesture or focus change never counts as a skip.
  dialog.onpointerdown = event => {
    if (finished || event.button !== 0 || !event.isPrimary || holding !== null) return;
    event.preventDefault();
    dialog.setPointerCapture(event.pointerId);
    hold(event.pointerId);
  };
  dialog.onpointerup = dialog.onpointercancel = dialog.onlostpointercapture = event => {
    if (event.pointerId === holding) cancelHold();
  };
  dialog.onkeydown = event => {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) hold(event.code);
  };
  dialog.onkeyup = event => {
    if (event.code === holding) cancelHold();
  };
  dialog.oncancel = dialog.oncontextmenu = (event:Event) => event.preventDefault();
  window.addEventListener('blur', cancelHold);

  // The pictures can finish independently if the browser refuses playback
  // after the server handshake, or the audio format is unavailable.
  function continueSilently() {
    if (finished || silent) return;
    silent = true;
    media.pause();
    lastFrame = performance.now();
  }
  function requestPlayback(restart = false) {
    try {
      if (restart) media.pause();
      media.play()?.catch(error => {
        if (finished || document.hidden || silent || error?.name === 'AbortError') return;
        continueSilently();
      });
    } catch {
      continueSilently();
    }
  }
  function play() {
    lastFrame = lastProgress = performance.now();
    frame();
    if (finished || waiting || silent || document.hidden) return;
    // The first draw can spend seconds compiling shaders on a cold device.
    // Count only time spent waiting for playback, including after a resume.
    lastProgress = performance.now();
    requestPlayback();
  }
  function visibility() {
    cancelHold();
    if (document.hidden) {
      media.pause();
      cancelAnimationFrame(raf);
    } else play();
  }
  document.addEventListener('visibilitychange', visibility);
  media.onended = () => finish('ended');
  media.onerror = continueSilently;
  document.body.append(dialog);
  showDialog(dialog);
  try {
    stage = opening(dialog.querySelector<HTMLCanvasElement>('.rg-film')!);
  } catch (error) {
    console.error('开场准备失败，直接进入游戏', error);
    finish();
  }
  if (!finished) play();
  return completion;
}

import {woodWipe} from './opening-wipe.js';

// Room admission is asynchronous and can outlast mobile audio activation.
// Keep the face editor and gameplay clock stopped until the picture is covered.
const holdMs = 900, duration = 46;

// Import into the live document. A clone owned by the inert template
// document does not fetch audio in WebKit until it is attached.
export function preloadOpening() {
  const content = document.querySelector('#opening')?.content;
  if (!content) return;
  const dialog = document.importNode(content.firstElementChild, true);
  const audio = dialog.querySelector('audio');
  audio.preload = 'auto';
  audio.load();
  return dialog;
}

export function playOpening(next, preparation = [], graphics, opening, prepared) {
  // The director owns the gameplay camera until the wipe covers the frame.
  // Stage the cabin and handheld only after the director releases it.
  let step = 0;
  function ready(batched = false) {
    if (graphics?.failed) return;
    if (graphics?.restoring) return graphics.restoring.then(() => ready(batched));
    while (step < preparation.length) {
      preparation[step++]();
      if (batched && step < preparation.length && !document.hidden) {
        return new Promise(requestAnimationFrame).then(() => ready(true));
      }
    }
    next();
  }
  const template = document.querySelector('#opening');
  if (!template || !opening) return ready();
  if (document.querySelector('.rg-opening')) return;
  const dialog = prepared && !prepared.querySelector('audio').error
    ? prepared : template.content.firstElementChild.cloneNode(true);
  const media = dialog.querySelector('audio');
  let holding = null, holdTimer, finished = false;
  let stage, raf, time = 0, silent = false, lastFrame, lastProgress;

  let waiting = false;
  function frame(stamp) {
    if (finished || document.hidden) return;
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
  if (document.querySelector('.rg-menu-sound[aria-pressed=false]')) media.muted = true;
  dialog.style.setProperty('--hold-time', holdMs + 'ms');

  function cancelHold() {
    clearTimeout(holdTimer);
    holding = null;
    dialog.classList.remove('is-holding');
  }
  function hold(id) {
    if (finished || holding !== null || document.hidden) return;
    holding = id;
    dialog.classList.add('is-holding');
    holdTimer = setTimeout(() => finish('skip'), holdMs);
  }
  function finish(reason) {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    cancelHold();
    window.removeEventListener('blur', cancelHold);
    document.removeEventListener('visibilitychange', visibility);
    media.onerror = media.onended = null;
    media.pause();
    dialog.classList.add('is-leaving');
    if (reason) {
      woodWipe(dialog, handoff, reason === 'skip');
    } else handoff();
  }
  async function handoff() {
    media.removeAttribute('src');
    media.load();
    try {
      stage?.dispose();
      // A recovery dialog already covers the screen on context loss.
      // Let it replace the film immediately and defer drawing until restored.
      if (graphics?.restoring) ready();
      else await ready(true);
    } finally {
      dialog.close();
      dialog.remove();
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
  dialog.oncancel = dialog.oncontextmenu = event => event.preventDefault();
  window.addEventListener('blur', cancelHold);

  // The pictures can finish independently if the browser refuses playback
  // after the server handshake, or the audio format is unavailable.
  function continueSilently() {
    if (finished || silent) return;
    silent = true;
    media.pause();
    lastFrame = performance.now();
  }
  function play() {
    lastFrame = lastProgress = performance.now();
    frame();
    if (finished || waiting || silent || document.hidden) return;
    media.play().catch(error => {
      if (finished || document.hidden || silent || error.name === 'AbortError') return;
      continueSilently();
    });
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
  dialog.showModal();
  try {
    stage = opening(dialog.querySelector('.rg-film'));
  } catch (error) {
    console.error('开场准备失败，直接进入游戏', error);
    finish();
  }
  if (!finished) play();
}

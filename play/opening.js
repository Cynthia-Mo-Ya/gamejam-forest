import {woodWipe} from './opening-wipe.js';

// Room admission is asynchronous and can outlast mobile audio activation.
// Keep the face editor and gameplay clock stopped until the picture is covered.
const holdMs = 900, duration = 46;

export function playOpening(next, opening) {
  const template = document.querySelector('#opening');
  if (!template || !opening) return next();
  if (document.querySelector('.rg-opening')) return;
  const dialog = template.content.firstElementChild.cloneNode(true);
  const media = dialog.querySelector('audio');
  let holding = null, holdTimer, finished = false;
  let stage, raf, time = 0, silent = false, lastFrame, lastProgress;

  function frame() {
    if (finished || document.hidden) return;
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
      stage.frame(time);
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
  function handoff() {
    media.removeAttribute('src');
    media.load();
    dialog.close();
    dialog.remove();
    try { stage?.dispose() } finally { next() }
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
    if (finished || silent || document.hidden) return;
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

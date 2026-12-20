import {woodWipe} from './opening-wipe.js';

// Run in the original button gesture so the film may play with sound on mobile.
// Keep the face editor and gameplay clock stopped until the picture is covered.
const holdMs = 900;

export function playOpening(next, preparation = [], graphics) {
  // The film is opaque. Retire the menu and stage the next view on separate
  // frames while it plays. A failed, skipped or omitted clip must run exactly
  // the same remaining steps before handing control to the next screen.
  let step = 0, pending;
  function prepare() {
    if (graphics?.failed || pending === null) return;
    if (graphics?.restoring) return graphics.restoring.then(prepare);
    if (step < preparation.length) preparation[step++]();
    if (step < preparation.length) pending = requestAnimationFrame(prepare);
  }
  function ready() {
    cancelAnimationFrame(pending);
    pending = null;
    // The video can end while WebGL is unavailable. Keep the remaining
    // passes in order and resume only once the renderer is usable again.
    if (graphics?.failed) return;
    if (graphics?.restoring) return graphics.restoring.then(ready);
    while (step < preparation.length) preparation[step++]();
    next();
  }
  const template = document.querySelector('#opening');
  if (!template) return ready();
  if (document.querySelector('.rg-opening')) return;
  const dialog = template.content.firstElementChild.cloneNode(true);
  const video = dialog.querySelector('video');
  if (document.querySelector('.rg-menu-sound[aria-pressed=false]')) video.muted = true;
  let holding = null, holdTimer, stallTimer, finished = false;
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
    cancelHold();
    clearTimeout(stallTimer);
    window.removeEventListener('blur', cancelHold);
    document.removeEventListener('visibilitychange', visibility);
    video.onwaiting = video.onplaying = video.ontimeupdate = video.onerror = video.onended = null;
    video.pause();
    dialog.classList.add('is-leaving');
    if (reason && video.readyState >= video.HAVE_CURRENT_DATA) {
      woodWipe(dialog, handoff, reason === 'skip');
    } else handoff();
  }
  function handoff() {
    video.removeAttribute('src');
    video.load();
    dialog.close();
    dialog.remove();
    ready();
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

  // A missing clip or a stalled LAN connection must not block either mode.
  function waiting() {
    clearTimeout(stallTimer);
    if (!document.hidden) stallTimer = setTimeout(finish, 12000);
  }
  // Chrome can report "playing" with buffered frames while its audio clock
  // stays frozen. Watch actual media time and mute just this clip if needed.
  function watchPlayback() {
    clearTimeout(stallTimer);
    if (document.hidden || finished) return;
    const at = video.currentTime;
    dialog.classList.toggle('is-title', video.duration - at <= 2.5);
    stallTimer = setTimeout(() => {
      if (document.hidden || finished) return;
      if (video.currentTime > at) return watchPlayback();
      if (!video.muted && video.readyState >= video.HAVE_FUTURE_DATA) video.muted = true;
      waiting();
    }, 2000);
  }
  function play() {
    waiting();
    video.play().catch(error => {
      if (finished || document.hidden) return;
      if (error.name === 'NotAllowedError' && !video.muted) {
        video.muted = true;
        play();
      } else finish();
    });
  }
  function visibility() {
    cancelHold();
    if (document.hidden) {
      clearTimeout(stallTimer);
      video.pause();
    } else play();
  }
  document.addEventListener('visibilitychange', visibility);
  video.onended = () => finish('ended');
  video.onerror = () => finish();
  video.onwaiting = waiting;
  video.onplaying = () => {
    if (pending === undefined) pending = requestAnimationFrame(prepare);
    watchPlayback();
  };
  video.ontimeupdate = watchPlayback;
  document.body.append(dialog);
  dialog.showModal();
  play();
}

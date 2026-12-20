// Run in the original button gesture so the film may play with sound on mobile.
// No connection, game clock or face editor is started until this hands off.
const holdMs = 900;

export function playOpening(next) {
  const template = document.querySelector('#opening');
  if (!template) return next();
  if (document.querySelector('.rg-opening')) return;
  const dialog = template.content.firstElementChild.cloneNode(true);
  const video = dialog.querySelector('video');
  let holding = null, holdTimer, stallTimer, finished = false;
  dialog.style.setProperty('--hold-time', holdMs + 'ms');

  function cancelHold() {
    clearTimeout(holdTimer);
    holding = null;
    dialog.classList.remove('is-holding');
  }
  function hold(id) {
    if (holding !== null || document.hidden) return;
    holding = id;
    dialog.classList.add('is-holding');
    holdTimer = setTimeout(finish, holdMs);
  }
  function finish() {
    if (finished) return;
    finished = true;
    cancelHold();
    clearTimeout(stallTimer);
    window.removeEventListener('blur', cancelHold);
    document.removeEventListener('visibilitychange', visibility);
    video.onwaiting = video.onplaying = video.onerror = video.onended = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
    dialog.close();
    dialog.remove();
    next();
  }

  // A short press, interrupted gesture or focus change never counts as a skip.
  dialog.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary || holding !== null) return;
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
  video.onended = video.onerror = finish;
  video.onwaiting = waiting;
  video.onplaying = () => clearTimeout(stallTimer);
  document.body.append(dialog);
  dialog.showModal();
  play();
}

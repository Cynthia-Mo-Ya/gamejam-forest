// Offline play is an enhancement. A blocked cache or an insecure LAN origin
// must not hold up the first frame, migration, or an online room admission.
export async function installOffline(root: HTMLElement) {
  if (!root.dataset.offlineBuild || !window.isSecureContext || !('serviceWorker' in navigator)) return;
  root.dataset.offline = 'installing';
  try {
    const registration = await navigator.serviceWorker.register('/valley-sw.js', {updateViaCache:'none'});
    const installing = registration.installing;
    installing?.addEventListener('statechange', () => {
      if (installing.state === 'redundant' && !registration.active) root.dataset.offline = 'unavailable';
    });
    await navigator.serviceWorker.ready;
    root.dataset.offline = 'ready';
  } catch (error) {
    root.dataset.offline = 'unavailable';
    console.warn('浏览器无法缓存单人游戏，本次仍可在线游玩', error);
  }
}

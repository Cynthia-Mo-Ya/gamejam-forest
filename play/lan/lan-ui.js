import {touchScreen} from '../runtime/viewport.js';
import { keycap } from '../ui/combat-icons.js';
import { coinSign } from '../ui/ink-digits.js';
import { roomInk } from '../ui/cover-ink.js';
import { rescueWindow } from '../../packages/gameplay/rescue.ts';

// A loopback address cannot be shared. Keep the current LAN or proxy origin.
export function invitationBase(page, {lanUrls = []}) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(page.hostname)) return page.origin;
  return lanUrls.find(url => url.startsWith(page.protocol + '//')) || page.origin;
}

// The lobby exists only on the cover. The room drawer stays available in-game.
export function createLanUi({mountLobby,mountRoster}) {
  let net, resume, update, onEnter, activate;
  const gameReady = new Promise(resolve => { resume = resolve; });
  const hud = document.querySelector('.rg-hud');
  const load = hud.querySelector('.rg-load');
  const top = hud.querySelector('.rg-top');
  const invitation = new URLSearchParams(location.search).get('room');
  let base = location.origin;
  const shareUrl = room => `${base}/?room=${encodeURIComponent(room)}`;

  function openLobby(creating = !invitation) {
    if (load.querySelector('.rg-lan[open]')) return;
    let nickname='';
    try{nickname=localStorage.getItem('tv_lan_name')||''}catch{}
    mountLobby(load,{
      creating,invitation,nickname,touch:touchScreen(),title:roomInk,
      async list(signal){
        const response=await fetch('/api/rooms',{cache:'no-store',signal});
        if(!response.ok)throw Error('房间列表不可用');
        const data=await response.json();
        base=invitationBase(location,data);
        return {base,rooms:data.rooms};
      },
      async join(attempt){
        activate?.();
        await gameReady;
        if(!load.querySelector('.rg-lan[open]'))return;
        await net.connect(attempt);
      },
      cancel(){net?.disconnect()},
      enter(name){
        try{localStorage.setItem('tv_lan_name',name)}catch{}
        onEnter();
      }
    });
  }

  return {
    open: openLobby,
    ready(connection, enter, unlock) {
      activate = unlock;
      onEnter = enter;
      net = connection;
      update = createRoomDrawer(hud, top, net, shareUrl, mountRoster);
      resume();
    },
    update(info) { update?.(info); },
  };
}

// The room sign and its open sheet share the same drawing.
const cabin = `<svg class="rg-lan-cabin" aria-hidden="true" viewBox="0 0 80 68" fill="none" stroke="#452b19" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round">
  <path fill="#ffd36c" stroke="none" d="M15 35C9 1 64-8 63 29L58 55 23 57Z"/>
  <path fill="#34745a" d="M18 6 6 26 11 25 2 40 9 39 1 53 31 52 27 37 32 39 24 25 28 26Z"/>
  <path d="M16 52V60M10 34 15 28M12 46 18 39" stroke="#503621"/>
  <path fill="#c78346" d="M55 23 55 10 63 11 64 26M21 39 44 22 69 38 69 58 21 60Z"/>
  <path fill="#f7c979" d="M23 38 41 20 58 38 58 60 23 60Z"/>
  <path fill="#d76431" d="M14 39 38 13 59 15 76 40 57 41 40 23 20 44Z"/>
  <path stroke="#ffba68" d="M24 34 39 18 48 19"/>
  <path d="M31 59 31 43 42 42 43 60" fill="#7c4327"/>
  <path d="M47 45 54 44 53 51 46 52Z" fill="#fff1af"/>
  <path d="M6 61 32 60 48 61 75 59M26 65 56 64M62 47H68M62 53H67"/>
</svg>`;
const star = `<svg class="rg-lan-star" aria-hidden="true" viewBox="0 0 24 24" stroke-linejoin="round">
  <path fill="#ffbf3f" stroke="#784318" stroke-width="2" d="M12 1 15 9 23 9 17 14 19 22 12 18 4 22 7 14 1 8 9 8Z"/>
</svg>`;
function createRoomDrawer(hud, top, net, shareUrl, mountRoster) {
  const badge = document.createElement('button');
  badge.type = 'button';
  badge.className = 'rg-lan-badge';
  badge.hidden = true;
  badge.setAttribute('aria-controls', 'lan-room-sheet');
  badge.setAttribute('aria-expanded', 'false');
  badge.innerHTML = `${cabin}<b></b><span></span>${star}`;
  top.insertBefore(badge, top.querySelector('.rg-stats'));

  const drawer = document.createElement('aside');
  drawer.className = 'rg-lan-drawer';
  drawer.id = 'lan-room-sheet';
  drawer.setAttribute('aria-labelledby', 'lan-room-title');
  drawer.hidden = true;
  drawer.innerHTML = `
    <header>
      ${cabin}
      <div>
        <h2 id="lan-room-title"></h2>
        <div class="rg-lan-total">团队金币
          <svg aria-hidden="true" viewBox="120 35 930 940"><use href="#coin-face"/></svg>
          <b></b>
        </div>
      </div>
      <button type="button" class="rg-lan-d-close" aria-label="关闭房间面板">×</button>
    </header>
    <div class="rg-lan-detail">
      <ul class="rg-lan-roster" aria-label="房间成员"></ul>
      <div class="rg-lan-rules">
        <p><b>切磋</b><span>左键用工具打晕对方，按 <i data-key="1"></i>–<i data-key="4"></i> 出招。开车高速撞到队友会把对方撞飞。互击不扣血，倒地后自动起身。</span></p>
        <p><b>救援</b><span>队友被熊击倒后，有 ${rescueWindow} 秒可以施救。放下原木，走到队友身旁，按 <i data-key="E"></i> 或点「救援」做心肺复苏。</span></p>
      </div>
    </div>
    <label class="rg-lan-d-share">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M10 14Q6 11 11 7L15 3C20-1 26 6 21 10L17 14M14 10Q18 13 13 17L9 21C4 25-2 18 3 14L7 10"/></svg>
      <input readonly aria-label="邀请地址">
    </label>
    <footer>
      <button type="button" class="rg-lan-copy">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 15 3 3 15 2 16 5M8 8 20 7 21 21 8 22Z M11 13 17 12 M12 17H16"/></svg>
        <span aria-live="polite">复制邀请链接</span>
      </button>
      <button type="button" class="rg-lan-leave">
        <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 4 4 3 3 21 12 20M10 12 22 11 17 6M22 11 17 17"/></svg>
        退出联机
      </button>
    </footer>`;
  for (const slot of drawer.querySelectorAll('[data-key]')) slot.replaceWith(keycap(slot.dataset.key));
  // Scroll long rosters without sending wheel events to the camera.
  drawer.addEventListener('wheel', event => event.stopPropagation(), { passive: true });
  hud.append(drawer);

  const title = drawer.querySelector('h2');
  const close = drawer.querySelector('.rg-lan-d-close');
  const roster = drawer.querySelector('.rg-lan-roster');
  let renderRoster;
  const address = drawer.querySelector('input');
  const copy = drawer.querySelector('.rg-lan-copy');
  const copyText = copy.querySelector('span');
  const leave = drawer.querySelector('.rg-lan-leave');
  let feedbackTimer;

  function show(open, keyboard = false) {
    drawer.hidden = !open;
    badge.setAttribute('aria-expanded', String(open));
    if (open) {
      document.exitPointerLock?.();
      drawer.querySelector('.rg-lan-detail').scrollTop = 0;
      roster.scrollTop = 0;
      if (keyboard) close.focus({ preventScroll: true });
    }
  }
  badge.onclick = event => show(drawer.hidden, !event.detail);
  close.onclick = () => {
    show(false);
    badge.focus({ preventScroll: true });
  };
  document.addEventListener('pointerdown', event => {
    if (!drawer.hidden && !drawer.contains(event.target) && !badge.contains(event.target)) show(false);
  }, true);
  document.addEventListener('keydown', event => {
    if (!drawer.hidden && event.code === 'Escape') {
      event.preventDefault();
      close.click();
    }
    if (event.code === 'Space' && (badge.contains(event.target) || drawer.contains(event.target))) {
      event.stopPropagation();
    }
  });
  leave.onclick = () => {
    show(false);
    net.disconnect();
  };
  address.onclick = () => address.select();
  copy.onclick = async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(address.value);
      copied = true;
    } catch {
      // Local HTTP origins may lack the async clipboard API.
      address.select();
      try { copied = document.execCommand('copy'); } catch {}
    }
    clearTimeout(feedbackTimer);
    copyText.textContent = copied ? '已复制链接' : '请手动复制';
    feedbackTimer = setTimeout(() => { copyText.textContent = '复制邀请链接'; }, 1800);
  };

  return info => {
    badge.hidden = !info?.connected;
    if (badge.hidden) return show(false);
    badge.querySelector('b').textContent = info.room;
    badge.querySelector('span').textContent = info.players.length + ' 人';
    badge.querySelector('.rg-lan-star').toggleAttribute('hidden', !info.isHost);
    badge.title = `房间 ${info.room} · ${info.players.length} 人${info.isHost ? ' · 房主' : ''}`;
    badge.setAttribute('aria-label', badge.title);
    title.textContent = '房间 ' + info.room;
    drawer.querySelector('.rg-lan-total b').replaceChildren(coinSign(),String(info.coins));
    renderRoster??=mountRoster(roster);
    renderRoster(info.players);
    const link = shareUrl(info.room);
    if (address.value !== link) address.value = address.title = link;
  };
}

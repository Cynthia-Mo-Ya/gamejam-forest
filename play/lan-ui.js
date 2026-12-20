import { keycap } from './combat-icons.js';
import { coinSign } from './ink-digits.js';
import { roomInk } from './cover-ink.js';
import { rescueWindow } from './rescue.js';

// Both lobby illustrations show the same cabin. The host adds a flag.
const camp = `<svg aria-hidden="true" class="rg-lan-camp" viewBox="0 0 250 219" fill="none">
  <g transform="translate(0 22) scale(.87)">
    <g class="rg-lan-flag">
      <path fill="#744127" d="M122 20Q124 17 126 20V70H122Z"/>
      <path fill="#e56548" d="M126 22C145 12 157 29 176 21L166 34L175 46C155 53 145 37 126 46Z"/>
    </g>
    <use href="#paper-cabin"/>
  </g>
  <path fill="#91b47e" d="M220 203L219 191L225 195L231 185L233 196L240 191L238 203Z"/>
  <g transform="translate(177 155) scale(.88)">
    <path fill="#bd5341" d="M-18-34Q-42-28-45-5L-40-4Q-37-23-17-28Z"/>
    <circle fill="#bd5341" cx="-43" cy="-5" r="6"/>
    <use href="#paper-bean" fill="#e96a51"/>
    <path fill="#fbe8c8" d="M9-37Q42-21 51-56L60-52Q49-11 8-25L7-29L8-35Z"/>
    <path fill="#e96a51" d="M8-35Q43-19 53-56L58-54Q46-13 7-29Z"/>
    <circle fill="#e96a51" cx="56" cy="-56" r="6.5"/>
  </g>
  <path fill="#e8a144" d="M220 93L214 82L218 81L223 92Z M230 93L233 79L237 81L233 94Z M238 98L247 90L249 94L240 101Z"/>
</svg>`;
const scout = `<svg aria-hidden="true" class="rg-lan-scout" viewBox="0 0 145 94" fill="none">
  <path fill="#91b47e" d="M52 87L51 80L55 83L58 76L60 83L64 81L63 87Z M126 89L125 81L130 85L134 77L135 84L139 81L138 89Z"/>
  <path fill="#436e9b" d="M90 39Q76 47 64 24L61 26Q72 51 92 42Z"/>
  <use href="#paper-bean" transform="translate(99 57) scale(-.59 .59)" fill="#629add"/>
  <g transform="rotate(6 94 21)">
    <path fill="#b16b38" d="M68 16H96V26H68Z"/>
    <path fill="#edb154" d="M37 9L74 14V28L37 33Z"/>
    <path fill="#d48442" d="M36 7H46V35H36Z M68 13H75V29H68Z"/>
    <ellipse cx="36" cy="21" rx="5" ry="14" fill="#6eada5"/>
  </g>
  <circle fill="#436e9b" cx="62" cy="25" r="3.6"/>
  <path fill="#fbe8c8" d="M100 34Q83 44 76 24L70 26Q77 51 102 40L102 38L101 35Z"/>
  <path fill="#629add" d="M101 35Q83 46 74 24L71 25Q79 50 102 38Z"/>
  <circle fill="#629add" cx="72" cy="24" r="3.7"/>
  <path fill="#efae42" d="M15 18Q16 27 23 28Q16 29 15 38Q14 30 7 28Q14 27 15 18Z M31 39Q32 45 37 46Q32 47 31 53Q30 47 25 46Q30 45 31 39Z"/>
</svg>`;

// Build one independent form per opening. Create never mounts the room list,
// and joining cannot submit a room name left over from creating.
function roomDialog(creating) {
  const panel = document.createElement('dialog');
  panel.className = 'rg-lan';
  panel.dataset.mode = creating ? 'create' : 'join';
  panel.setAttribute('aria-labelledby', 'lan-title');
  const nickname = `<label class="rg-lan-field">游戏昵称
      <input class="rg-lan-name" maxlength="16" required placeholder="你的名字">
    </label>`;
  const submit = `<button type="submit" class="rg-lan-join">
      <span></span>
      <svg aria-hidden="true" viewBox="0 0 25 20"><path d="M2 10 22 9M15 3 22 9 15 17"/></svg>
    </button>`;
  const close = `<button type="button" class="rg-lan-close" aria-label="关闭">
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 4 19 20M19 5 5 20"/></svg>
    </button>`;
  const status = '<p class="rg-lan-status" role="status"></p>';
  if (creating) {
    panel.innerHTML = `
      ${close}
      <header><h2 id="lan-title">新建房间</h2>${camp}</header>
      <form autocomplete="off" novalidate>
        <fieldset>
          <label class="rg-lan-field">房间名
            <input class="rg-lan-room" maxlength="16" required placeholder="给林场起个名字">
          </label>
          ${nickname}
        </fieldset>
        ${status}
        ${submit}
      </form>
      <small class="rg-lan-share" role="status"></small>`;
  } else {
    panel.innerHTML = `
      ${close}
      <header>${scout}<h2 id="lan-title">加入房间</h2></header>
      <form autocomplete="off" novalidate>
        <fieldset>
          <div class="rg-lan-caption">在线房间
            <button type="button" class="rg-lan-refresh">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11A8 8 0 1 0 19 17M20 4V11H13"/></svg>
              刷新
            </button>
          </div>
          <div class="rg-lan-rooms" role="radiogroup" aria-label="在线房间"></div>
          <footer>${nickname}${submit}</footer>
        </fieldset>
        ${status}
      </form>`;
  }
  roomInk(panel.querySelector('h2'),panel.dataset.mode);
  return panel;
}

// Only replace loopback hosts, or upgrade the same LAN IP when the server
// advertises a matching certificate. Preserve an HTTPS reverse proxy's origin.
export function invitationBase(page, {lanUrls = [], httpsUrls = []}) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(page.hostname);
  if (!local && page.protocol === 'https:') return page.origin;
  const secure = httpsUrls.find(url => url.startsWith('https://') &&
    (local || new URL(url).hostname === page.hostname));
  if (secure) return secure;
  if (local) return lanUrls.find(url => url.startsWith(page.protocol + '//')) || page.origin;
  return page.origin;
}

// The lobby exists only on the cover. The room drawer stays available in-game.
export function createLanUi() {
  let net, resume, update, onEnter;
  const gameReady = new Promise(resolve => { resume = resolve; });
  const hud = document.querySelector('.rg-hud');
  const load = hud.querySelector('.rg-load');
  const top = hud.querySelector('.rg-top');
  const invitation = new URLSearchParams(location.search).get('room');
  let base = location.origin;
  const shareUrl = room => `${base}/?room=${encodeURIComponent(room)}`;

  function openLobby(creating = !invitation) {
    if (load.querySelector('.rg-lan[open]')) return;
    const panel = roomDialog(creating);
    const form = panel.querySelector('form');
    const fields = form.querySelector('fieldset');
    const nameInput = form.querySelector('.rg-lan-name');
    const roomInput = form.querySelector('.rg-lan-room');
    const submit = form.querySelector('[type=submit]');
    const roomsBox = form.querySelector('.rg-lan-rooms');
    const shareBox = panel.querySelector('.rg-lan-share');
    const statusText = form.querySelector('.rg-lan-status');
    const closeBtn = panel.querySelector('.rg-lan-close');
    const refreshBtn = panel.querySelector('.rg-lan-refresh');
    try { nameInput.value = localStorage.getItem('tv_lan_name') || ''; } catch {}

    let pending = false, connected = false, request, renderedRooms;
    const selectedRoom = () => roomsBox?.querySelector(':checked')?.value;

    function updateSubmit() {
      submit.disabled = pending || !connected || (!creating && !selectedRoom());
      submit.querySelector('span').textContent = pending ? (net ? '正在连接…' : '等待载入…')
        : creating ? '创建并进入' : '加入游戏';
    }

    function renderRooms(rooms) {
      // Keep focus and the radio selection in place during routine polls.
      const signature = JSON.stringify(rooms.map(({code, hostName, count}) => [code, hostName, count]));
      if (signature === renderedRooms) return;
      renderedRooms = signature;
      const selected = selectedRoom();
      const focused = roomsBox.contains(document.activeElement);
      const scroll = roomsBox.scrollTop;
      roomsBox.replaceChildren();
      if (!rooms.length) {
        roomsBox.innerHTML = `<div class="rg-lan-empty">
          <svg viewBox="0 31 192 164" aria-hidden="true"><use href="#paper-cabin"/></svg>
          <b>还没有人开房间</b><small>和房主连接同一局域网，等对方建好房间。</small></div>`;
      }
      for (const room of rooms) {
        const row = document.createElement('label');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'room';
        radio.value = room.code;
        radio.checked = room.code === (selected || invitation) || (!selected && !invitation && rooms.length === 1);
        const title = document.createElement('b');
        title.textContent = room.code;
        const host = document.createElement('small');
        host.textContent = '房主 · ' + room.hostName;
        const count = document.createElement('span');
        count.textContent = room.count + ' 人';
        row.append(radio, title, host, count);
        roomsBox.append(row);
      }
      if (selected && !selectedRoom()) statusText.textContent = '房间已关闭，请重新选择。';
      if (focused) (roomsBox.querySelector(':checked') || roomsBox.querySelector('input'))?.focus();
      roomsBox.scrollTop = scroll;
    }

    async function refreshRooms() {
      if (pending || request || !panel.open || (creating && connected)) return;
      const controller = new AbortController();
      request = controller;
      refreshBtn?.setAttribute('aria-busy', 'true');
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch('/api/rooms', { cache: 'no-store', signal: controller.signal });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (request !== controller || pending) return;
        connected = true;
        base = invitationBase(location, data);
        if (!creating) renderRooms(data.rooms);
        else if (!window.isSecureContext && base.startsWith('https://')) {
          const link = document.createElement('a');
          link.href = base + '/' + location.search;
          link.textContent = '用 HTTPS 打开 ' + base;
          shareBox.replaceChildren('已信任房主证书后可', link);
        } else shareBox.textContent = '同一局域网的朋友可访问 ' + base;
      } catch {
        if (request !== controller || pending) return;
        connected = false;
        renderedRooms = null;
        if (creating) shareBox.textContent = '暂时连不上联机服务，正在重试…';
        else roomsBox.textContent = '无法获取房间，请检查网络或打开房主发来的地址。';
      } finally {
        clearTimeout(timer);
        if (request === controller) request = null;
        refreshBtn?.removeAttribute('aria-busy');
        updateSubmit();
      }
    }

    load.append(panel);
    if (creating) shareBox.textContent = '正在连接局域网…';
    else {
      roomsBox.textContent = '正在查找房间…';
      refreshBtn.onclick = refreshRooms;
    }
    updateSubmit();
    panel.showModal();
    if (!matchMedia('(pointer: coarse)').matches) (roomInput || nameInput).focus();
    refreshRooms();
    const pollTimer = setInterval(refreshRooms, 3500);
    closeBtn.onclick = () => panel.close();
    panel.onclose = () => {
      clearInterval(pollTimer);
      request?.abort();
      request = null;
      if (pending) {
        pending = false;
        net?.disconnect();
      }
      panel.remove();
    };
    form.oninput = () => {
      statusText.textContent = '';
      updateSubmit();
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const room = creating ? roomInput.value.trim() : selectedRoom();
      const name = nameInput.value.trim();
      if (!room || !name) {
        statusText.textContent = !room ? '请填写房间名。' : '请填写游戏昵称。';
        (!room ? roomInput : nameInput).focus();
        return;
      }
      const attempt = { mode: panel.dataset.mode, room, name };
      pending = attempt;
      fields.disabled = true;
      statusText.textContent = '';
      updateSubmit();
      try {
        // Do not reserve a room or start the socket timeout while loading.
        await gameReady;
        if (pending !== attempt || !panel.open) return;
        updateSubmit();
        await net.connect(attempt);
      } catch (err) {
        if (pending === attempt) statusText.textContent = err.message;
        return;
      } finally {
        if (pending === attempt) {
          pending = fields.disabled = false;
          updateSubmit();
        }
      }
      if (!panel.open) return net.disconnect();
      try { localStorage.setItem('tv_lan_name', name); } catch {}
      panel.close();
      onEnter();
    };
  }

  return {
    open: openLobby,
    ready(connection, enter) {
      onEnter = enter;
      net = connection;
      update = createRoomDrawer(hud, top, net, shareUrl);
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
const bean = `<svg class="rg-lan-bean" aria-hidden="true" viewBox="0 0 36 34" stroke="#412719" stroke-width="2.3" stroke-linecap="round">
  <path fill="currentColor" d="M4 23C3 8 9 3 18 3Q32 3 32 23C32 34 4 35 4 23Z"/>
  <path d="M9 13Q11 8 15 8" stroke="#fff3bb"/>
  <path d="M14 16V18M23 15V17M16 22Q19 25 22 21" fill="none"/>
</svg>`;

function createRoomDrawer(hud, top, net, shareUrl) {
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
    roster.replaceChildren();
    for (const player of info.players) {
      const li = document.createElement('li');
      li.innerHTML = bean + '<b></b>';
      if (player.self) li.insertAdjacentHTML('beforeend', '<small>我</small>');
      if (player.isHost) li.insertAdjacentHTML('beforeend', `<span>${star}房主</span>`);
      li.querySelector('svg').style.color = '#' + ((player.color ?? 0xffde34) & 0xffffff).toString(16).padStart(6, '0');
      li.querySelector('b').textContent = player.name;
      roster.append(li);
    }
    const link = shareUrl(info.room);
    if (address.value !== link) address.value = address.title = link;
  };
}

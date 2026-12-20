// The lobby exists only on the cover. The room drawer stays available in-game.
export function createLanUi(net, { onEnter }) {
  const hud = document.querySelector('.rg-hud');
  const load = hud.querySelector('.rg-load');
  const top = hud.querySelector('.rg-top');
  const multi = load.querySelector('.rg-multi');
  const invitation = new URLSearchParams(location.search).get('room');
  const panel = document.createElement('dialog');
  panel.className = 'rg-lan';
  panel.setAttribute('aria-labelledby', 'lan-title');
  panel.innerHTML = `
    <header>
      <h2 id="lan-title">多人游戏</h2>
      <button type="button" class="rg-lan-close" aria-label="关闭多人游戏">×</button>
    </header>
    <form autocomplete="off">
      <fieldset>
        <div class="rg-lan-modes" role="group" aria-label="房间操作">
          <button type="button" data-mode="create">创建房间</button>
          <button type="button" data-mode="join">加入房间</button>
        </div>
        <label>房间名<input class="rg-lan-room" maxlength="16" required placeholder="给房间起个名字"></label>
        <div class="rg-lan-list">
          <div class="rg-lan-caption">在线房间<button type="button" class="rg-lan-refresh">刷新</button></div>
          <div class="rg-lan-rooms" role="radiogroup" aria-label="在线房间"></div>
        </div>
        <label>游戏昵称<input class="rg-lan-name" maxlength="16" required placeholder="输入你的昵称"></label>
      </fieldset>
      <p class="rg-lan-status" role="status"></p>
      <button type="submit" class="rg-lan-join"></button>
    </form>
    <small class="rg-lan-share"></small>`;
  panel.querySelector('h2').prepend(load.querySelector('.rg-mark svg').cloneNode(true));
  load.append(panel);

  const form = panel.querySelector('form');
  const fields = form.querySelector('fieldset');
  const modes = form.querySelectorAll('[data-mode]');
  const nameInput = form.querySelector('.rg-lan-name');
  const roomInput = form.querySelector('.rg-lan-room');
  const submit = form.querySelector('[type=submit]');
  const roomsBox = form.querySelector('.rg-lan-rooms');
  const shareBox = panel.querySelector('.rg-lan-share');
  const statusText = form.querySelector('.rg-lan-status');
  const closeBtn = panel.querySelector('.rg-lan-close');
  try { nameInput.value = localStorage.getItem('tv_lan_name') || ''; } catch {}

  let creating = true, pending = false, connected = false;
  let pollTimer, request, renderedRooms;
  let base = location.origin;
  const shareUrl = room => `${base}/?room=${encodeURIComponent(room)}`;
  const selectedRoom = () => roomsBox.querySelector(':checked')?.value;

  function updateSubmit() {
    submit.disabled = pending || !connected || (!creating && !selectedRoom());
    submit.textContent = pending ? '正在连接…' : creating ? '创建并进入' : '加入游戏';
  }

  function setMode(create) {
    creating = create;
    for (const button of modes) button.setAttribute('aria-pressed', (button.dataset.mode === 'create') === create);
    roomInput.parentElement.hidden = roomInput.disabled = !create;
    roomsBox.parentElement.hidden = create;
    statusText.textContent = '';
    updateSubmit();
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
    if (!rooms.length) roomsBox.textContent = '暂无房间，试试创建一个吧。';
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
    if (!creating && selected && !selectedRoom()) statusText.textContent = '房间已关闭，请重新选择。';
    if (focused) (roomsBox.querySelector(':checked') || roomsBox.querySelector('input'))?.focus();
    roomsBox.scrollTop = scroll;
  }

  async function refreshRooms() {
    if (pending || request || !panel.open) return;
    const controller = new AbortController();
    request = controller;
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('/api/rooms', { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (request !== controller || pending) return;
      connected = true;
      if (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) base = data.lanUrls[0] || location.origin;
      shareBox.textContent = '同一局域网的朋友可访问 ' + base;
      renderRooms(data.rooms);
    } catch {
      if (request !== controller || pending) return;
      connected = false;
      renderedRooms = null;
      roomsBox.textContent = '暂时无法获取房间列表';
      shareBox.textContent = '未连接到联机服务，请打开房主分享的局域网地址。';
    } finally {
      clearTimeout(timer);
      if (request === controller) request = null;
      updateSubmit();
    }
  }

  multi.onclick = () => {
    connected = false;
    renderedRooms = null;
    roomsBox.textContent = '正在查找房间…';
    shareBox.textContent = '正在连接局域网…';
    setMode(!invitation);
    panel.showModal();
    (creating ? roomInput : nameInput).focus();
    refreshRooms();
    pollTimer = setInterval(refreshRooms, 3500);
  };
  closeBtn.onclick = () => panel.close();
  panel.onclose = () => {
    clearInterval(pollTimer);
    request?.abort();
    request = null;
    if (pending) net.disconnect();
  };
  for (const button of modes) button.onclick = () => setMode(button.dataset.mode === 'create');
  form.querySelector('.rg-lan-refresh').onclick = refreshRooms;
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
    pending = fields.disabled = true;
    statusText.textContent = '';
    updateSubmit();
    try {
      await net.connect({ mode: creating ? 'create' : 'join', room, name });
    } catch (err) {
      statusText.textContent = err.message;
      return;
    } finally {
      pending = fields.disabled = false;
      updateSubmit();
    }
    if (!panel.open) return net.disconnect();
    try { localStorage.setItem('tv_lan_name', name); } catch {}
    panel.close();
    onEnter();
  };

  const badge = document.createElement('button');
  badge.type = 'button';
  badge.className = 'rg-lan-badge';
  badge.hidden = true;
  badge.innerHTML = `<i></i><span></span>`;
  const stats = top.querySelector('.rg-stats');
  top.insertBefore(badge, stats);

  const drawer = document.createElement('aside');
  drawer.className = 'rg-lan-drawer';
  drawer.hidden = true;
  drawer.innerHTML = `
    <header>
      <b class="rg-lan-d-title"></b>
      <button type="button" class="rg-lan-d-close" aria-label="关闭">×</button>
    </header>
    <ul class="rg-lan-roster"></ul>
    <div class="rg-lan-rules">左键用工具打晕对方 · 1–4 出招 · 加速冲撞<br>玩家互击不扣血，被撞倒后自动起身。<br>被熊淘汰后可等队友救援 60 秒。放下原木，步行到队友身边，按 E 或点「救援」坐下做心肺复苏。</div>
    <div class="rg-lan-d-share"></div>
    <footer>
      <button type="button" class="rg-lan-copy">复制邀请链接</button>
      <button type="button" class="rg-lan-leave">退出联机</button>
    </footer>
  `;
  hud.append(drawer);

  const dTitle = drawer.querySelector('.rg-lan-d-title');
  const dClose = drawer.querySelector('.rg-lan-d-close');
  const dRoster = drawer.querySelector('.rg-lan-roster');
  const dShare = drawer.querySelector('.rg-lan-d-share');
  const copyBtn = drawer.querySelector('.rg-lan-copy');
  const leaveBtn = drawer.querySelector('.rg-lan-leave');

  badge.addEventListener('click', () => {
    drawer.hidden = !drawer.hidden;
    if (!drawer.hidden) document.exitPointerLock?.();
    badge.blur();
  });
  dClose.addEventListener('click', () => { drawer.hidden = true; });
  leaveBtn.addEventListener('click', () => {
    net.disconnect();
    drawer.hidden = true;
  });
  copyBtn.addEventListener('click', async () => {
    const info = net.getInfo();
    const link = shareUrl(info.room);
    try {
      await navigator.clipboard.writeText(link);
      copyBtn.textContent = '已复制链接';
      setTimeout(() => { copyBtn.textContent = '复制邀请链接'; }, 1600);
    } catch {
      window.prompt('复制此链接发给局域网队友：', link);
    }
  });

  function update(info) {
    if (!info || !info.connected) {
      badge.hidden = true;
      drawer.hidden = true;
      return;
    }
    badge.hidden = false;
    badge.querySelector('span').textContent = `${info.room} · ${info.players.length}人${info.isHost ? ' ★' : ''}`;
    dTitle.textContent = `房间 ${info.room} · 团队 ◎${info.coins}`;
    dRoster.replaceChildren();
    for (const p of info.players) {
      const li = document.createElement('li');
      const dot = document.createElement('i');
      dot.style.background = '#' + ((p.color ?? 0xffde34) & 0xffffff).toString(16).padStart(6, '0');
      const text = document.createElement('span');
      text.textContent = `${p.name}${p.self ? '（我）' : ''}${p.isHost ? ' ★房主' : ''}`;
      li.append(dot, text);
      dRoster.append(li);
    }
    dShare.textContent = `邀请地址：${shareUrl(info.room)}`;
  }

  return { ready() { multi.hidden = false; }, update };
}

// 局域网联机大厅与局内状态面板（仅在联机服务可用时显示）

export function createLanUi(net, { onEnter }) {
  const hud = document.querySelector('.rg-hud');
  const load = hud?.querySelector('.rg-load');
  const top = hud?.querySelector('.rg-top');
  if (!hud || !load || !top) return { ready() {}, update() {} };

  const params = new URLSearchParams(location.search);
  const savedName = localStorage.getItem('tv_lan_name') || '';
  const initialRoom = (params.get('room') || localStorage.getItem('tv_lan_room') || 'FOREST').toUpperCase();

  // 1. 标题页联机面板
  const panel = document.createElement('div');
  panel.className = 'rg-lan';
  panel.hidden = true;
  panel.innerHTML = `
    <div class="rg-lan-head">
      <span class="rg-lan-dot"></span>
      <b>局域网实时联机</b>
      <small>共享林场 · 团队金币</small>
    </div>
    <div class="rg-lan-form">
      <input class="rg-lan-name" type="text" maxlength="14" placeholder="你的昵称（可选）" autocomplete="off">
      <input class="rg-lan-room" type="text" maxlength="12" placeholder="房间号" autocomplete="off">
      <button class="rg-lan-join" type="button" disabled>联机进入</button>
    </div>
    <div class="rg-lan-rooms" hidden></div>
    <div class="rg-lan-share" hidden></div>
    <p class="rg-lan-status" role="status"></p>
  `;
  load.append(panel);

  const nameInput = panel.querySelector('.rg-lan-name');
  const roomInput = panel.querySelector('.rg-lan-room');
  const joinBtn = panel.querySelector('.rg-lan-join');
  const roomsBox = panel.querySelector('.rg-lan-rooms');
  const shareBox = panel.querySelector('.rg-lan-share');
  const statusText = panel.querySelector('.rg-lan-status');

  nameInput.value = savedName;
  roomInput.value = initialRoom;

  // 2. 局内顶部联机徽章 + 浮层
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
    <div class="rg-lan-rules">左键近战 · 数字键 1–4 出招 · 加速冲撞<br>玩家互击不扣血，被撞倒后自动起身。<br>被熊淘汰后可等队友救援 60 秒。放下原木，步行到队友身边，按 E 或点「救援」坐下做心肺复苏。</div>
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

  let assetReady = false;
  let serverAvailable = false;
  let lanUrls = [];
  let pollTimer = null;

  function shareUrl(room) {
    const base = lanUrls[0] || location.origin;
    return `${base}/?room=${encodeURIComponent(room || 'FOREST')}`;
  }

  function renderRooms(list) {
    if (!list.length) {
      roomsBox.hidden = true;
      roomsBox.replaceChildren();
      return;
    }
    roomsBox.hidden = false;
    roomsBox.replaceChildren();
    const label = document.createElement('small');
    label.textContent = '在线房间（点击加入）：';
    roomsBox.append(label);
    for (const r of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rg-lan-chip';
      btn.textContent = `${r.code} · ${r.hostName} · ${r.count}人 · ◎${r.coins}`;
      btn.onclick = () => {
        roomInput.value = r.code;
        doJoin(r.code);
      };
      roomsBox.append(btn);
    }
  }

  async function refreshRooms() {
    if (!location.protocol.startsWith('http')) return;
    try {
      const res = await fetch('/api/rooms', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      serverAvailable = true;
      panel.hidden = false;
      lanUrls = Array.isArray(data.lanUrls) ? data.lanUrls : [];
      renderRooms(data.rooms || []);
      if (lanUrls.length) {
        shareBox.hidden = false;
        shareBox.textContent = `同 Wi-Fi 伙伴打开：${lanUrls[0]}`;
      }
      joinBtn.disabled = !assetReady;
    } catch {
      // 非联机服务模式（如单机 HTML 或普通静态服务器），静默隐藏
    }
  }

  async function doJoin(overrideRoom) {
    if (!assetReady || !serverAvailable) return;
    const room = (overrideRoom ?? roomInput.value).trim().toUpperCase() || 'FOREST';
    const name = nameInput.value.trim();
    localStorage.setItem('tv_lan_room', room);
    if (name) localStorage.setItem('tv_lan_name', name);

    joinBtn.disabled = true;
    statusText.textContent = '正在连接房间…';
    try {
      await net.connect({ room, name });
      statusText.textContent = '';
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      onEnter?.();
    } catch (err) {
      statusText.textContent = err?.message || '连接失败，请确认联机服务正在运行';
      joinBtn.disabled = false;
    }
  }

  joinBtn.addEventListener('click', () => doJoin());
  roomInput.addEventListener('keydown', e => { if (e.key === 'Enter') doJoin(); });
  nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') doJoin(); });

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

  refreshRooms();
  pollTimer = setInterval(() => {
    if (!net.connected && !hud.classList.contains('is-live')) refreshRooms();
  }, 4000);

  return {
    ready() {
      assetReady = true;
      if (serverAvailable) joinBtn.disabled = false;
    },
    update,
  };
}

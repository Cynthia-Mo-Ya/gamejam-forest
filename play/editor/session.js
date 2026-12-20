// Use an explicit playtest URL. A different tab or a normal game must never
// inherit a draft and join a LAN room with different tree indices.
export function switchMode(hash) {
  history.replaceState(null, '', location.pathname + location.search + hash);
  location.reload();
}
const key = () => 'doudou:playtest:' + location.pathname;

export function readPlaytest() {
  if (location.hash !== '#scene-play') return null;
  try {
    const data = JSON.parse(sessionStorage.getItem(key()));
    if (
      data?.format === 'timber-valley-scene-v1' &&
      data.env &&
      data.edits &&
      data.paint &&
      Array.isArray(data.deleted) &&
      Array.isArray(data.copies) &&
      data.copies.length <= 512 &&
      Array.isArray(data.lamps) &&
      data.lamps.length <= 12
    )
      return data;
  } catch {}
  throw Error('试玩数据已失效，请返回场景编辑器重新试玩。');
}

export function bindPlaytest(read, notify, sources) {
  document.querySelector('#return-game').onclick = () => switchMode('#home');
  let popup, token, port, last;
  const send = () => {
    if (!port || !popup || popup.closed) return;
    const { env, lamps } = read();
    const next = JSON.stringify({ env, lamps });
    if (next === last) return;
    last = next;
    port.postMessage({ env, lamps });
  };
  // A dedicated message port also works for local files with opaque origins.
  window.addEventListener('message', (event) => {
    if (!popup || event.source !== popup || event.data !== token || !event.ports[0]) return;
    port?.close();
    port = event.ports[0];
    last = null;
    send();
  });
  const start = document.querySelector('#play-scene');
  start.title = '试玩当前场景 · 按住 Ctrl 或 ⌘ 点击，另开窗口并同步光照';
  start.onclick = (event) => {
    const { marks, camera, ...scene } = read();
    if (!canPlay(scene, sources, notify)) return;
    try {
      const live = event.ctrlKey || event.metaKey;
      if (live) {
        token = crypto.getRandomValues(new Uint32Array(4)).join('-');
        scene.previewToken = token;
      }
      sessionStorage.setItem(key(), JSON.stringify(scene));
      if (live) {
        port?.close();
        port = null;
        popup = window.open('#scene-play', '_blank', 'popup,width=1120,height=720');
        notify(popup ? '已开启双窗口光照预览' : '请允许弹窗或直接点击试玩');
        return;
      }
      switchMode('#scene-play');
    } catch {
      notify('无法写入本标签页，请允许浏览器存储后重试。');
    }
  };
  return send;
}

export function followEditor(draft, onChange) {
  if (!draft?.previewToken || !window.opener || location.hash !== '#scene-play') return;
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }) => onChange(data);
  window.opener.postMessage(draft.previewToken, '*', [port2]);
  window.addEventListener('pagehide', () => port1.close(), { once: true });
}

export function canPlay(scene, sources, notify) {
  const fixed = new Set();
  const copies = new Map(scene.copies.map((item) => [item.id, item.source]));
  for (const id of [...Object.keys(scene.edits), ...scene.deleted, ...copies.values()]) {
    const source = copies.get(id) || id;
    if (!/^(tree-|rock-|river-rock-)/.test(source) && !['hay', 'firewood', 'stump'].includes(source)) fixed.add(source);
  }
  for (const id of Object.keys(scene.paint)) {
    const source = copies.get(id) || id;
    if (/^(ride-|skate|doudou|cable-|bear-)/.test(source)) fixed.add(source);
  }
  if (scene.copies.length > 512) return notify('单次试玩最多支持 512 个副本，请减少副本。');
  const notes = [];
  const poses = [...Object.entries(scene.edits), ...scene.copies.map((copy) => [copy.id, copy])];
  if (
    poses.some(
      ([id, t]) =>
        /^(tree-|rock-|river-rock-)/.test(copies.get(id) || id) && t.s.some((v) => v < 0.25 || v > 4),
    )
  )
    notes.push('树木和石块的试玩缩放范围为 0.25 到 4 倍。');

  if (fixed.size) {
    const names = [...fixed].map((id) => sources.get(id)?.name || id);
    notes.push('以下对象保留游戏位置和交互，角色和载具沿用游戏外观。\n' + names.join('、'));
  }
  if (
    poses.some(
      ([id, t]) =>
        /^(tree-|river-rock-)/.test(copies.get(id) || id) &&
        (t.r[0] || t.r[2] || ((copies.get(id) || id).startsWith('river-rock-') && Math.max(...t.s) - Math.min(...t.s) > 0.001)),
    )
  ) {
    notes.push('树木和河石保持直立，河石按等比缩放处理。');
  }
  if (notes.length && !confirm(notes.join('\n\n') + '\n\n继续试玩？')) return;

  return true;
}

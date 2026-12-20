// Resolve the mode before loading the 3D client so only a normal web game
// can open a lobby. The standalone editor can also embed a scene or playtest.
export function launchMode({protocol, hostname, hash}, {localEditor, editorBuild, snapshot, devServer = false} = {}) {
  const standalone = editorBuild !== undefined;
  const canEdit = standalone ? editorBuild :
    localEditor || ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  const editor = canEdit && !snapshot?.play &&
    (hash === '#scene-editor' || (!!snapshot && !hash));
  const playtest = !!snapshot?.play || (canEdit && hash === '#scene-play');
  const multiplayer = !standalone && !editor && !playtest && /^https?:$/.test(protocol);
  const profile = protocol === 'file:' ? hash : '';
  return {canEdit, devServer:!standalone && devServer, editor, playtest, multiplayer, profile};
}

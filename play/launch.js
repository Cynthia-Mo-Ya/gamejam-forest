// Resolve the mode before loading the 3D client so only a normal web game
// can open a lobby. The standalone editor can also embed a scene or playtest.
export function launchMode({protocol, hostname, hash}, localDevelopment, editorBuild, snapshot) {
  const standalone = editorBuild !== undefined;
  const development = standalone ? editorBuild :
    localDevelopment || ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  const editor = development && !snapshot?.play &&
    (hash === '#scene-editor' || (!!snapshot && !hash));
  const playtest = !!snapshot?.play || (development && hash === '#scene-play');
  const multiplayer = !standalone && !editor && !playtest && /^https?:$/.test(protocol);
  const profile = protocol === 'file:' ? hash : '';
  return {development, editor, playtest, multiplayer, profile};
}

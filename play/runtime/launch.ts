// The page decides which platform services are available. A fragment alone
// cannot enable developer tools, change the map or skip the web lobby.
export function launchMode({protocol, hash}: Pick<Location, 'protocol' | 'hash'>,
  {embedded = false, devServer = false} = {}) {
  const web = !embedded && (protocol === 'http:' || protocol === 'https:');
  const profile = protocol === 'file:' && (hash === '#new-game' || hash === '#full-progress') ? hash : '';
  return {devServer: web && devServer, multiplayer: web, profile};
}

import {createLanUi} from './lan-ui.js';
import {createLanNet} from '../net.js';
import {createTeamHud} from './team-hud.js';
import {createRemotePlayers} from './remote-players.js';

export function openLobby(panels) {
  const ui = createLanUi(panels);
  return {
    ui, createTeamHud, createRemotePlayers,
    connect(sim, peerTreeHit) {
      const status = document.querySelector('.rg-manual header small');
      return createLanNet(sim, info => {
        ui.update(info);
        status.textContent = info.connected ? '联机中' : '已暂停';
      }, peerTreeHit);
    },
  };
}

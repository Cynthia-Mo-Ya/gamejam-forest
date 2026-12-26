// Separate entry point. No socket, prediction, peer model or team HUD is
// needed to draw the title or play a local session.
export {createLanNet} from '../net.ts';
export {createTeamHud} from './team-hud.js';
export {createRemotePlayers} from './remote-players.js';

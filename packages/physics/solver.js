// Default for the game and Node replays. Boot initializes the shared WASM
// bindings once before creating a simulation.
import * as rapier from '../../play/vendor/rapier.min.js';
import {rapierWorld} from './rapier-world.js';
export const World=rapierWorld(rapier);

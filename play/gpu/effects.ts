// Keep this dependency type-only. Devices using WebGL2 should never have
// to download the node material compiler or the WebGPU backend.
type Details=typeof import('./details.js');
type Effects=typeof import('./characters.js') & typeof import('./scenery.js')
  & typeof import('./river.js') & typeof import('./rocks.js') & Details
  & {notch:ReturnType<Details['createNotch']>};

export let effects:Effects|null=null;
export function useEffects(implementation:Effects|null){effects=implementation}

// Keep this dependency type-only. Devices using WebGL2 should never have
// to download the node material compiler or the WebGPU backend.
type Details=typeof import('./details.ts');
type Effects=typeof import('./characters.ts') & typeof import('./scenery.ts')
  & typeof import('./river.ts') & typeof import('./rocks.ts') & Details
  & {notch:ReturnType<Details['createNotch']>};

export let effects:Effects|null=null;
export function useEffects(implementation:Effects|null){effects=implementation}

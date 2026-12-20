// There is one active world per page. Loading this small switch does not
// download the TSL compiler or the WebGPU backend in the WebGL edition.
export let effects=null;
export function useEffects(implementation){effects=implementation}

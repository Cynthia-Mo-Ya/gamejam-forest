// The build resolves the same archive to published URLs (web) or embedded
// data (Douyin and test fixtures). Typechecking needs no generated files.
declare module '@scene/metadata-url' {
  const url:string;
  export default url;
}
declare module '@scene/geometry-url' {
  const url:string;
  export default url;
}
declare module '@scene/metadata' {
  const scene:import('./scene-types.ts').PackedScene;
  export default scene;
}
declare module '@scene/geometry' {
  const bytes:Uint8Array<ArrayBuffer>;
  export default bytes;
}

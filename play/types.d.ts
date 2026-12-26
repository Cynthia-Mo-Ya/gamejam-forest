// Shared renderer contracts. The browser and embedded hosts use the same view.

// --- Engine & renderer preferences ---

export type RendererMode = 'webgpu' | 'webgl' | 'webgl2';
export type PhysicsMode = 'rapier';

export interface EnginePreferences {
  renderer: 'webgpu' | 'webgl' | 'webgl2';
  physics: PhysicsMode;
}

export interface WorldOptions {
  cue?:ReturnType<typeof import('./audio/audio.ts').createAudio>['cue'];
  faceArt?:object;
  paperArt?:HTMLImageElement;
  poster?:Promise<ImageData|undefined>;
  createRemotePlayers?:typeof import('./lan/remote-players.ts').createRemotePlayers;
}

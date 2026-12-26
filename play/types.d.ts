// Shared renderer contracts. The browser and embedded hosts use the same view.

// --- Engine & renderer preferences ---

export type RendererMode = 'webgpu' | 'webgl' | 'webgl2';
export type PhysicsMode = 'rapier';

export interface EnginePreferences {
  renderer: 'webgpu' | 'webgl' | 'webgl2';
  physics: PhysicsMode;
}

// --- Shader compiler helpers ---

export interface ProgramLike {
  usedTimes?: number;
  isReady?: () => boolean | null;
  getUniforms?: () => unknown;
}

export interface GLContextLike {
  flush?: () => void;
  isContextLost: () => boolean;
}

export interface CompilerRenderer {
  isWebGLRenderer?: boolean;
  info?: { programs?: ProgramLike[] };
  compile?: (objects: unknown, camera: unknown, scene?: unknown) => void;
  compileAsync?: (objects: unknown, camera: unknown, scene?: unknown) => Promise<unknown>;
  getRenderTarget: () => unknown;
  setRenderTarget: (target: unknown) => void;
  getContext?: () => GLContextLike;
}


export interface WorldOptions {
  cue?:ReturnType<typeof import('./audio/audio.ts').createAudio>['cue'];
  faceArt?:object;
  paperArt?:HTMLImageElement;
  poster?:Promise<ImageData|undefined>;
  createRemotePlayers?:typeof import('./lan/remote-players.js').createRemotePlayers;
}

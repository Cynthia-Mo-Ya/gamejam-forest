// Pure TypeScript declarations shared by checkJs modules. Zero runtime code.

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

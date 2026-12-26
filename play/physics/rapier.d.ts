interface RapierWorld {
  addBody(body: object): void;
  removeBody(body: object): void;
  step(dt: number): void;
  dispose(): void;
}
interface WorldConstructor {
  new(options: {gravity: {x: number; y: number; z: number}}): RapierWorld;
  obstacle(options: object): object;
}
export function initRapier(loadBytes?: () => Promise<ArrayBuffer | Uint8Array>): Promise<WorldConstructor>;

import type { WheelBet, RouletteTable, RouletteState, RouletteClock, WorldLog, RouletteLog } from '../core/state.js';
type Point = { x: number; y: number };
type Stake = Pick<RouletteLog, 'basePrice' | 'multiplier'>;
type Result = { color: string; won: boolean; value: number };
type Player = Partial<Point> & { driving?: boolean; chase?: unknown };
export const rugU: number, rugDepth: number, rugWidth: number, rugLength: number, rugTop: number;
export const wheelU: number, wheelDepth: number, wheelRadius: number, wheelHeight: number, spinSeconds: number;
export const bets: Record<WheelBet, {name: string; factor: number; color: string}>;
export const pockets: (keyof typeof bets)[];
export function onRug(door: Point | undefined, x: number, y: number): boolean;
export function nearTable(door: Point | undefined, p: Player, hasLogs?: boolean): boolean;
export function logPrice(log: Stake | null | undefined): number;
export function canStake(log: Stake, bet: string | null): bet is WheelBet;
export function canStakeAll(logs: Stake[], bet: string | null): bet is WheelBet;
export function lockedStake(table: RouletteTable | undefined, log: RouletteLog): boolean | undefined;
export function newTable(): RouletteTable;
export function beginSpin(table: RouletteTable, random?: () => number): boolean;
export function stepSpin(table: RouletteTable, dt: number): Result | undefined;
export function createTable(layout: {nodes?: {Z?: Point}}, state: Player & {roulette: RouletteTable},
  physics: {
    lockStake(log: RouletteLog): void;
    resolveStake(log: RouletteLog, won: boolean): void;
    settledStakes(): RouletteLog[];
  },
  say: (message: string) => void, cue: (name: string, pitch?: number) => void, random?: () => number): {
  tick(dt: number): Result | undefined;
  interact(controls: {wood?: boolean; trade?: boolean; bet?: string}, net?: {isClient?: boolean; onWheel?(bet: string, logs?: RouletteLog[]): void} | null): boolean;
  hint(): string;
  receive(packet: RouletteState | RouletteClock, logs: ReadonlyMap<string, WorldLog>, snapshot?: boolean): void;
};

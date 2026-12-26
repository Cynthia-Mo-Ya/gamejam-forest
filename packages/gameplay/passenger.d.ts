import type { PoseState, TruckInfo } from '../core/state.js';
type Point = { x: number; y: number };
type Peer = { id: string; target: PoseState; lastSeen?: number };
type Obstructed = (a: Point, b: Point) => boolean;
export function passengerStopped(truck: Pick<TruckInfo, 'speed'> | null | undefined): boolean;
export function canBoardPassenger(s: PoseState | null, driver: PoseState | null): boolean;
export function hasPassenger(peers: ReadonlyMap<string, Peer> | undefined, ownerId: string): boolean;
export function findPassengerSeat<P extends Peer>(s: Point, peers: ReadonlyMap<string, P> | undefined, obstructed: Obstructed): P | undefined;
export function passengerExit(t: TruckInfo, canStand: (x: number, y: number) => boolean, obstructed: Obstructed): Point | undefined;

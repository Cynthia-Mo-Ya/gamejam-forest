import type {Point} from './math.ts';
import type {WheelBet} from './state.js';

// The same actions feed fixed simulation ticks in the page, the solo
// worker and the room. Axis values give the network boundary its limits.
export const buttons = ['jump','strike','holding','holdStrike','released','snap','board','trade','pet','wood',
  'dodge','returnHome','camera','reset','cable','cancel','map','mouseLook','orbiting','touch'] as const;
export const axes = {forward:1,right:1,run:1,look:Math.PI,turn:Math.PI,pitch:Math.PI,woodHold:60,woodRelease:60};
export type Button = typeof buttons[number];
type Axis = keyof typeof axes;
type Point3 = Point & {z:number};
export type Hit = Partial<Point3> & {index:number;point?:Point3};
export type Actions = Partial<Record<Button,boolean> & Record<Axis,number>> & {
  lock?:number; bearIndex?:number; attack?:number; aim?:Point; aimPoint?:Point3;
  hit?:Hit|null; bet?:WheelBet;
};

// Only the local presentation uses zoom and photo controls. The view
// supplies a log object, but the worker can only receive its local ID.
export type Controls<Wood = object> = Actions & {
  woodLog?: Wood | null;
  zoom?: number;
  photo?: boolean;
  shutter?: boolean;
  fov?: number;
  paused?: boolean;
};

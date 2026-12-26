import type {SoloRecord} from '../../packages/persistence/solo-record.ts';
import type {ViewDelta} from '../../packages/simulation/view-delta.ts';
import type {SoloInput, TickView} from '../../packages/simulation/solo-ticks.ts';

export interface Setup {
  type: 'init';
  terrain: object;
  record: SoloRecord;
  studio: boolean;
  tutorial: boolean;
  thirdPerson: boolean;
}

export type Command = Setup | SoloInput | {type: 'resume'};
export type Reply =
  | {type: 'ready'; delta: ViewDelta}
  | {type: 'frames'; frames: TickView[]}
  | {type: 'error'; message: string};

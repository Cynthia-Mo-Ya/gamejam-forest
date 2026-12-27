import type {Face,bounds} from '../../packages/gameplay/face-config.ts';
import type {Hsv} from './skin-palette.ts';
import type {Panel} from './handheld-renderer.ts';

export type Part=keyof typeof bounds;
export interface StudioState {
  face:Face;part:Part;editing:boolean;palette:(Hsv & Pick<Face,'skin'>)|null;
  zoom:boolean;notice:string;saved:boolean;
  hover:string|null;pressed:string|null;focus:string|null;scales:Record<string,number>;
}
export function studioState(face:Face):StudioState{
  return {face,part:'face',editing:false,palette:null,zoom:false,notice:'',saved:false,
    hover:null,pressed:null,focus:null,scales:{}};
}

export interface Control {
  layer:Panel|'keys';
  mode:'both'|'view'|'palette'|'pick'|'edit';
  id:string;label:string;x:number;y:number;w:number;h:number;
}

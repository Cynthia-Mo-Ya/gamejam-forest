import type {GameState} from '../../packages/simulation/state.ts';
import type {Face} from '../../packages/gameplay/face-config.ts';
import type {FacePainter} from '../studio/face-art.ts';

export type Paint=(config:Face,art:FacePainter)=>number;
export type ActorFace=ReturnType<typeof actorFace>;
import {defaults} from '../../packages/gameplay/face-config.ts';

export function actorFace(s:GameState,art:FacePainter,paint:Paint){
  const acting=expressions(art);
  let key:string|undefined;
  return (eyes=4,mouth:number|'gasp'=3,skin='#ffbf26')=>{
    const k=[eyes,mouth,skin].join('/');
    if(k===key)return;
    key=k;
    // The startled expression is a film overlay. Persistent faces always use
    // a real mouth ID, even if the player skips during this frame.
    const panic=mouth==='gasp';
    s.characterColor=paint({...defaults(),eyes,mouth:panic?8:mouth,skin},panic?acting:art);
  };
}

// Keep the playable face projection. Only the ink changes for this take.
function expressions(art:FacePainter):FacePainter {
  return {drawFace(canvas,config){
    art.drawFace(canvas,{...config,eyes:4,mouth:8,upper:[0,-7,1.06]});
    const c=canvas.getContext('2d')!;
    c.clearRect(201,164,107,85);
    c.save();
    c.lineCap='round';c.lineJoin='round';
    const fill=(d:string,color:string)=>{c.fillStyle=color;c.fill(new Path2D(d))};
    fill('M215 198 C211 176 232 164 256 163 Q294 164 298 189 C304 224 277 237 253 235 Q218 236 215 198','#2e1916');
    fill('M228 181 Q255 158 285 178 L281 187 Q255 180 231 190Z','#fffee3');
    fill('M227 215 Q232 196 259 206 Q279 198 286 214 C278 232 239 237 227 215','#f1786a');
    fill('M345 90 Q370 122 358 133 Q344 142 336 128 Q335 116 345 90','#473328');
    fill('M345 98 Q364 121 355 130 Q343 136 340 124 Q342 110 345 98','#a3e9fa');
    fill('M345 110 Q352 128 342 122Z','#fff');
    c.restore();
  }};
}

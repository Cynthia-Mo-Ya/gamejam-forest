import type {Color} from 'three';
import type {FacePainter} from '../../studio/face-art.ts';
import type {Face} from '../../../packages/gameplay/face-config.ts';
import type {PoseState} from '../../../packages/core/state.js';
import {smooth} from '../../../packages/gameplay/travel.ts';
import {landTime,wakeTiming} from '../../../packages/gameplay/defeat.ts';

// Each shot starts on a readable face. Only animate while the camera
// is looking at it, using the same rig clocks for local and remote beans.
const blinkStart=landTime-.12,eyesShut=.60,tongueSettled=1.03;
const wakeBlink=.85,restored=wakeTiming.seated-.06;
export function defeatExpression(s:Pick<PoseState,'hp'|'defeat'>){
  const d=s.defeat;
  if(!d)return null;
  if(d.wake!=null)return d.wake>=restored?null:{waking:true,t:Math.round(d.wake*30)/30};
  if(!('elapsed' in d)||s.hp||!(d.elapsed>blinkStart))return null;
  return {waking:false,t:Math.round(Math.min(d.elapsed,tongueSettled)*30)/30};
}

// Coordinates in the face atlas, centred between the eyes. The uneven
// strokes and different eye angles follow the two player-supplied sketches.
export function drawDefeatFace(canvas:HTMLCanvasElement,{waking,t}:NonNullable<ReturnType<typeof defeatExpression>>,
  color:Color,art:FacePainter,face:Face){
  const dark=.2126*color.r+.7152*color.g+.0722*color.b<.12;
  const ease=(a:number,b:number)=>smooth((t-a)/(b-a));
  const blink=waking?1-ease(wakeBlink,restored):ease(blinkStart,eyesShut);
  const ctx=canvas.getContext('2d')!;
  if(blink<1)art.drawFace(canvas,face,blink);
  else ctx.clearRect(0,0,canvas.width,canvas.height);
  if(blink<.5)return;
  ctx.save();
  ctx.globalAlpha=smooth(2*blink-1);
  ctx.translate(256,0);
  ctx.lineCap=ctx.lineJoin='round';
  const ink='#170f10',paper='#fff0cf';
  // Trace the path under the deformation, then stroke with the original
  // pen width so a shut eye still reads as a solid eyelid.
  function fold(y:number,amount:number,width=1){
    ctx.save();
    ctx.translate(0,y);
    ctx.scale(width,Math.max(.001,amount));
    ctx.translate(0,-y);
    ctx.beginPath();
  }
  function stroke(width:number){
    ctx.strokeStyle=ink;
    ctx.lineWidth=width;
    ctx.stroke();
    if(dark){
      // A narrow paper rim separates the ink from very dark custom skins.
      ctx.globalCompositeOperation='destination-over';
      ctx.strokeStyle=paper;
      ctx.lineWidth=width+8;
      ctx.stroke();
      ctx.globalCompositeOperation='source-over';
    }
  }
  if(!waking){
    const cross=ease(eyesShut,.86);
    fold(108,cross);
    ctx.moveTo(-93,99);
    ctx.bezierCurveTo(-71,103,-48,109,-27,130);
    ctx.moveTo(-88,133);
    ctx.quadraticCurveTo(-66,107,-31,85);
    ctx.moveTo(16,76);
    ctx.bezierCurveTo(45,100,63,114,92,114);
    ctx.moveTo(27,128);
    ctx.quadraticCurveTo(53,103,85,76);
    ctx.restore();
    stroke(10+5*cross);
    // Keep the tongue above the neck crease where the skin twists as the
    // head rolls toward the camera. The lower loop widens in the turn.
    const tongue=ease(.69,.96);
    const bounce=1+.19*Math.sin(Math.PI*ease(.86,tongueSettled));
    fold(176,tongue*bounce);
    ctx.moveTo(-49,181);
    ctx.bezierCurveTo(-32,164,4,156,29,155);
    ctx.bezierCurveTo(54,153,50,197,28,198);
    ctx.bezierCurveTo(11,199,6,176,10,157);
    ctx.restore();
    stroke(11+2*tongue);
  }else{
    const open=1-ease(.58,wakeBlink);
    const lift=1-ease(.56,wakeBlink-.01);
    fold(108,lift);
    ctx.moveTo(-56,64);
    ctx.bezierCurveTo(-56,76,-33,74,-28,60);
    ctx.moveTo(18,58);
    ctx.bezierCurveTo(20,69,40,68,45,52);
    ctx.restore();
    if(lift>0)stroke(10*lift);
    fold(108,open);
    ctx.moveTo(-41,79);
    ctx.bezierCurveTo(-64,98,-95,112,-95,129);
    ctx.bezierCurveTo(-93,160,-54,148,-39,122);
    ctx.bezierCurveTo(-31,107,-33,90,-39,72);
    ctx.closePath();
    ctx.moveTo(28,65);
    ctx.bezierCurveTo(30,96,39,117,60,127);
    ctx.bezierCurveTo(77,135,82,119,91,136);
    ctx.bezierCurveTo(101,135,92,123,84,118);
    ctx.bezierCurveTo(87,94,49,92,28,65);
    ctx.closePath();
    ctx.restore();
    ctx.fillStyle=ink;
    ctx.fill();
    stroke(10-5*open);
    // The catchlights appear only once there's room inside the lids.
    const shine=smooth((open-.36)/.64);
    ctx.save();
    ctx.translate(0,108*(1-open));
    ctx.scale(1,Math.max(.001,open));
    ctx.fillStyle=paper;
    ctx.beginPath();
    ctx.ellipse(-62,111,11*shine,7*shine,-.75,0,2*Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(56,99,11*shine,7*shine,.69,0,2*Math.PI);
    ctx.fill();
    ctx.restore();
    // The lower lip trembles until the head lifts off the pillow.
    const pout=1-ease(.59,wakeBlink);
    const tremble=pout*Math.sin(33*t);
    fold(176,pout+.13*tremble,.71+.29*pout);
    ctx.moveTo(-53,184);
    ctx.bezierCurveTo(-47,211,-29,219,-18,199);
    ctx.quadraticCurveTo(-9,177,0,194);
    ctx.quadraticCurveTo(9,211,18,198);
    ctx.quadraticCurveTo(27,184,34,193);
    ctx.quadraticCurveTo(43,204,52,192);
    ctx.bezierCurveTo(63,172,69,200,84,198);
    ctx.restore();
    stroke(11+pout);
  }
  ctx.restore();
}

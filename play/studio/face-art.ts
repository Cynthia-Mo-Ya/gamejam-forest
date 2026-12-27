import {nosePlacement} from './nose-placement.ts';
import type {Face} from '../../packages/gameplay/face-config.ts';
import type {faceAssets} from '../data/face-assets.ts';
import {onSessionEnd} from '../runtime/session.ts';
import {expressionIds} from '../../packages/gameplay/face-config.ts';
import {eyes,mouths,clamp,prepareStamps} from './face-stamps.ts';
import {caseTexture} from './case-art.ts';

function loadSheet(url:string) {
  return new Promise<HTMLImageElement>((resolve,reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('表情屋图集加载失败'));
    image.src = url;
  });
}

export async function loadFaceArt(assets:Omit<typeof faceAssets,'font'> & {font:string|ArrayBuffer}) {
  // Canvas lettering is stamped once, so load the original typeface first.
  // In a single-file game the font is already available as bytes. Avoid
  // passing its full base64 data URL through the CSS parser and loader.
  const source=typeof assets.font==='string'?`url("${assets.font}")`:assets.font;
  const font = new FontFace('DoudouKuaile',source);
  document.fonts.add(font);
  onSessionEnd(()=>document.fonts.delete(font));
  const [base,extra,caseImage,coinImage] = await Promise.all([
    loadSheet(assets.expressions),loadSheet(assets.extra),loadSheet(assets.handheld),loadSheet(assets.coin),font.load()
  ]);
  const stamps=await prepareStamps(base,extra);
  function option(part:'eyes'|'mouth'|'nose',id:number) {
    return stamps[part][part==='nose' ? id-1 : expressionIds[part].indexOf(id)];
  }

  function drawFace(canvas:HTMLCanvasElement,config:Face,blink=0) {
    // Bind-space projection covers x = [-.32,.32], y = [0,.64] from the crown.
    if (canvas.width!==512 || canvas.height!==512) canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0,0,512,512);
    const [dx,dy,s] = config.face;
    function place(img:HTMLCanvasElement,[px,py,ps]:Face['face'],x:number,y:number,width:number,closedY:number) {
      // The playable rig wears jeans. Fit the original face above the highest
      // belt (30% from the crown) even when changing clothes after creation.
      // Keep drag offsets in thousandths of body height on both screens.
      const scale = .76*s, w = width*scale*ps, h = w*img.height/img.width;
      const cx = x*scale+(dx+px*s)/1000;
      const cy = .175+(y-.254)*scale+(dy+py*s)/1000;
      const left = clamp(cx-w/2,-.175,.175-w);
      const top = clamp(cy-h/2,.035,.295-h);
      if(blink){
        // Fold each custom feature towards its own resting line, including
        // faces whose eyes or mouth have been dragged away from the centre.
        const centre=800*(top+h/2)*(1-blink)+closedY*blink;
        const height=800*h*(1-blink);
        ctx.globalAlpha=1-blink*blink;
        ctx.drawImage(img,256+800*left*(1-blink/3),centre-height/2,800*w*(1-blink/3),height);
        ctx.globalAlpha=1;
      }else ctx.drawImage(img,256+800*left,800*top,800*w,800*h);
    }
    const e = expressionIds.eyes.indexOf(config.eyes), m = expressionIds.mouth.indexOf(config.mouth), n = config.nose-1;
    place(stamps.eyes[e],config.upper,0,eyes[e][5],eyes[e][4],108);
    if (n) {
      const {x,y,width}=nosePlacement(e,n);
      place(stamps.nose[n]!,config.nose_transform,x,y,width,143);
    }
    place(stamps.mouth[m],config.lower,0,mouths[m][5],mouths[m][4],176);
  }
  return {drawFace,stamp:option,base,extra,caseImage:caseTexture(caseImage),coinImage,eyes,mouths};
}

export type FaceArt=Awaited<ReturnType<typeof loadFaceArt>>;
export type FacePainter=Pick<FaceArt,'drawFace'>;

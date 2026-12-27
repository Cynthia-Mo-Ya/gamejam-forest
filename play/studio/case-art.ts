import {makeCanvas,smooth} from './face-stamps.ts';

// The JPEG has a continuous ink outline. Only the white paper connected to
// its outer corner is background. The LCDs and highlights stay opaque.
export function maskCasePaper(rgba:Uint8ClampedArray,width:number) {
  const queue=new Uint32Array(rgba.length/4);
  let next=0,end=0;
  function visit(i:number) {
    if(rgba[i+3]!==255)return;
    const light=(rgba[i]+2*rgba[i+1]+rgba[i+2])/4;
    if(light>=190){
      rgba[i+3]=0;
      queue[end++]=i;
    }else if(light>58){
      // Remove the white matte from antialiased ink on the outside edge.
      const a=(255-light)/(255-55);
      for(let j=i;j<i+3;j++)rgba[j]=255-(255-rgba[j])/a;
      rgba[i+3]=255*a;
    }
  }
  const stride=width*4;
  visit(0);
  while(next<end){
    const i=queue[next++],column=i%stride;
    if(column)visit(i-4);
    if(column+4<stride)visit(i+4);
    if(i>=stride)visit(i-stride);
    if(i+stride<rgba.length)visit(i+stride);
  }
}

// The sketch also has white paper trapped *inside* the ink, notably along
// the lid, hinge and feet. Extend the case colours into those narrow gaps.
// Coordinates refer to the 1527 x 1079 drawing, before any display scaling.
export function toneCaseRim(rgba:Uint8ClampedArray,width:number) {
  const stride=4*width,height=rgba.length/stride;
  const shell=[224,221,153],shadow=[174,168,99],ink=[50,48,51];
  function fill(i:number,tint:number[]) {
    if(!rgba[i+3])return;
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
    const lo=Math.min(r,g,b),chroma=Math.max(r,g,b)-lo;
    // Only neutral paper, including its transition into the dark strokes.
    // Warm yellow brush highlights already have their own colour.
    const amount=smooth(54,126,lo)*(1-smooth(40,60,chroma));
    for(let c=0;c<3;c++)rgba[i+c]-=Math.max(0,rgba[i+c]-tint[c])*amount;
  }
  function edge(i:number,step:number,length:number,tint:number[]) {
    while(length&&rgba[i+3]===0){i+=step;length--}
    for(let n=0;n<Math.min(length,34);n++,i+=step)fill(i,tint);
  }
  for(let x=0;x<width;x++){
    edge(4*x,stride,height,shell);
    edge((height-1)*stride+4*x,-stride,height,ink);
  }
  for(let y=0;y<height;y++){
    const row=y*stride,tint=y>=1039?ink:y>=990?shadow:shell;
    edge(row,4,width,tint);
    edge(row+stride-4,-4,width,tint);
    if(y>=517&&y<=559)for(let x=0;x<width;x++)fill(row+4*x,shadow);
  }
}

export function caseTexture(image:HTMLImageElement) {
  const {width,height}=image;
  const canvas=makeCanvas(width,height),ctx=canvas.getContext('2d')!;
  ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,width,height);
  maskCasePaper(pixels.data,width);
  toneCaseRim(pixels.data,width);
  ctx.putImageData(pixels,0,0);
  return canvas;
}

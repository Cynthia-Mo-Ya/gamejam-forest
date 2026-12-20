import {drawRecruitPoster,posterWidth,posterHeight} from './recruit-poster.js';
import {field,sampleGrid} from './terrain-sample.js';
import {buildNow} from './loading-steps.js';
import {surface} from './travel.js';

// One job per worker. Transfer the original pixels and Float32 buffers,
// without a JPEG round trip or a second copy of the terrain.
self.onmessage=({data})=>{
  if(data==='poster'){
    const canvas=new OffscreenCanvas(posterWidth,posterHeight);
    const context=canvas.getContext('2d',{willReadFrequently:true});
    drawRecruitPoster(context);
    const image=context.getImageData(0,0,posterWidth,posterHeight);
    self.postMessage(image,[image.data.buffer]);
  }else{
    const {layout,mobile}=data;
    const sample=field(layout,(x,y)=>surface(layout,x,y));
    const grid=buildNow(sampleGrid(layout,mobile,sample));
    self.postMessage(grid,[grid.positions.buffer,grid.colors.buffer,grid.path.buffer]);
  }
};

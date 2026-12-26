import {recruitPosterPixels,posterWidth,posterHeight} from './render/recruit-poster.js';
import {field,sampleGrid} from './render/landscape/terrain-sample.js';
import {buildNow} from './runtime/loading-steps.ts';
import {surface} from '../packages/gameplay/travel.ts';

// One job per worker. Transfer the original pixels and terrain buffers,
// without a JPEG round trip or a second copy of the terrain.
self.onmessage=({data})=>{
  if(data==='poster'){
    const canvas=new OffscreenCanvas(posterWidth,posterHeight);
    const context=canvas.getContext('2d',{willReadFrequently:true});
    const image=buildNow(recruitPosterPixels(context));
    self.postMessage(image,[image.data.buffer]);
  }else{
    const {layout,mobile}=data;
    const sample=field(layout,(x,y)=>surface(layout,x,y));
    const grid=buildNow(sampleGrid(layout,mobile,sample));
    self.postMessage(grid,[grid.positions.buffer,grid.colors.buffer,grid.path.buffer,grid.indices.buffer,grid.normals.buffer]);
  }
};

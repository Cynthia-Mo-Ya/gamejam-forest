import assert from 'node:assert/strict';
import sharp from 'sharp';

// A canvas can submit draws yet composite as a transparent rectangle.
// Inspect the *screen*, away from touch buttons, the quest and the HUD.
export async function checkCabinImage(path){
  const screen=sharp(path);
  const {width,height}=await screen.metadata();
  assert.ok(width>height,'Expected a landscape screenshot at '+path);
  const centre=await screen.extract({
    left:Math.floor(width*3/8),top:Math.floor(height/4),
    width:Math.floor(width/4),height:Math.floor(height/2)
  }).removeAlpha().greyscale().resize(64,64).raw().toBuffer();
  assert.ok(new Set(centre).size>32,'Missing cabin image at '+path);
}

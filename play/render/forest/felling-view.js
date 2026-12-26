import * as T from '../../vendor/three.module.min.js';
import {releaseClone} from '../release-view.ts';
import {fellingPreview,stumpHeight} from '../../../packages/gameplay/harvest.ts';
import {prepareCut,stumpFrom,fallingCrown,notch,woodChips} from './timber.js';

// The film and gameplay share meshes, but their live tree objects differ.
export function fellingView(scene,{trees,cutSource,clearCutPreview},prepareLog){
  const stumps=[],crowns=[],cuts=[],hitCounts=[],chips=woodChips(scene);
  const pendingCuts=new Map();
  const previewCut=fellingPreview(tree=>{
    prepareLog(tree.kind);
    pendingCuts.set(tree,prepareCut(tree,cutSource(tree.index,true)));
  },()=>{
    pendingCuts.clear();
    clearCutPreview();
  });
  function update(s,worldDt){
    trees.forEach((o,i)=>{
      if(!o)return;
      const tree=s.trees[i];
      if(!tree.hits&&!tree.cut&&!stumps[i]&&!crowns[i]&&!hitCounts[i])return;
      // The film can fell a tree without another impact, or hand off to
      // a different tree with identical damage. Only impacts emit chips.
      const changed=tree.hits!==(hitCounts[i]||0);
      if(changed||!!stumps[i]!==!!tree.cut||cuts[i]&&cuts[i].owner!==tree){
        const mark=tree.marks.at(-1);
        if(mark&&changed){
          const hit=new T.Vector3(mark.x,mark.y,mark.z);
          chips.trigger(o.userData.near.children[0].localToWorld(hit),tree,s);
        }
        hitCounts[i]=tree.hits;
        if(mark&&!tree.cut){
          cuts[i]??=notch(o.userData.near);
          cuts[i].owner=tree;
          cuts[i].update(tree);
        }else if(cuts[i]){
          cuts[i].remove();cuts[i]=null;
        }
      }
      if(tree.cut){
        o.visible=false;
        if(!stumps[i]){
          stumps[i]=stumpFrom(tree,o.userData.near,pendingCuts.get(tree));
          scene.add(stumps[i]);
        }
      }else if(stumps[i]){
        releaseClone(stumps[i]);
        for(const part of stumps[i].children)part.geometry.dispose();
        stumps[i]=null;
      }
      if(tree.fall){
        if(!crowns[i]){
          crowns[i]=fallingCrown(o.userData.near,stumpHeight(tree),pendingCuts.get(tree));
          scene.add(crowns[i].group);
        }
        crowns[i].update(tree.fall);
      }else if(crowns[i]){
        crowns[i].dispose();crowns[i]=null;
      }
      if(!tree.cut&&s.swing&&s.swingTree===i&&(!s.stroke||s.stroke.landed))o.rotation.z=Math.sin(s.swing*24)*.019;
    });
    previewCut(s);
    chips.update(worldDt);
  }
  return {update,clearChips:()=>chips.update(1)};
}

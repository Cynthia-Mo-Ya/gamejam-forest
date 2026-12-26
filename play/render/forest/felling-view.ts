import * as T from '../../vendor/three.module.min.js';
import {releaseClone} from '../release-view.ts';
import {fellingPreview,stumpHeight} from '../../../packages/gameplay/harvest.ts';
import {stumpFrom,fallingCrown} from './timber.ts';
import {prepareCut} from './cut-geometry.ts';
import {notch,woodChips} from './chop-effects.ts';

import type {GameState} from '../../../packages/simulation/state.ts';
import type {Tree} from '../../../packages/physics/timber-types.ts';
import type {plantForest} from './forest.ts';

type Views=Pick<ReturnType<typeof plantForest>,'trees'|'cutSource'|'clearCutPreview'>;
type Cut=ReturnType<typeof notch> & {owner?:Tree};

// The film and gameplay share meshes, but their live tree objects differ.
export function fellingView(scene:T.Scene,{trees,cutSource,clearCutPreview}:Views,prepareLog:(kind:string)=>void){
  const stumps:(T.Group|null)[]=[],crowns:(ReturnType<typeof fallingCrown>|null)[]=[];
  const cuts:(Cut|null)[]=[],hitCounts:number[]=[],chips=woodChips(scene);
  const pendingCuts=new Map<Tree,ReturnType<typeof prepareCut>>();
  const previewCut=fellingPreview<Tree>(tree=>{
    prepareLog(tree.kind);
    pendingCuts.set(tree,prepareCut(tree,cutSource(tree.index,true)));
  },()=>{
    pendingCuts.clear();
    clearCutPreview();
  });
  function update(s:GameState,worldDt:number){
    trees.forEach((o,i)=>{
      if(!o)return;
      const tree=s.trees[i];
      if(!tree.hits&&!tree.cut&&!stumps[i]&&!crowns[i]&&!hitCounts[i])return;
      // The film can fell a tree without another impact, or hand off to
      // a different tree with identical damage. Only impacts emit chips.
      const changed=tree.hits!==(hitCounts[i]||0);
      const current=cuts[i],stump=stumps[i],crown=crowns[i];
      if(changed||!!stump!==tree.cut||current&&current.owner!==tree){
        const mark=tree.marks.at(-1);
        if(mark&&changed){
          const hit=new T.Vector3(mark.x,mark.y,mark.z);
          chips.trigger(o.userData.near.children[0].localToWorld(hit),tree,s);
        }
        hitCounts[i]=tree.hits;
        if(mark&&!tree.cut){
          const cut:Cut=cuts[i]??=notch(o.userData.near);
          cut.owner=tree;
          cut.update(tree);
        }else if(current){
          current.remove();cuts[i]=null;
        }
      }
      if(tree.cut){
        o.visible=false;
        if(!stump){
          const next=stumps[i]=stumpFrom(tree,o.userData.near,pendingCuts.get(tree));
          scene.add(next);
        }
      }else if(stump){
        releaseClone(stump);
        for(const part of stump.children)if(part instanceof T.Mesh)part.geometry.dispose();
        stumps[i]=null;
      }
      if(tree.fall){
        if(!crown){
          const next=crowns[i]=fallingCrown(o.userData.near,stumpHeight(tree),pendingCuts.get(tree));
          scene.add(next.group);
        }
        crowns[i]!.update(tree.fall);
      }else if(crown){
        crown.dispose();crowns[i]=null;
      }
      if(!tree.cut&&s.swing&&s.swingTree===i&&(!s.stroke||s.stroke.landed))o.rotation.z=Math.sin(s.swing*24)*.019;
    });
    previewCut(s);
    chips.update(worldDt);
  }
  return {update,clearChips:()=>chips.update(1)};
}

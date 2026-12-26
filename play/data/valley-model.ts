import type {Object3D} from 'three';

// Older valley exports contain animal meshes and empty discovery markers.
// Keep the four bear anchors. Equipped pets come from their own rigged assets.
export function cleanValleyModel<T extends Object3D>(model:T){
  const retired:Object3D[]=[];
  model.traverse(node=>{
    const oldAnimal=node.name.startsWith('Animal_')&&node.userData.actor!=='bear';
    if(oldAnimal||/^(Encounter_|Hive_|Bees_)/.test(node.name))retired.push(node);
  });
  for(const node of retired)node.removeFromParent();
  return model;
}

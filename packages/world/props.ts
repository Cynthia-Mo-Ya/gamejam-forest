import {Euler, Matrix4, Vector3, MathUtils} from '../../play/vendor/three.module.min.js';
import {sceneInstances,type Terrain} from './layout.ts';

// Bottom centres of the prop groups. The meshes and their physics shapes
// are authored in world space, so both need the same change of pivot.
export const propPivots = {
  hay: [-26.663332, .12653, 27.998783],
  firewood: [-68, -.081821, 40.836873],
  stump: [-49.981489, 2.993065, -21.983731],
};

export function propInstances(layout:Terrain,source:keyof typeof propPivots) {
  const rows = layout.sceneData ? sceneInstances(layout.sceneData, source) : [{id:source,pose:undefined,paint:undefined}];
  const [x,h,z] = propPivots[source];
  return rows.map(({id, pose, paint}) => {
    const matrix = new Matrix4();
    if (pose) {
      matrix.makeRotationFromEuler(new Euler(...pose.r.map(MathUtils.degToRad)));
      matrix.scale(new Vector3(...pose.s)).setPosition(pose.p[0],pose.p[1],pose.p[2]);
      matrix.multiply(new Matrix4().makeTranslation(-x,-h,-z));
    }
    return {id, matrix, paint};
  });
}

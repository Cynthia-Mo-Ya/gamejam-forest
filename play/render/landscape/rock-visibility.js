import * as T from '../../vendor/three.module.min.js';

// Each static cliff batch spans most of the valley. Keep the original instance
// order and colours, but submit only rocks in the camera or sunlight volume.
// The physics scene keeps its own complete, unmodified placement list.
function cliffBatch(mesh){
  const {geometry,instanceMatrix,instanceColor,castShadow}=mesh;
  geometry.computeBoundingBox();
  const matrix=new T.Matrix4(),color=new T.Color();
  const rocks=Array.from({length:mesh.count},(_,i)=>{
    mesh.getMatrixAt(i,matrix);
    mesh.getColorAt(i,color);
    return {box:geometry.boundingBox.clone().applyMatrix4(matrix),
      matrix:matrix.clone(),color:color.clone()};
  });
  const slots=rocks.slice();
  instanceMatrix.setUsage(T.StreamDrawUsage);
  instanceColor.setUsage(T.StreamDrawUsage);
  return (eye,shade,openings)=>{
    let count=0,changed=false,casts=false;
    for(const rock of rocks){
      const shadow=castShadow&&shade?.intersectsBox(rock.box);
      if(!shadow&&(!eye.intersectsBox(rock.box)||openings&&!openings(rock.box)))continue;
      if(shadow)casts=true;
      if(slots[count]!==rock){
        slots[count]=rock;
        mesh.setMatrixAt(count,rock.matrix);
        mesh.setColorAt(count,rock.color);
        changed=true;
      }
      count++;
    }
    mesh.count=count;
    mesh.visible=count>0;
    mesh.castShadow=casts;
    if(changed)instanceMatrix.needsUpdate=instanceColor.needsUpdate=true;
  };
}

export function rockVisibility(cliffs,river){
  const batches=cliffs.map(cliffBatch);
  const eye=new T.Frustum(),view=new T.Matrix4();
  // The cobbles form a long narrow strip. Its default bounding sphere
  // intersects the shadow camera even when the player is up in town.
  const bed=river&&new T.Box3().setFromObject(river);
  return (camera,shade,openings=null)=>{
    eye.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem);
    for(const prepare of batches)prepare(eye,shade,openings);
    if(bed){
      river.castShadow=!!shade?.intersectsBox(bed);
      river.visible=river.castShadow||eye.intersectsBox(bed)&&(!openings||openings(bed));
    }
  };
}

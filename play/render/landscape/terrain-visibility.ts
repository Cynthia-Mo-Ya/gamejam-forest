import * as T from '../../vendor/three.module.min.js';

export type Openings=((bounds:T.Box3)=>boolean)|null;
type Eye=T.PerspectiveCamera|T.OrthographicCamera;
interface Tile {
  box:T.Box3;
  range:Uint16Array|Uint32Array;
  slot:number;
  visible:boolean;
  reflected?:boolean;
}

// Keep a dense list of full tiles. On a camera turn only the tiles entering
// the view and the holes left by departing tiles need fresh GPU indices.
// Short tiles along the two map edges grow backwards into a separate prefix,
// so changing their length never shifts the full tiles.
export function groundVisibility(mesh:T.Mesh,nx:number,ny:number){
  const geo=mesh.geometry;
  if(!geo.index)throw new Error('林场地形缺少三角形索引');
  const index=geo.index,Indices=index.array instanceof Uint32Array?Uint32Array:Uint16Array;
  const tiles:Tile[]=[],edges:Tile[]=[],slots:Tile[]=[];
  const view=new T.Matrix4(),frustum=new T.Frustum(),point=new T.Vector3();
  const stride=24,block=stride*stride*6;
  let prefix=0;
  // The common renderer uploads DynamicDrawUsage on *every* render, even
  // with an unchanged version and no ranges (the full valley index).
  // StreamDrawUsage lets both backends respect needsUpdate and dirty ranges.
  index.setUsage(T.StreamDrawUsage);
  for(let y=0;y<ny-1;y+=stride)for(let x=0;x<nx-1;x+=stride){
    const x1=Math.min(x+stride,nx-1),y1=Math.min(y+stride,ny-1);
    const box=new T.Box3(),range=new Indices((y1-y)*(x1-x)*6);
    let pos=0;
    for(let j=y;j<=y1;j++){
      for(let i=x;i<=x1;i++)box.expandByPoint(point.fromBufferAttribute(geo.attributes.position,i+j*nx));
      if(j<y1){
        const start=6*(j*(nx-1)+x);
        range.set(index.array.subarray(start,start+(x1-x)*6),pos);
        pos+=(x1-x)*6;
      }
    }
    const tile={box:box.expandByScalar(.35),range,slot:-1,visible:false};
    if(range.length===block)tiles.push(tile);
    else {edges.push(tile);prefix+=range.length}
  }

  let start=prefix;
  const added:Tile[]=[],holes:number[]=[];
  function put(tile:Tile,slot:number){
    slots[slot]=tile;
    tile.slot=slot;
    const offset=prefix+slot*block;
    index.array.set(tile.range,offset);
    index.addUpdateRange(offset,block);
  }
  // The cabin mirror looks down +Z through a fixed slab of ground. Give
  // it a separate compact index so it never evicts the main view's tiles.
  // Both meshes share all vertex data, including the generated normals.
  let mirror:T.Mesh|undefined,candidates:Tile[];
  function reflect(camera:Eye,openings:Openings){
    if(!mirror){
      const near=camera.position.z+camera.near,far=camera.position.z+camera.far;
      candidates=tiles.concat(edges).filter(tile=>{
        const box=tile.box.clone().applyMatrix4(mesh.matrixWorld);
        return box.max.z>=near-.01&&box.min.z<=far+.01;
      });
      const capacity=candidates.reduce((n,tile)=>n+tile.range.length,0);
      const g=new T.BufferGeometry();
      for(const [key,value] of Object.entries(geo.attributes))g.setAttribute(key,value);
      g.setIndex(new T.BufferAttribute(new Indices(capacity),1).setUsage(T.StreamDrawUsage));
      g.setDrawRange(0,0);
      mirror=mesh.clone(false);
      mirror.name+='_mirror';
      mirror.frustumCulled=false;
      mirror.geometry=g;
      if(!mesh.parent)throw new Error('镜面地形需要场景父节点');
      mesh.parent.add(mirror);
      mirror.updateWorldMatrix(true,false);
    }
    let changed=false;
    for(const tile of candidates){
      const visible=frustum.intersectsBox(tile.box)&&(!openings||openings(tile.box));
      if(tile.reflected!==visible){tile.reflected=visible;changed=true}
    }
    const g=mirror.geometry,reflected=g.index!;
    if(changed){
      let length=0;
      for(const tile of candidates)if(tile.reflected){
        reflected.array.set(tile.range,length);length+=tile.range.length;
      }
      g.setDrawRange(0,length);
      if(length){
        reflected.clearUpdateRanges();
        reflected.addUpdateRange(0,length);
        reflected.needsUpdate=true;
      }
    }
    mirror.visible=g.drawRange.count>0;
  }
  return (camera:Eye,reflection=false,openings:Openings=null)=>{
    camera.updateMatrixWorld();
    mesh.updateWorldMatrix(true,false);
    view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    frustum.setFromProjectionMatrix(view,camera.coordinateSystem);
    mesh.visible=!reflection;
    if(reflection)return reflect(camera,openings);
    if(mirror)mirror.visible=false;
    // Ranges can survive until the first actual GPU upload. Keep them for
    // a pending draw, but only bump the version if this call added writes.
    const pending=index.updateRanges.length;
    added.length=holes.length=0;
    for(const tile of tiles){
      if(frustum.intersectsBox(tile.box)&&(!openings||openings(tile.box))){
        if(tile.slot<0)added.push(tile);
      }else if(tile.slot>=0){
        holes.push(tile.slot);
        tile.slot=-1;
      }
    }
    // Shrink from the end first. Only live tail tiles need relocating.
    const count=slots.length+added.length-holes.length;
    for(let i=count;i<slots.length;i++)if(slots[i].slot>=0)added.push(slots[i]);
    for(const slot of holes)if(slot<count)put(added.pop()!,slot);
    while(added.length)put(added.pop()!,slots.length);
    slots.length=count;

    let changed=false;
    for(const tile of edges){
      const visible=frustum.intersectsBox(tile.box)&&(!openings||openings(tile.box));
      if(visible!==tile.visible){tile.visible=visible;changed=true}
    }
    if(changed){
      start=prefix;
      for(const tile of edges)if(tile.visible){
        start-=tile.range.length;
        index.array.set(tile.range,start);
      }
      if(start<prefix)index.addUpdateRange(start,prefix-start);
    }
    if(index.updateRanges.length>pending)index.needsUpdate=true;
    geo.setDrawRange(start,prefix-start+count*block);
  };
}

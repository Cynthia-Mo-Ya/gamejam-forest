import * as T from '../../vendor/three.module.min.js';

// The eight buildings are built sequentially. Reuse one staging buffer and
// give each mesh an exact-sized copy of its finished data. No shared state
// between game sessions or two scenes being loaded at the same time.
export class BuildingGeometry {
  private position=new Float32Array(3*4096);
  private color=new Float32Array(3*4096);
  private uv=new Float32Array(2*4096);
  private indices=new Uint32Array(6*1024);
  vertices=0;
  count=0;

  vertex(x:number,y:number,z:number,tint:T.Color,u:number,v:number){
    const i=this.vertices++;
    if(i*3===this.position.length){
      const p=new Float32Array(6*i),c=new Float32Array(6*i),t=new Float32Array(4*i);
      p.set(this.position);c.set(this.color);t.set(this.uv);
      this.position=p;this.color=c;this.uv=t;
    }
    this.position[3*i]=x;this.position[3*i+1]=y;this.position[3*i+2]=z;
    this.color[3*i]=tint.r;this.color[3*i+1]=tint.g;this.color[3*i+2]=tint.b;
    this.uv[2*i]=u;this.uv[2*i+1]=v;
  }
  triangle(a:number,b:number,c:number){
    const i=this.count;
    if(i===this.indices.length){
      const expanded=new Uint32Array(2*i);
      expanded.set(this.indices);
      this.indices=expanded;
    }
    this.indices[i]=a;this.indices[i+1]=b;this.indices[i+2]=c;
    this.count+=3;
  }
  finish(){
    const g=new T.BufferGeometry(),n=this.vertices;
    g.setAttribute('position',new T.BufferAttribute(this.position.slice(0,3*n),3));
    g.setAttribute('color',new T.BufferAttribute(this.color.slice(0,3*n),3));
    g.setAttribute('uv',new T.BufferAttribute(this.uv.slice(0,2*n),2));
    const indices=this.indices.subarray(0,this.count);
    g.setIndex(new T.BufferAttribute(n>65535?indices.slice():new Uint16Array(indices),1));
    this.vertices=this.count=0;
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

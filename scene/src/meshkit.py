"""Map coordinates are metres east, south and up. Reverse winding on conversion."""
from math import sin, cos, pi, radians
from functools import lru_cache
import bpy
from mathutils import Vector

def world(p):
    x,y,z=p
    return Vector((x-96,64-y,z))

@lru_cache(maxsize=None)
def rgba(col):
    h = col.lstrip('#')
    return tuple(int(h[i:i+2],16)/255 for i in (0,2,4))+(1.,)

def palette():
    mat=bpy.data.materials.new('Valley_Painted')
    mat.use_nodes=True
    nt=mat.node_tree
    node=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    node.inputs['Roughness'].default_value=.87
    v=nt.nodes.new('ShaderNodeVertexColor')
    v.layer_name='Paint'
    v.location=(-540,240)
    nt.links.new(v.outputs[0],node.inputs['Base Color'])
    return mat

class Model:
    def __init__(self,ground):
        self.ground=ground
        self.mat=palette()
        self.name=''
        self.faces=[]
        self.groups={}
        self.meta={}
        self.collections={}
        self.category='Set'
        self.tri=0

    def group(self,name,anchor=None,**props):
        self.flush()
        self.name=name
        self.meta=props
        self.anchor=anchor

    def section(self,category):
        self.flush()
        self.category=category

    def flush(self):
        if not self.faces:return
        name=self.name
        if name in self.groups:raise ValueError('Duplicate '+name)
        mesh=bpy.data.meshes.new(name)
        verts={}
        polys=[]
        rgba_stream=[]
        seen=set()
        for ps,c in self.faces:
            fi=list(dict.fromkeys(verts.setdefault(tuple(round(v,5) for v in p),len(verts)) for p in ps))
            ids=tuple(sorted(fi))
            if len(fi)<3 or ids in seen:continue
            seen.add(ids)
            polys.append(tuple(reversed(fi)))
            rgba_stream.extend(rgba(c)*len(fi))
            self.tri+=len(fi)-2
        xyz=[world(pt) for pt in verts]
        if self.anchor is None:
            x,y,z=zip(*xyz)
            center=Vector(((min(x)+max(x))/2,(min(y)+max(y))/2,min(z)))
        else:center=world(self.anchor)
        mesh.from_pydata([p-center for p in xyz],[],polys)
        mesh.update()
        attr=mesh.color_attributes.new(name='Paint',type='BYTE_COLOR',domain='CORNER')
        attr.data.foreach_set('color_srgb',rgba_stream)
        mesh.color_attributes.active_color=attr
        mesh.validate()
        if name=='Terrain_Valley':
            values={}
            for lp in mesh.loops:
                v=lp.vertex_index
                rgb=attr.data[lp.index].color_srgb
                accum=values.setdefault(v,[0.,0.,0.,0])
                for j in range(3):accum[j]+=rgb[j]
                accum[3]+=1
            for lp in mesh.loops:
                r,g,b,n=values[lp.vertex_index]
                attr.data[lp.index].color_srgb=(r/n,g/n,b/n,1)
        mesh.materials.append(self.mat)
        ob=bpy.data.objects.new(name,mesh)
        ob.location=center
        if self.category not in self.collections:
            co=bpy.data.collections.new(self.category)
            bpy.context.scene.collection.children.link(co)
            self.collections[self.category]=co
        self.collections[self.category].objects.link(ob)
        for key,value in self.meta.items():ob[key]=value
        self.groups[name]=ob
        self.faces=[]

    def face(self,ps,color):
        self.faces.append((list(ps),color))

    def pair(self,lo,hi,color,caps=True):
        if caps:
            self.face(lo[::-1],color)
            self.face(hi,color)
        for i in range(len(lo)):
            self.face([lo[i-1],lo[i],hi[i],hi[i-1]],color)

    def box(self,p,size,color,rot=0):
        a=radians(rot)
        dx=Vector((cos(a),sin(a),0))*size[0]/2
        dy=Vector((-sin(a),cos(a),0))*size[1]/2
        dz=Vector((0,0,size[2]/2))
        ring=[Vector(p)+i*dx+j*dy for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
        self.pair([v-dz for v in ring],[v+dz for v in ring],color)

    def beam(self,p1,p2,width,color,depth=None):
        a,b=Vector(p1),Vector(p2)
        d=(b-a).normalized()
        u=Vector((0,0,1)).cross(d).normalized() if abs(d.z)<.999 else Vector((1,0,0))
        v=d.cross(u).normalized()
        ring=[i*u*width/2+j*v*(depth if depth is not None else width)/2 for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
        self.pair([a+w for w in ring],[b+w for w in ring],color)

    def cyl(self,p,r,h,color,n=10,top=None):
        x,y,z=p
        d=top if top is not None else r
        ring=[(cos(2*pi*i/n),sin(2*pi*i/n)) for i in range(n)]
        self.pair([(x+r*i,y+r*j,z-h/2) for i,j in ring],
                  [(x+d*i,y+d*j,z+h/2) for i,j in ring],color)

    def rod(self,p1,p2,r,color,n=8):
        a,b=Vector(p1),Vector(p2)
        d=(b-a).normalized()
        u=Vector((0,0,1)).cross(d).normalized() if abs(d.z)<.999 else Vector((1,0,0))
        v=d.cross(u).normalized()
        ring=[(cos(2*pi*i/n)*u+sin(2*pi*i/n)*v)*r for i in range(n)]
        self.pair([a+w for w in ring],[b+w for w in ring],color)

    def ball(self,p,rad,color,n=8,rings=5):
        x,y,z=p
        rx,ry,rz=rad
        last=None
        for j in range(rings+1):
            f=pi*(j/rings-.5)
            pts=[(x+rx*cos(f)*cos(2*pi*i/n),y+ry*cos(f)*sin(2*pi*i/n),z+rz*sin(f)) for i in range(n)]
            if last is not None:self.pair(last,pts,color,False)
            last=pts

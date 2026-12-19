"""Shared editable geometry. Coordinates are in metres in Blender's Z-up frame."""
import math
from math import sin, cos, pi, radians, tau, sqrt
import bpy
import bmesh
from mathutils import Vector, Quaternion, Matrix

ROOT = None
def linear(v):
    return v/12.92 if v<.04045 else ((v+.055)/1.055)**2.4

def mat(color):
    if isinstance(color,bpy.types.Material):return color
    h=(('%06x'%color) if isinstance(color,int) else color.strip('#')).upper()
    key='Paint '+h
    old=bpy.data.materials.get(key)
    if old:return old
    m=bpy.data.materials.new(key)
    rgb=tuple(linear(v/255) for v in bytes.fromhex(h)[:3])+(1.,)
    m.diffuse_color=rgb
    m.roughness=.6
    m.use_nodes=True
    bs=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value=rgb
    bs.inputs['Roughness'].default_value=.57
    bs.inputs['Specular IOR Level'].default_value=.25
    return m

def link(o,pos,parent):
    bpy.context.collection.objects.link(o)
    if parent is None:parent=ROOT
    o.parent=parent
    offset=Vector(pos)
    while parent is not None:
        offset-=parent.location
        parent=parent.parent
    o.location=offset
    return o

def group(name,pos=(0,0,0),parent=None):
    o=link(bpy.data.objects.new(name,None),pos,parent)
    o.empty_display_size=.05
    return o

def anchor(name,pos,parent=None):
    o=group(name,pos,parent)
    o.empty_display_type='ARROWS'
    o.empty_display_size=.12
    o['anchor']=True
    return o

def mesh(name,verts,faces,color,r=0,seg=1,parent=None,_pos=None):
    # Center each part's origin so that each mesh remains editable independently.
    p=Vector(_pos) if _pos is not None else sum((Vector(v) for v in verts),Vector())/len(verts)
    me=bpy.data.meshes.new(name)
    me.from_pydata([Vector(v)-p for v in verts],[],faces)
    bm=bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(me)
    bm.free()
    me.update()
    me.materials.append(mat(color))
    o=link(bpy.data.objects.new(name,me),p,parent)
    if r:
        b=o.modifiers.new('Edge breaks','BEVEL')
        b.width=r
        b.segments=seg
        b.limit_method='ANGLE'
        b.angle_limit=radians(26)
        b.harden_normals=True
        b.use_clamp_overlap=True
        b.affect='EDGES'
        w=o.modifiers.new('Panel normals','WEIGHTED_NORMAL')
        w.keep_sharp=True
        w.weight=60
    return o

def profile(name,points,lo,hi,color,axis='Y',r=0,seg=1,parent=None):
    i='XYZ'.index(axis.upper())
    v=[]
    for h in [lo,hi]:
        for p in points:
            q=list(p);q.insert(i,h);v.append(q)
    n=len(points)
    faces=[tuple(range(n)),tuple(range(n,n*2))]
    for k in range(n):
        j=(k+1)%n
        faces.append((k,j,j+n,k+n))
    return mesh(name,v,faces,color,r,seg,parent)

def box(name,pos,size,color,r=0,seg=1,rot=(0,0,0),parent=None):
    x,y,z=pos
    a,b,c=[u*.5 for u in size]
    o=profile(name,[(x-a,y-b),(x+a,y-b),(x+a,y+b),(x-a,y+b)],z-c,z+c,color,'Z',r,seg,parent)
    o.rotation_euler=rot
    return o

def cyl(name,pos,radius,depth,color,axis='Y',n=20,r=0,seg=1,parent=None):
    coords=list(pos)
    h=coords.pop('XYZ'.index(axis.upper()))
    pts=[(coords[0]+radius*cos(tau*j/n),coords[1]+radius*sin(tau*j/n)) for j in range(n)]
    return profile(name,pts,h-depth/2,h+depth/2,color,axis,r,seg,parent)

def ring(name,pos,outer,inner,depth,color,axis='Y',n=20,r=0,seg=1,parent=None):
    i='XYZ'.index(axis.upper())
    coords=list(pos);h=coords.pop(i)
    vs=[];fs=[]
    for rad,k in [(outer,-1),(outer,1),(inner,1),(inner,-1)]:
        for j in range(n):
            p=[coords[0]+rad*cos(tau*j/n),coords[1]+rad*sin(tau*j/n)]
            p.insert(i,h+k*depth/2)
            vs.append(p)
    for u in range(4):
        a=u*n;b=(u+1)%4*n
        for j in range(n):
            k=(j+1)%n;fs.append((a+j,a+k,b+k,b+j))
    return mesh(name,vs,fs,color,r,seg,parent,pos)

def between(obj,delta):
    obj.rotation_mode='QUATERNION'
    obj.rotation_quaternion=Vector((0,0,1)).rotation_difference(delta.normalized())
    return obj

def bar(name,a,b,radius,color,n=8,parent=None):
    a,b=Vector(a),Vector(b)
    return between(cyl(name,(b+a)/2,radius,(b-a).length,color,'Z',n,parent=parent),b-a)

def beam(name,a,b,width,color,r=0,parent=None):
    a,b=Vector(a),Vector(b)
    return between(box(name,(a+b)/2,(width,width,(b-a).length),color,r,parent=parent),b-a)

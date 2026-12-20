"""Bake Blender's evaluated detail into one vertex-colored mesh per pivot.
The GLBs use core glTF 2.0 only, with no texture lookups or decoder dependency.
"""
import json, struct
from array import array
import bpy
from mathutils import Vector

def xyz(v):
    return (v.x,v.z,-v.y)

def export(root,path):
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    payload=bytearray()
    doc=dict(asset={'version':'2.0','generator':'Timber Valley / Blender rigid parts'},
             scene=0,scenes=[{'nodes':[0]}],nodes=[],meshes=[],bufferViews=[],accessors=[],
             materials=[dict(name='Fleet enamel',pbrMetallicRoughness={'metallicFactor':0,'roughnessFactor':.64})])
    def push(table,item):
        doc[table].append(item)
        return len(doc[table])-1
    def attr(values,kind,dim,**kw):
        buf=array(kind,values)
        idx=push('bufferViews',dict(buffer=0,byteOffset=len(payload),byteLength=len(buf)*buf.itemsize,
                                     target=34963 if dim==1 else 34962))
        payload.extend(buf.tobytes())
        payload.extend(bytes(-len(payload)%4))
        return push('accessors',dict(bufferView=idx,count=len(buf)//dim,
                    type='SCALAR' if dim==1 else 'VEC%d'%dim,componentType={'H':5123,'f':5126,'I':5125}[kind],**kw))
    wheel_meshes={}
    def finish(colors):
        if min(colors[3::4])==65535:return 0
        if len(doc['materials'])==1:
            push('materials',dict(name='Cab glass',alphaMode='BLEND',doubleSided=True,
                pbrMetallicRoughness={'metallicFactor':0,'roughnessFactor':.21}))
        return 1
    def geometry(parts,origin,name):
        ix=[];vs=[];ns=[];cs=[];lookup={}
        for part in parts:
            obj=part.evaluated_get(graph)
            me=obj.data
            me.calc_loop_triangles()
            mat=obj.matrix_world
            normal=mat.to_3x3().inverted_safe().transposed()
            pts=[xyz(mat@p.co-origin) for p in me.vertices]
            norms=me.corner_normals
            colors=[tuple(int(round(q*65535)) for q in m.diffuse_color) for m in me.materials]
            for tri in me.loop_triangles:
                if tri.area<1e-13:continue
                rgba=colors[tri.material_index]
                if len({pts[v] for v in tri.vertices})<3:continue
                face=[]
                for vert,k in zip(tri.vertices,tri.loops):
                    n=normal@norms[k].vector
                    if n.length<.01:n=normal@tri.normal
                    if n.length<.01:raise ValueError(part.name+' invalid normal')
                    n=xyz(n.normalized())
                    point=pts[vert]
                    key=point+tuple(round(c,5) for c in n)+rgba
                    if key not in lookup:
                        lookup[key]=len(vs)//3
                        vs.extend(point);ns.extend(n);cs.extend(rgba)
                    face.append(lookup[key])
                if len(set(face))==3:
                    ix.extend(face)
        lo=[min(vs[i::3]) for i in range(3)]
        hi=[max(vs[i::3]) for i in range(3)]
        # Each wheel still has its own pivot. Reuse matching rims and tyres on
        # different axles without reflecting the normals of the opposite side.
        if name.startswith("Wheel_"):
            key=(len(ix),len(vs),tuple(round(c,4) for c in lo+hi),tuple(sorted(set(cs))))
            # Translation to the wheel centre can leave tiny sub-micron differences.
            positions=sorted(vs)
            if key in wheel_meshes:
                idx,src=wheel_meshes[key]
                if all(abs(x-y)<.00001 for x,y in zip(src,positions)):return idx
            wheel_meshes[key]=(len(doc['meshes']),positions)
        attributes={'POSITION' :attr(vs,'f',3,min=lo,max=hi),
                    'NORMAL':attr(ns,'f',3),
                    'COLOR_0':attr(cs,'H',4,normalized=True)}
        prim={'attributes':attributes,'indices':attr(ix,'H' if max(ix)<65535 else 'I',1),'material':finish(cs)}
        return push('meshes',dict(name=name+'_Geometry',primitives=[prim]))
    def visit(o,origin):
        here=o.matrix_world.translation.copy()
        node={'name':o.name,'translation':list(xyz(here-origin))}
        nodeid=push('nodes',node)
        children=sorted(o.children,key=lambda x:x.name)
        meshes=[m for m in children if m.type=='MESH']
        if meshes:node['mesh']=geometry(meshes,here,o.name)
        if o.get('anchor'):node['extras']={'anchor':True}
        kids=[visit(c,here) for c in children if c.type=='EMPTY']
        if kids:node['children']=kids
        return nodeid
    visit(root,Vector((0,0,0)))
    doc['buffers']=[{'byteLength':len(payload)}]
    meta=json.dumps(doc,separators=(',',':'),allow_nan=False).encode()
    meta+=b' '*(-len(meta)%4)
    path.write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(meta)+len(payload),len(meta),0x4e4f534a)
                    +meta+struct.pack('<II',len(payload),0x004e4942)+payload)
    print(path.name,len(doc['meshes']),'rigid meshes',path.stat().st_size,'bytes')

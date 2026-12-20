"""Blender 4.5, run from repo root:
blender -b --factory-startup AutumnHouse-Integrated.blend -P tools/export-cottage.py
Bake the connected house into a small number of static glTF batches. Positive
X is the exit, Z increases south; the origin is the cabin centre in layout.json.
"""
import bpy
from collections import defaultdict
from pathlib import Path
import math
import json
import struct
import zlib

import numpy as np

root = Path(__file__).resolve().parents[1]
out = root / 'assets/home/cottage.glb'
out.parent.mkdir(parents=True, exist_ok=True)
s = next(sc for sc in bpy.data.scenes if sc.name.startswith('01'))
bpy.context.window.scene = s
bpy.context.view_layer.update()

# Keep the four authored textile patterns, discard subpixel loom grain.
def pattern(image):
    w, h = image.size
    pixels = np.empty(w*h*4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    a = pixels.reshape(h, w, 4)[::-1,:,:3]
    a = a.reshape(h//2, 2, w//2, 2, 3).mean(axis=(1,3))
    a = np.clip(a*15,0,15).round().astype(np.uint8)*17
    def chunk(k, body):
        return struct.pack('>I',len(body))+k+body+struct.pack('>I',zlib.crc32(k+body))
    header = struct.pack('>2I5B',w//2,h//2,8,2,0,0,0)
    rows = b''.join(b'\0'+row.tobytes() for row in a)
    return (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',header)
            +chunk(b'IDAT',zlib.compress(rows,9))+chunk(b'IEND',b''))

textures = {}
for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    for node in m.node_tree.nodes:
        if node.type == 'TEX_IMAGE' and node.image:
            textures[m.name] = pattern(node.image)
assert len(textures)==4

# One data stream per material/distance class. No individual runtime book meshes.
batches = defaultdict(list)
flat = {'Cedar tile','Roof plane','Chair back','Raised panel','Hand cut print'}
grids = {'Floral quilt':(97,113,2), 'Folded over':(97,113,3),
         'Wool throw':(97,113,2),'Pillow':(37,31,2),'Open book':(53,17,2)}
def grid_faces(w,h,k):
    ids = np.arange(w*h).reshape(h,w)
    ids = ids[np.ix_(np.r_[0:h-1:k, h-1],np.r_[0:w-1:k, w-1])]
    return np.stack([ids[:-1,:-1],ids[:-1,1:],ids[1:,1:],ids[1:,:-1]],-1).reshape(-1,4)[:,[0,1,2,0,2,3]].reshape(-1,3)

# Compress the front stoop onto the existing 1.1 m walkable threshold.
def transform(p,part,door,tree):
    x,y,z=p.T
    if tree:
        bx,by,mx,my=tree
        return np.column_stack((mx-20-(y-by)*1.25,z*1.28,my-95-(x-bx)*1.25))
    east=7-1.94*y-1.888*np.maximum(0,y-4.75)
    east=np.where(y<0,7-1.32*y,east)
    up=.244+1.36*(z-1.068)
    south=-(x+1.81)*10/7
    if door:
        return np.column_stack((6.68+(x+2.392)*1.779,up,1.15+(y-.165)*1.47))
    if part in ('Stone plinth','Painted pine','Frieze','Door frame','Inner facade'):
        up=np.maximum(-.24,up)
    return np.column_stack((east,up,south))

def world(o):
    # The saved active scene is the plan view without roof or trees.
    # Resolve local transforms even for objects outside its depsgraph.
    if o.parent:
        return world(o.parent) @ o.matrix_parent_inverse @ o.matrix_basis
    return o.matrix_basis

def add(o,layer):
    name=o.name.split('.')[0]
    if o.type not in ('CURVE','MESH'):
        return
    if layer in (14,16,18,25):
        return
    if layer==17 and name not in ('Rainwater pipe','Collar','Window box','Box trim','Marigold'):
        return
    if layer==13 and name not in ('Entry door','Raised panel','Glazed pane','Lockplate','Handle',
                                   'Lantern back','Porch light','Lantern cap','Lintel','Pediment'):
        return
    if name in ('Knot','Ink','Handwriting','Tick','Fringe','Bell'):
        return
    tree=None
    if layer==15:
        x,y,z=world(o) @ o.data.vertices[0].co
        if name=='Leaf spray' and z<2.2:
            # Flower boxes only; reserve road space for the board and cable terminal.
            if len(o.data.polygons)!=352 or abs(y+.32)>.36 or abs(z-1.58)>.59:
                return
        else:
            tree=min([(-3.458,-3.713,30.8,101.8),(6.68,-2.484,27.8,86.3)],
                     key=lambda t:(x-t[0])**2+(y-t[1])**2)
            if (x-tree[0])**2+(y-tree[1])**2>3.57**2 or y>.35:
                return
    isdoor=bool(o.parent and o.parent.name.startswith('前门合页'))
    bucket=('Orchard' if tree else 'Roof' if layer==12 else 'Facade' if layer in (11,13,15,17)
            else 'Shell' if layer in (1,21,22) else 'Interior')
    if layer==22 and name in ('Window jamb','Drip cap','Window apron','Transom','Mullion','Door frame','Door lintel','Door saddle','Inner facade'):
        bucket='Facade'
    if o.type=='CURVE':
        o.data.bevel_resolution=0
        me=o.to_mesh()
    else:
        me=o.data
    if not len(me.polygons) or not len(me.materials):
        return
    material=me.materials[0]
    if not material:
        return
    tex=material.name if material.name in textures else None
    if material.name in ('Light through milk glass','Lamplight','Warm glass'):
        bucket='Glow'
    if tex:
        bucket='Textile'+str(list(textures).index(tex))
    vs=np.empty((len(me.vertices),3),np.float32)
    me.vertices.foreach_get('co',vs.ravel())
    mat=np.array(world(o))
    p=transform(vs @ mat[:3,:3].T+mat[:3,3],name,isdoor,tree)
    p=p.round(4)
    if name in grids and len(vs)==grids[name][0]*grids[name][1]:
        tri=grid_faces(*grids[name])
    elif name=='Leaf spray':
        # Each leaf was a four-triangle fan.
        step=4 if tree else 3
        tri=(np.arange(0,len(p),step*5)[:,None]+np.array([0,1,2,0,2,3])).reshape(-1,3)
    elif len(vs)==408 and len(me.polygons)==384:
        # Lathed balls: 8 longitudes, 6 latitude rings.
        strip=grid_faces(9,7,1)
        tri=np.array([0,2,5,8,11,14,16])[strip//9]*24+strip%9%8*3
    else:
        tri=np.empty((len(me.loop_triangles),3),np.int32)
        me.loop_triangles.foreach_get('vertices',tri.ravel())
    points=p[tri]
    normals=np.cross(points[:,1]-points[:,0],points[:,2]-points[:,0])
    valid=np.linalg.norm(normals,axis=1)>1e-9
    if not valid.any():
        return
    points=points[valid]
    rgb=np.array(material.diffuse_color[:3])
    if name=='Leaf spray':
        ids=np.empty(len(me.polygons),np.int32)
        me.polygons.foreach_get('material_index',ids)
        rgb=np.array([m.diffuse_color[:3] for m in me.materials])[ids[::step*4]].repeat(2,axis=0)[valid]
        rgb=rgb[:,None,:]
    if me.polygons[0].use_smooth and name not in flat:
        n=np.zeros_like(p)
        for k in range(3):
            np.add.at(n,tri[:,k],normals)
        n=n[tri[valid]]
    else:
        n=np.broadcast_to(normals[valid,None,:],points.shape)
    n=n/np.maximum(1e-12,np.linalg.norm(n,axis=2)[:,:,None])
    n=np.round(n*63)/63
    col=np.ones_like(points)
    uv=None
    if tex:
        loop=np.empty(len(me.loops),np.int32)
        data=np.empty((len(me.loops),2),np.float32)
        me.loops.foreach_get('vertex_index',loop)
        me.uv_layers.active.data.foreach_get('uv',data.ravel())
        a=np.zeros((len(vs),2))
        a[loop]=data
        a[:,1]=1-a[:,1]
        uv=a[tri[valid]]
    else:
        col*=rgb
    if bucket in ('Interior','Shell'):
        # Soft contact tint where the furniture meets the floor.
        col*=(.71+.29*np.minimum(1,np.maximum(0,points[:,:,1:2]-.24)*2.1))
    attr=[points,n,np.clip(np.round(col*255),0,255)]
    if uv is not None:
        attr.append(np.round(np.clip(uv,0,1)*65535))
    batches[bucket].append(np.concatenate(attr,axis=-1).reshape(-1,len(attr)*3-(1 if tex else 0)).astype(np.float32))
    if o.type=='CURVE':
        o.to_mesh_clear()

for c in s.collection.children:
    layer=int(c.name[:2])
    for ob in c.objects:
        add(ob,layer)

doc={'asset':{'version':'2.0','generator':'Timber Valley | Cottage'},
     'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'materials':[],
     'bufferViews':[],'accessors':[],'textures':[],'images':[]}
data=bytearray()
def block(blob):
    i=len(doc['bufferViews'])
    doc['bufferViews'].append({'buffer':0,'byteOffset':len(data),'byteLength':len(blob)})
    data.extend(blob)
    data.extend(bytes(-len(data)%4))
    return i
def acc(values,kind,normalized=False,bounds=False):
    i=len(doc['accessors'])
    a={'bufferView':block(values.tobytes()),'componentType':{'f':5126,'H':5123,'B':5121, 'I':5125,'L':5125}[values.dtype.char],
       'count':len(values),'type':kind}
    if bounds:
        a.update(min=values.min(0).tolist(),max=values.max(0).tolist())
    if normalized:
        a['normalized']=True
    doc['accessors'].append(a)
    return i
for i,png in enumerate(textures.values()):
    doc['images'].append({'bufferView':block(png),'mimeType':'image/png'})
    doc['textures'].append({'source':i})
for name,arrays in batches.items():
    a=np.concatenate(arrays)
    rows,indices=np.unique(a,axis=0,return_inverse=True)
    attrs={'POSITION':acc(rows[:,:3],'VEC3',bounds=True),'NORMAL':acc(rows[:,3:6],'VEC3')}
    rgba=np.column_stack([rows[:,6:9],np.full(len(rows),255)]).astype('u1')
    attrs['COLOR_0']=acc(rgba,'VEC4',True)
    pbr={'metallicFactor':0,'roughnessFactor':.85}
    if name.startswith('Textile'):
        attrs['TEXCOORD_0']=acc(rows[:,9:11].astype('<u2'),'VEC2',True)
        pbr['baseColorTexture']={'index':int(name[-1])}
    idx=acc(indices.ravel().astype('<u2' if len(rows)<65535 else '<u4'),'SCALAR')
    i=len(doc['meshes'])
    doc['materials'].append({'name':name,'pbrMetallicRoughness':pbr,'doubleSided':True})
    doc['meshes'].append({'primitives':[{'attributes':attrs,'indices':idx,'material':i}]})
    doc['nodes'].append({'mesh':i,'name':'Cottage_'+name})
    doc['scenes'][0]['nodes'].append(i)
    print(name,len(rows),'verts',len(a)//3,'triangles','bounds',a[:,:3].min(0),a[:,:3].max(0))
doc['buffers']=[{'byteLength':len(data)}]
header=json.dumps(doc,separators=(',',':')).encode()
header+=b' '*(-len(header)%4)
out.write_bytes(struct.pack('<4s4I',b'glTF',2,28+len(header)+len(data),len(header),0x4e4f534a)+header+
                struct.pack('<I4s',len(data),b'BIN\0')+data)
print('GLB',out.stat().st_size,'gzip estimate',len(zlib.compress(data)))

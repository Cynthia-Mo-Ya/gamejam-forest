"""Bind the Timber Valley orange tabby; run in Blender 5.2 from the repository root.

blender -b --factory-startup -t 2 --python-exit-code 1 -P tools/pets/maodie.py
The imported T is the rest pose. Front = -Y in Blender and +Z in the GLB.
Animation planning uses millimetres, seconds and degrees, with independent paw
targets baked down to rotations. No constraint or driver is needed in a player.
"""
import bpy
import numpy as np
from pathlib import Path
import math
from math import radians as rad, sin, pi, sqrt
from mathutils import Vector as V, Matrix as M

ROOT=Path(__file__).resolve().parents[2]
BLEND=ROOT/'scene/pets/rigged/Maodie.blend'
GLB=ROOT/'assets/pets/Maodie.glb'
for folder in [BLEND.parent,GLB.parent]:
    folder.mkdir(exist_ok=True,parents=True)
FPS=60
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(str(ROOT/'scene/pets/TimberPets.blend')) as (source,load):
    load.objects=[n for n in source.objects if n.startswith('Maodie')]
body,=load.objects
scene=bpy.context.scene
scene.name='Maodie'
scene.collection.objects.link(body)
scene.render.fps=FPS
body.name='Maodie'
body.location=(0,0,0)
body.data.transform(M.Translation((0,.173669,0)))
body.data.update()
mat=body.active_material
bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
bs.inputs['Roughness'].default_value=.88
bs.inputs['Metallic'].default_value=0
mat.use_backface_culling=False
image=next(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE')
assert image.packed_file and image.size[:]==(2048,2048)
image.filepath_raw='//../Tripo/Maodie_Timber.fbm/Maodie_Timber_basecolor.png'
for packed in image.packed_files: packed.filepath=image.filepath_raw

def positions(me):
    verts=np.empty(len(me.vertices)*3,dtype=np.float32)
    me.vertices.foreach_get('co',verts)
    return verts.reshape(-1,3)*1000

p=positions(body.data)
x,y,z=p.T
a=np.abs(x)
arm=bpy.data.objects.new('MaodieRig',bpy.data.armatures.new('MaodieRig'))
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
ed=arm.data.edit_bones
sides=[(1,'.L'),(-1,'.R')]
tail=[(0,168,285),(0,211,279),(0,256,266),(0,300,257),(0,341,257),
      (0,380,264),(0,410,283),(0,430,310),(0,443,354)]

def add(name,head,end,parent=None):
    b=ed.new(name)
    b.head,b.tail=V(head)*.001,V(end)*.001
    if parent:
        b.parent=ed[parent]
        b.use_connect=(b.head-b.parent.tail).length<1e-6
    b.align_roll(V((0,1,0)) if 'Tail' not in name else V((1,0,0)))
    return end

add('Root',(0,0,0),(0,0,104))
ed['Root'].use_deform=False
joint=add('Pelvis',(0,60,275),(0,60,375),'Root')
joint=add('Spine',joint,(0,60,460),'Pelvis')
joint=add('Chest',joint,(0,60,570),'Spine')
joint=add('Neck',joint,(0,60,655),'Chest')
add('Head',joint,(0,60,812),'Neck')
for s,side in sides:
    e=add('UpperArm'+side,(126*s,60,570),(265*s,60,570),'Chest')
    w=add('Forearm'+side,e,(385*s,60,570),'UpperArm'+side)
    add('FrontPaw'+side,w,(488*s,60,570),'Forearm'+side)
    k=add('Thigh'+side,(98*s,60,275),(98*s,60,153),'Pelvis')
    f=add('Shin'+side,k,(98*s,60,45),'Thigh'+side)
    add('HindPaw'+side,f,(98*s,-35,34),'Shin'+side)
for i,(start,end) in enumerate(zip(tail,tail[1:])):
    add(f'Tail{i}',start,end,f'Tail{i-1}' if i else 'Pelvis')
bpy.ops.object.mode_set(mode='OBJECT')
bones=arm.pose.bones
names=list(bones.keys())
def sm(lo,hi,x):
    u=np.clip((x-lo)/(hi-lo),0,1)
    return u*u*(3-2*u)
# Keep the head's separate whiskers, eyes and nose attached to the skull.
W=np.zeros((len(p),len(names)))
def put(name,weight):
    W[:,names.index(name)]+=weight
tailWeight=sm(177,279,y-.6*np.maximum(0,z-292))
tailWeight=np.clip(tailWeight,0,1)
# The centreline of the rising tip would be ambiguous by depth alone.
tailPath=y+.35*sm(331,415,y)*(z-256)
knots=[ty+.35*float(sm(331,415,ty))*(tz-256) for _,ty,tz in tail]
prev=tailWeight
for i in range(len(tail)-1):
    nxt=tailWeight*sm(knots[i+1]-29,knots[i+1]+29,tailPath) if i!=len(tail)-2 else 0
    put(f'Tail{i}',prev-nxt)
    prev=nxt
front=sm(112,222,a)*sm(466,526,z)*sm(650,597,z)*sm(105,45,np.abs(y-60))
front=np.maximum(front,sm(155,223,a)*sm(451,500,z)*sm(666,625,z))
hind=sm(325,172,z)*np.maximum(sm(0,72,a),sm(183,118,z))*(1-tailWeight)
for s,side in sides:
    f=(s*x>0)*front
    h=(s*x>0)*hind
    armLower=sm(212,312,a)
    wrist=sm(355,409,a)
    put('UpperArm'+side, f*(1-armLower))
    put('Forearm'+side, f*(armLower-wrist))
    put('FrontPaw'+side, f*wrist)
    legLower=sm(215,107,z)
    ankle=sm(93,42,z)
    put('Thigh'+side, h*(1-legLower))
    put('Shin'+side, h*(legLower-ankle))
    put('HindPaw'+side, h*ankle)
# Shoulder transition: start from the chest and blend into articulated spine.
trunk=np.maximum(0,1-front-hind-tailWeight)
lumbar=sm(272,436,z)
chest=sm(408,527,z)
neck=sm(465,582,z)
skull=sm(558,654,z)
put('Pelvis',trunk*(1-lumbar))
put('Spine',trunk*(lumbar-chest))
put('Chest',trunk*(chest-neck))
put('Neck',trunk*(neck-skull))
put('Head',trunk*skull)
# Restore wholly rigid muzzle and whisker islands; keep paw-web folds smooth.
face=(z>603)&(y<-82)
# Relax the transition zones along the actual mesh around folded joints.
edges=np.array([e.vertices[:] for e in body.data.edges],dtype=int)
src,dst=np.concatenate((edges,edges[:,::-1])).T
degree=np.bincount(src,minlength=len(p))
keep=(z>649)|(a>400)|(z<55)|(y>280)
for k in range(4):
    mean=np.array([np.bincount(src,weights=col[dst],minlength=len(p))/np.maximum(degree,1) for col in W.T]).T
    W[~keep]=.36*W[~keep]+.64*mean[~keep]
W[face]=0
W[face,names.index('Head')]=1
W=np.maximum(W,0)
W[np.arange(len(p))[:,None],np.argsort(-W,axis=1)[:,4:]]=0
W[W<.0006]=0
W/=W.sum(1,keepdims=True)
assert np.all(np.isfinite(W)) and np.all(W.sum(0)[1:]>0)
for i,n in enumerate(names):
    if i==0: continue
    group=body.vertex_groups.new(name=n)
    for idx in np.nonzero(W[:,i]>0)[0]:
        group.add([int(idx)],float(W[idx,i]),'REPLACE')
body.parent=arm
mod=body.modifiers.new('Tabby skin','ARMATURE')
mod.object=arm
mod.use_deform_preserve_volume=False
arm.animation_data_create()
rest={n:bones[n].bone.matrix_local.copy() for n in names}
base={n:rest[n].translation*1000 for n in names}
RotX=lambda a:M.Rotation(rad(a),3,'X')
RotY=lambda a:M.Rotation(rad(a),3,'Y')
RotZ=lambda a:M.Rotation(rad(a),3,'Z')
I=M.Identity(3)
def bezier(t,keys):
    """Shape-preserving cubic Hermite tween, flatten at local extrema."""
    if t<=keys[0][0]:return keys[0][1:]
    if t>=keys[-1][0]:return keys[-1][1:]
    i=next(i for i in range(len(keys)-1) if keys[i+1][0]>=t)
    a,b=keys[i],keys[i+1]
    d=b[0]-a[0];u=(t-a[0])/d
    def tangent(j,c):
        if j in (0,len(keys)-1):return 0
        v0,v1,v2=keys[j-1],keys[j],keys[j+1]
        m=(v1[c]-v0[c])/(v1[0]-v0[0]);n=(v2[c]-v1[c])/(v2[0]-v1[0])
        return 0 if m*n<=0 else 2*m*n/(m+n)
    return [(1-3*u*u+2*u**3)*a[j]+(3*u*u-2*u**3)*b[j]+
            d*(tangent(i,j)*(u-2*u*u+u**3)+tangent(i+1,j)*(u**3-u*u))
            for j in range(1,len(a))]

def align_axis(d,up):
    x=d.normalized()
    y=(up-x*up.dot(x)).normalized()
    z=x.cross(y)
    return M((x,y,z)).transposed()
def limb(delta,pole,length1,length2,soft=30):
    axis=delta.normalized()
    # Ease into full extension to avoid elbow and knee snaps.
    limit=length1+length2-.15
    d=delta.length
    if d>limit-soft:
        d=limit-soft*math.exp(-(d-limit+soft)/soft)
    d=max(abs(length1-length2)+.1,d)
    proj=(pole-axis*axis.dot(pole)).normalized()
    h=(length1**2-length2**2+d**2)/(2*d)
    u=h*axis+sqrt(max(0,length1**2-h*h))*proj
    return u,axis*d-u

# Crouched spring, compression, extension, flight and recovery.
# Values are world pelvis Y/Z, torso pitches, gaze and shoulder yaw in degrees.
crouch=(83,163,35,104,114,97,0,0)
bodyKeys=[
    (0,*crouch),(.10,93,159,32,104,115,100,-8,1),
    (.23,120,143,28,99,115,102,-17,3),
    (.31,86,198,24,72,83,65,-22,5),
    (.40,18,266,18,38,44,41,-18,11),
    (.48,-36,426,7,15,17,13,-16,17),
    (.56,-74,533,1,10,9,5,-12,19),
    (.63,-98,586,-3,11,15,17,-8,10),
    (.70,-116,602,-3,20,27,31,3,-14),
    (.76,-114,590,0,25,32,36,11,-19),
    (.84,-91,522,6,26,45,43,13,-14),
    (.93,-43,389,18,33,49,48,9,-7),
    (1.0,6,256,25,44,62,68,4,-3),
    (1.10,87,153,29,101,116,110,15,0),
    (1.20,102,191,39,92,106,94,5,1),
    (1.36,83,162,32,105,115,98,-2,0),
    (1.60,*crouch)]
# Coordinates are in model space; forepaw pitch positive means pointing up.
paw=(102,-276,36,0,-4)
strike=[
    (0,*paw),(.20,102,-276,36,0,-4),
    (.30,146,-260,108,7,6),
    (.40,252,-257,384,34,28),
    (.49,327,-157,754,58,49),
    (.59,284,-179,980,82,27),
    (.637,216,-270,1020,60,18),
    (.67,166,-405,986,34,0),
    (.70,74,-514,957,12,-18),
    (.716667,54,-479,907,5,-22),
    (.733333,50,-480,839,-5,-24),
    (.750,48,-482,778,-12,-25),
    (.766667,46,-514,721,-27,-25),
    (.78,64,-453,682,-38,-22),
    (.86,112,-351,520,-52,0),
    (.98,117,-327,266,-64,0),
    (1.08,99,-276,36,0,-4),
    (1.60,*paw)]
brace=[
    (0,*paw),(.245,*paw),(.315,107,-292,54,-3,3),
    (.42,154,-314,344,-19,8),
    (.55,150,-313,687,-25,-2),
    (.65,111,-308,786,-17,-26),
    (.745,206,-319,699,-39,2),
    (.855,244,-334,528,-28,17),
    (.95,156,-362,283,-38,4),
    (1.065,*paw),(1.6,*paw)]
# Flight legs retract after takeoff and then unfold before contact.
hocks=[
    (0,60,45,0,0),(.365,60,45,0,0),
    (.413,59,62,6,3),(.53,61,342,46,15),(.642,23,453,52,21),
    (.78,-6,422,31,17),(.90,28,253,12,10),
    (.98,60,45,0,0),(1.6,60,45,0,0)]
tailKeys=[(0,0,0),(.23,20,9),(.43,-31,-14),(.59,-60,0),(.75,-27,15),(.91,-5,13),
          (1.14,29,-20),(1.33,-7,8),(1.44,0,0)]

def solve(t,idle):
    u=t*2*pi/2.4 if idle else 0
    workTime=0 if idle else t
    hipY,hipZ,tilt,ribs,chestPitch,neck,look,yaw=bezier(workTime,bodyKeys)
    hipY-=22.6*float(sm(.60,.70,workTime)*sm(.87,.76,workTime))
    if idle:
        hipZ+=2.0*sin(u)
        chestPitch-=1.3*sin(u)
        neck+=2*sin(u)
        look+=3*sin(u)+1.8*sin(2*u)
    rot={}; pos={}
    def attach(n,R):
        rot[n]=R
        parent=bones[n].parent.name
        pos[n]=pos[parent]+rot[parent]@(base[n]-base[parent])
    rot['Root']=I
    pos['Root']=V((0,hipY-60,hipZ-275))
    attach('Pelvis',RotZ(yaw*.12)@RotX(tilt))
    attach('Spine',RotZ(yaw*.54)@RotX(ribs))
    attach('Chest',RotZ(yaw)@RotX(chestPitch))
    attach('Neck',RotZ(yaw*.49)@RotX(neck*.65+look*.35))
    attach('Head',RotZ(yaw*.15+6*sin(u))@RotX(look)@RotY(-.21*yaw+2.7*sin(2*u)))
    for i in range(len(tail)-1):
        follow=i/7
        wag,sway=bezier(max(0,workTime-follow*.15),tailKeys)
        if idle:
            sway=(6+9*follow)*(sin(2*u-1.8*follow)-sin(-1.8*follow))
            wag=6*follow*sin(u)
        pitch=[-15,-10,4,15,18,19,17,7][i] + wag*(.7+.44*follow)
        az=[-11,-28,-50,-73,-98,-119,-135,-151][i]
        if not idle:az*=1-.78*float(sm(.27,.57,workTime-follow*.07)*sm(1.31,1.0,workTime-follow*.1))
        attach(f'Tail{i}',RotZ(az+sway)@RotX(pitch))
    for s,side in sides:
        ankleY,ankleZ,plant,kick=bezier(workTime,hocks)
        # Subframe slerp bows slightly past the floor when the knees fold.
        ankleZ+=bezier(workTime,[(0,0),(.20,.05),(.34,.36),(.40,.40),(.7,0),
                                 (1.0,1.05),(1.033,1.05),(1.075,.29),
                                 (1.11,.09),(1.18,.08),(1.34,.01),(1.60,0)])[0]
        start=pos['Pelvis']+rot['Pelvis']@(base['Thigh'+side]-base['Pelvis'])
        target=V((s*(98+kick),ankleY+s*.6*kick,ankleZ+s*.64*kick))
        upper,lower=limb(target-start,V((.33*s,-1,0)),122,108)
        for n,d in [('Thigh',upper),('Shin',lower)]:
            axis=-d.normalized()
            tangent=axis.cross(V((1,0,0))).normalized()
            R=M((tangent.cross(axis),tangent,axis)).transposed()
            attach(n+side,R)
        attach('HindPaw'+side,RotX(plant))
        dx,dy,dz,elev,spread=bezier(workTime,strike if s==1 else brace)
        start=pos['Chest']+rot['Chest']@(base['UpperArm'+side]-base['Chest'])
        target=V((s*dx,dy,dz))
        swing=float(sm(.265,.515,workTime)*sm(1.075,.8,workTime))
        pole=V(((.66+.52*swing)*s,.87+.25*swing,-.55-.7*swing))
        upper,lower=limb(target-start,pole,139,120)
        for n,d in [('UpperArm',upper),('Forearm',lower)]:
            addY=.28*swing
            R=align_axis(d*s,V((s,addY,-.18*swing)))
            attach(n+side,R)
        attach('FrontPaw'+side,RotZ(s*(spread-90))@RotY(-s*elev))
    # Relative rotations avoid any per-frame nonuniform scaling or stretching.
    for n in names:
        b=bones[n]
        O=rest[n].to_3x3()
        par=b.parent
        r=rot[par.name].transposed()@rot[n] if par else rot[n]
        b.rotation_quaternion=(O.transposed()@r@O).to_quaternion()
        if not par:b.location=O.transposed()@(pos[n]*.001)

def bake(name,duration):
    action=bpy.data.actions.new(name)
    action.use_fake_user=True
    arm.animation_data.action=action
    prev={}
    for i in range(1+round(duration*FPS)):
        t=i/FPS
        solve(t,name=='Idle')
        for b in bones:
            q=b.rotation_quaternion.copy()
            if b.name in prev:
                if prev[b.name].dot(q)<0:b.rotation_quaternion=q=-q
                assert prev[b.name].dot(q)>.94, (name,b.name,i)
            prev[b.name]=q
            b.keyframe_insert(data_path='rotation_quaternion',frame=i+1,group=b.name)
            if not b.parent:b.keyframe_insert(data_path='location',frame=i+1,group=b.name)
    arm.animation_data.action=None
    return action

idle=bake('Idle',2.4)
work=bake('Work',1.6)
arm.animation_data.action=work
scene.frame_start=1
scene.frame_end=97
def check():
    """Evaluate the actual skin in Blender, including every frame of contact."""
    rest_pose=None
    for action in [idle,work]:
        arm.animation_data.action=action
        last=round(action.frame_range[1])-1
        hits=[]
        for i in range(last+1):
            scene.frame_set(i+1)
            xyz=positions(body.evaluated_get(bpy.context.evaluated_depsgraph_get()).data)
            assert np.isfinite(xyz).all() and xyz[:,2].min()>-.1
            if rest_pose is None:
                rest_pose=xyz
            if i in (0,last):
                assert np.allclose(rest_pose,xyz,atol=.01), (action.name,i)
            # A vertical log with radius 250 mm, centred 840 mm forward.
            reach=-xyz[:,1]-250+np.sqrt(np.maximum(0,250**2-xyz[:,0]**2))
            j=reach.argmax()
            if reach[j]>=590:
                assert reach[j]<594 and p[j,0]>480, (action.name,i)
                hits.append(i)
                print('Left paw',round(i/FPS,4),'s, XYZ (mm)',xyz[j].round(1))
        assert hits==([42,43,44,45,46] if action==work else []), hits

check()
arm.animation_data.action=work
scene.frame_set(1)
for f,label in [(14,'蓄力'),(24,'蹬地'),(42,'触树'),(44,'左爪下抓'),(46,'收爪'),(60,'落地'),(66,'缓冲')]:
    scene.timeline_markers.new(label,frame=1+f)
arm.show_in_front=False
arm.data.display_type='STICK'
arm.select_set(True)
bpy.context.view_layer.objects.active=arm
scene.view_settings.view_transform='Standard'
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view=area.spaces.active
        view.shading.type='SOLID'
        view.shading.color_type='TEXTURE'
        view.shading.light='STUDIO'
        view.shading.studio_light='paint.sl'
        view.shading.show_specular_highlight=False
        view.shading.show_object_outline=False
        view.overlay.show_overlays=False
        view.region_3d.view_perspective='ORTHO'
        view.region_3d.view_distance=2.26
        view.region_3d.view_location=(0,-.03,.59)
        view.region_3d.view_rotation=V((-.88,1,-.14)).to_track_quat('-Z','Y')
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND),compress=True,relative_remap=False)
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',export_yup=True,export_animations=True,export_skins=True,
                         export_animation_mode='ACTIONS',export_force_sampling=True,
                         export_optimize_animation_size=True,export_optimize_animation_keep_anim_armature=False,
                         export_anim_slide_to_zero=True,export_frame_range=False,export_leaf_bone=False,
                         export_def_bones=False,export_influence_nb=4,export_all_influences=False)

"""Blender 5.2: blender -b -t 3 --python-exit-code 1 -P tools/pets/woodpecker.py

Build a suspended woodpecker with a feathered wrist, articulated toe curl and
an inertial crest. World axes in Blender: -Y forward, Z up. Export: +Z forward.
The 2-second clips share a pose at both ends and strike a plane at Z=0.635 m.
"""
from pathlib import Path
from math import cos, sin, pi, radians
import bpy
import numpy as np
from mathutils import Vector, Matrix, Quaternion

BASE = Path(__file__).resolve().parents[2]
MASTER = BASE/'scene/pets'
BLEND = MASTER/'rigged/Woodpecker.blend'
GLB = BASE/'assets/pets/Woodpecker.glb'
QA = BASE/'.work/pets-anim/bird'
for folder in [BLEND.parent, GLB.parent, QA]:
    folder.mkdir(parents=True, exist_ok=True)

FPS = 60
FRAMES = 120
STRIKES = (30, 52, 88)
BARK = .635
SIDES = [(1,'_L'),(-1,'_R')]
X, Y, Z = Vector((1,0,0)),Vector((0,1,0)),Vector((0,0,1))
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(str(MASTER/'TimberPets.blend'), link=False) as (source, dest):
    dest.objects = [n for n in source.objects if n.startswith('Woodpecker')]
body, = dest.objects
scene=bpy.context.scene
scene.collection.objects.link(body)
scene.name='Woodpecker'
scene.render.fps=FPS
scene.frame_start=1
scene.frame_end=1+FRAMES
scene.view_settings.view_transform='Standard'
body.name='Plumage'
body.location=Vector()
mesh=body.data
mesh.transform(Matrix.Translation((0,-.144357592,0)))
mesh.update()
points=np.array([v.co[:] for v in mesh.vertices])
edges=np.array([e.vertices[:] for e in mesh.edges])
assert len(mesh.polygons)==13232 and mesh.uv_layers.active
material=body.active_material
shader=next(n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
shader.inputs['Roughness'].default_value=.86
shader.inputs['Metallic'].default_value=0
material.use_backface_culling=False
texture=next(n for n in material.node_tree.nodes if n.type=='TEX_IMAGE')
assert texture.image.packed_file and texture.image.size[:]==(2048,2048)
texture.image.filepath_raw='//Woodpecker_2k.png'
for pf in texture.image.packed_files:
    pf.filepath=texture.image.filepath_raw
material.node_tree.nodes.active=texture
bill_tip=int(points[:,1].argmin())
P=Vector((0,-.128,.217))
C=Vector((0,-.124,.284))
N=Vector((0,-.115,.352))
H=Vector((0,-.121,.408))
T=Vector(points[bill_tip])
arm=bpy.data.objects.new('Woodpecker',bpy.data.armatures.new('WoodpeckerRig'))
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm
arm.select_set(True)
arm.data.display_type='STICK'
bpy.ops.object.mode_set(mode='EDIT')
bones=arm.data.edit_bones


def joint(name,start,end,parent=None):
    b=bones.new(name)
    b.head=start
    b.tail=end
    if parent:
        b.parent=bones[parent]
        b.use_connect=(b.head-b.parent.tail).length<1e-6
    b.align_roll(Y if abs((b.tail-b.head).normalized().y)<.92 else Z)
    return b.tail.copy()


joint('Root',(0,0,0),(0,0,.065))
joint('Hover',P,C,'Root')
joint('Breast',C,N,'Hover')
joint('Neck',N,H,'Breast')
joint('Head',H,(0,-.21,.439),'Neck')
joint('Bill',(0,-.21,.439),T,'Head')
tip=joint('Crest',(0,-.085,.545),(0,-.008,.620),'Head')
joint('Plume',tip,(.036,.112,.681),'Crest')
tip=joint('Tail',(0,-.066,.177),(0,-.015,.108),'Hover')
joint('TailTip',tip,(0,.02,.049),'Tail')
for s,side in SIDES:
    tip=joint('Wing'+side,(s*.069,-.096,.321),(s*.177,-.095,.323),'Breast')
    tip=joint('Elbow'+side,tip,(s*.278,-.095,.334),'Wing'+side)
    tip=joint('Wrist'+side,tip,(s*.389,-.095,.353),'Elbow'+side)
    joint('Primaries'+side,tip,(s*.497,-.095,.377),'Wrist'+side)
    tip=joint('Thigh'+side,(s*.037,-.106,.144),(s*.038,-.103,.086),'Hover')
    tip=joint('Shank'+side,tip,(s*.038,-.103,.029),'Thigh'+side)
    tip=joint('Foot'+side,tip,(s*.047,-.147,.019),'Shank'+side)
    joint('Claws'+side,tip,(s*.054,-.204,.011),'Foot'+side)
bpy.ops.object.mode_set(mode='OBJECT')
pose=arm.pose.bones
axes={b.name:b.bone.matrix_local.to_quaternion() for b in pose}
for b in pose:
    b.rotation_mode='QUATERNION'
names=[b.name for b in pose]


def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0.,1.)
    return t*t*(3-2*t)


def skin():
    x,y,z=points.T
    a=abs(x)
    w=np.zeros((len(points),len(names)))
    def put(b,val):
        w[:,names.index(b)]+=val
    # Isolate the flight feathers from the cheek and belly in the bind pose.
    wing=smooth(.042,.182,a)*smooth(.187,.241,z)*smooth(.434,.395,z)
    root=1-wing
    for s,side in SIDES:
        band=wing*(s*x>0)
        for bone,lo,hi in [('Primaries',.336,.44),('Wrist',.224,.328),('Elbow',.119,.23)]:
            part=band*smooth(lo,hi,a)
            put(bone+side,part)
            band-=part
        put('Wing'+side,band)
    tail=root*smooth(.198,.14,z)*smooth(-.066,-.034,y)*smooth(.039,.049,z)
    tail_end=tail*smooth(.146,.076,z)
    put('Tail',tail-tail_end)
    put('TailTip',tail_end)
    root-=tail
    legs=root*smooth(.151,.113,z)
    root-=legs
    for s,side in SIDES:
        leg=legs*smooth(-.019,.019,s*x)
        foot=leg*smooth(.055,.025,z)
        toes=foot*smooth(-.115,-.179,y)
        shin=(leg-foot)*smooth(.11,.06,z)
        put('Claws'+side,toes)
        put('Foot'+side,foot-toes)
        put('Shank'+side,shin)
        put('Thigh'+side,leg-foot-shin)
    head=root*smooth(.328,.413,z)
    bill=head*smooth(-.197,-.243,y)*smooth(.491,.454,z)
    crest=head*smooth(.512,.591,z+.23*(y+.05))
    plume=crest*smooth(.575,.666,z+.37*y)
    put('Crest',crest-plume)
    put('Plume',plume)
    put('Head',head-crest-bill)
    put('Bill',bill)
    root-=head
    neck=root*smooth(.303,.367,z)
    breast=(root-neck)*smooth(.212,.33,z)
    put('Neck',neck)
    put('Breast',breast)
    put('Hover',root-neck-breast)
    # Diffusion along actual edges keeps opposite sides of thin feather gaps apart.
    a,b=np.concatenate([edges,edges[:,::-1]]).T
    degree=np.bincount(a,minlength=len(w))[:,None]
    avg=np.zeros_like(w)
    np.add.at(avg,a,w[b])
    w=.88*w+.12*avg/np.maximum(1,degree)
    for group_idx,group_name in enumerate(names):
        body.vertex_groups.new(name=group_name)
    w[w<.001]=0
    take=np.argsort(w,axis=1)[:,-4:]
    keep=np.zeros_like(w)
    np.put_along_axis(keep,take,np.take_along_axis(w,take,axis=1),axis=1)
    assert np.min(keep.sum(1))>.90
    keep/=keep.sum(1,keepdims=True)
    for v,j in zip(*np.nonzero(keep)):
        body.vertex_groups[int(j)].add([int(v)],float(keep[v,j]),'REPLACE')
    assert all(1<=len(v.groups)<=4 and abs(sum(g.weight for g in v.groups)-1)<1e-5 for v in mesh.vertices)
    body.parent=arm
    body.modifiers.new('Wing skin','ARMATURE').object=arm


skin()


def rx(deg):return Quaternion(X,radians(deg))
def ry(deg):return Quaternion(Y,radians(deg))
def rz(deg):return Quaternion(Z,radians(deg))


def hermite(z):
    t=min(1,max(0,z))
    return t*t*(3-2*t)


def level(frame,start,peak,end):
    return hermite((frame-start)/(peak-start))*hermite((end-frame)/(end-peak))


def motion(f,work):
    phase=2*pi*(f%FRAMES)/FRAMES
    beat=8*phase+.49
    # Each hit uses one lift, a short power stroke and a separate damped recoil.
    wind=drive=bounce=lag=snub=track=0.
    if work:
        track=hermite((f-2)/11)*hermite((117-f)/17)
        for k,hit in enumerate(STRIKES):
            d=f-hit
            wind+=level(d,(-23,-15,-24)[k],-6,0)*(.83,.65,1.08)[k]
            drive+=level(d,-6,0,6)
            bounce+=level(d,0,6,15)*(.89,.77,1.14)[k]
            lag+=level(d,-3,3,10)
            snub+=level(d,-2,1,5)
    # Restrict sweep to a sagittal plane as the bill acquires the target.
    yaw=(5.0*sin(phase)+2.2*sin(3*phase))*(1-track)
    roll=2.1*sin(2*phase)*(1-drive)
    side=.015*sin(phase)*(1-track)
    pelvis=rz(yaw*.37)@ry(roll)@rx(5.0+2.3*sin(phase)+1.25*sin(beat)-11*wind+10*drive-5*bounce)
    chest=rz(yaw*.58)@ry(roll*.64)@rx(6+2.9*sin(phase)+1.5*sin(beat-.56)-17*wind+17*drive-9*bounce)
    neck=rz(yaw*.81)@ry(roll*.4)@rx(8+2*sin(phase)-27*wind+25*drive-13*bounce)
    head=rz(yaw)@ry((1-track)*5.2*sin(2*phase+.5))@rx(
        (1-drive)*(2.1+2.3*sin(2*phase)+.68*sin(beat-1.36)-11*wind-5*bounce)+drive*2.22)
    # Solve forward translation from the exact mesh tip. No nose, wing or body
    # vertex is used as a surrogate for the point that must touch the bark.
    bill=P+pelvis@(C-P)+chest@(N-C)+neck@(H-N)+head@(T-H)
    dy=.015*sin(2*phase)-.006*sin(beat-.50)+.038*wind+.013*bounce
    height=.454+.029*sin(2*phase-.32)+.009*sin(beat-2.9)+.022*wind-.008*lag
    dy+=( -BARK-bill.y-dy)*drive
    height+=(.866-bill.z-height)*drive
    q={'Root':rx(0),'Hover':pelvis,'Breast':chest,'Neck':neck,'Head':head,'Bill':head}
    q['Crest']=head@rx(4*sin(beat-.65)+7*wind-12*drive+16*snub-9*lag+5*bounce)
    q['Plume']=head@rx(7*sin(beat-1.4)+10*wind-16*drive+20*snub-14*lag+9*bounce)
    q['Tail']=pelvis@rz(4*sin(phase+.5))@rx(14+5.4*sin(beat-1.1)+8*wind-4*lag)
    q['TailTip']=pelvis@rz(6*sin(phase))@rx(17+10*sin(beat-1.55)+13*wind-5*lag)
    for s,side_name in SIDES:
        # Shoulder leads the forearm and long primaries. The feather plane rolls
        # towards horizontal on the power stroke, then folds back on recovery.
        t=beat+.033*s
        def flap(up,back,pitch):
            return chest@rz(s*back)@ry(-s*up)@rx(pitch)
        amp=1-.08*drive+.075*wind
        q['Wing'+side_name]=flap(5+36*amp*cos(t),10+7*sin(t)+5*wind,30+12*sin(t))
        q['Elbow'+side_name]=flap(6+51*amp*cos(t-.28),18+13*sin(t-.3)+8*wind,54+18*sin(t-.27))
        q['Wrist'+side_name]=flap(4+57*amp*cos(t-.58),5+15*sin(t-.68)+7*lag,58+20*sin(t-.53))
        q['Primaries'+side_name]=flap(3+62*amp*cos(t-.88),3+17*sin(t-.92)+7*lag,61+18*sin(t-.81))
        q['Thigh'+side_name]=pelvis@ry(-s*6)@rx(33+5*sin(t-1.1)+s*5*sin(phase)+10*drive)
        q['Shank'+side_name]=pelvis@ry(-s*9)@rx(6+6*sin(t-1.5)+s*7*sin(phase)-8*wind+4*lag)
        q['Foot'+side_name]=pelvis@rz(s*14)@rx(36+7*sin(t-1.9)+s*5*cos(phase)+4*lag)
        q['Claws'+side_name]=q['Foot'+side_name]@rx(23+8*sin(t-2.3)-9*wind+7*lag)
    for b in pose:
        local=axes[b.name]
        delta=(q[b.parent.name].inverted()@q[b.name]) if b.parent else q[b.name]
        b.rotation_quaternion=local.inverted()@delta@local
    pose['Hover'].location=axes['Hover'].inverted()@Vector((side,dy,height))


def record(name):
    action=bpy.data.actions.new(name)
    action.use_fake_user=True
    arm.animation_data.action=action
    prev={}
    for f in range(FRAMES+1):
        motion(f,name=='Work')
        for b in pose:
            if f and b.rotation_quaternion.dot(prev[b.name])<0:
                b.rotation_quaternion.negate()
            prev[b.name]=b.rotation_quaternion.copy()
            if b.name!='Root':
                b.keyframe_insert('rotation_quaternion',frame=f+1,group=b.name)
            if b.name=='Hover':
                b.keyframe_insert('location',frame=f+1,group=b.name)
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for channel in bag.fcurves:
                    for key in channel.keyframe_points:
                        key.interpolation='LINEAR'
    arm.animation_data.action=None
    return action


arm.animation_data_create()
idle=record('Idle')
work=record('Work')
for i,h in enumerate(STRIKES):
    scene.timeline_markers.new(f'Peck {i+1}',frame=h+1)
arm.animation_data.action=work
scene.frame_set(1)
body.select_set(False)
arm.select_set(True)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        v=area.spaces.active
        v.shading.type='SOLID'
        v.shading.color_type='TEXTURE'
        v.shading.show_object_outline=False
        v.shading.show_specular_highlight=False
        v.overlay.show_relationship_lines=False
        v.overlay.show_cursor=False
        v.region_3d.view_location=Vector((0,-.14,.84))
        v.region_3d.view_rotation=Vector((-.72,1,-.055)).to_track_quat('-Z','Y')
        v.region_3d.view_distance=1.38
scene['Work · contact seconds']='0.500000 / 0.866667 / 1.466667'
scene['Bark depth +Z, GLB']=BARK
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND),compress=True,relative_remap=False)
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',export_yup=True,
    export_animations=True,export_skins=True,export_animation_mode='ACTIONS',
    export_force_sampling=True,export_optimize_animation_size=True,
    export_optimize_animation_keep_anim_armature=False,export_anim_slide_to_zero=True,
    export_frame_range=False,export_leaf_bone=False,export_def_bones=False,
    export_influence_nb=4,export_all_influences=False)

"""Build the Timber Valley frog rig from the single-pupil model. Blender 5.2."""
import math
import bpy
import sys
import numpy as np
from pathlib import Path
from math import pi, sin, cos, radians, sqrt
from mathutils import Vector as V, Matrix, Quaternion as Q

BASE = Path(__file__).resolve().parents[2]
SOURCE = BASE / 'scene/pets/TimberPets.blend'
MASTER = BASE / 'scene/pets/rigged/Naiwa.blend'
GLB = BASE / 'assets/pets/Naiwa.glb'
MASTER.parent.mkdir(parents=True,exist_ok=True)
GLB.parent.mkdir(parents=True,exist_ok=True)
FPS=60
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(str(SOURCE),link=False) as (src,dst):
    dst.objects=[n for n in src.objects if n.startswith('Naiwa')]
scene=bpy.context.scene
scene.name='奶蛙 · 左右拳'
scene.render.fps=FPS
scene.view_settings.view_transform='Standard'
for obj in dst.objects:
    scene.collection.objects.link(obj)
body,=[o for o in dst.objects if not o.parent]
body.name='Naiwa'
body.location=(0,-.003908159,0)
bpy.context.view_layer.update()
objmat=[(ob,ob.matrix_world.copy()) for ob in dst.objects]
for ob,m in objmat:
    ob.parent=None
    ob.matrix_world=Matrix.Identity(4)
    ob.data.transform(m)
    ob.data.update()
    for mat in ob.data.materials:
        mat.use_backface_culling=False
        if ob==body:
            bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
            bs.inputs['Metallic'].default_value=0
            bs.inputs['Roughness'].default_value=.86

arm=bpy.data.objects.new('NaiwaRig',bpy.data.armatures.new('NaiwaRig'))
scene.collection.objects.link(arm)
arm.select_set(True)
bpy.context.view_layer.objects.active=arm
arm.data.display_type='STICK'
bpy.ops.object.mode_set(mode='EDIT')
heads={}
def bone(n,h,t,p=None):
    b=arm.data.edit_bones.new(n);b.head=h;b.tail=t
    heads[n]=V(h)
    if p: b.parent=arm.data.edit_bones[p]
    b.align_roll(V((0,1,0)) if abs((V(t)-V(h)).normalized().y)<.9 else V((0,0,1)))
    return t

bone('Root',(0,0,0),(0,0,.115))
bone('Pelvis',(0,0,.277),(0,0,.38),'Root')
bone('Spine',(0,0,.38),(0,.014,.514),'Pelvis')
bone('Chest',(0,.014,.514),(0,.018,.660),'Spine')
bone('Neck',(0,.018,.660),(0,.003,.72),'Chest')
bone('Head',(0,.003,.720),(0,-.02,.825),'Neck')
sides=[(1,'.L'),(-1,'.R')]
for s,k in sides:
    e=bone('Shoulder'+k,(s*.057,.02,.598),(s*.136,.023,.604),'Chest')
    e=bone('UpperArm'+k,e,(s*.255,.023,.604),'Shoulder'+k)
    e=bone('Forearm'+k,e,(s*.378,.023,.604),'UpperArm'+k)
    e=bone('Hand'+k,e,(s*.430,.023,.604),'Forearm'+k)
    e=bone('Knuckles'+k,e,(s*.464,.023,.604),'Hand'+k)
    bone('Fingers'+k,e,(s*.498,.023,.604),'Knuckles'+k)
    bone('Thumb'+k,(s*.4,-.008,.6),(s*.442,-.033,.596),'Hand'+k)
    t=bone('Thigh'+k,(s*.093,.006,.266),(s*.099,-.009,.155),'Pelvis')
    t=bone('Shin'+k,t,(s*.100,.004,.055),'Thigh'+k)
    bone('Foot'+k,t,(s*.100,-.106,.021),'Shin'+k)
    bone('Eye'+k,(s*.0433,-.065198,.78229),(s*.0433,-.094,.78229),'Head')
bpy.ops.object.mode_set(mode='OBJECT')
pb=arm.pose.bones
def smooth(a,b,x):
    r=max(0,min(1,(x-a)/(b-a)))
    return r*r*(3-2*r)

def weights(c):
    x,y,z=c
    k='.L' if x>0 else '.R'
    x=abs(x)
    # Mask the shoulders by depth and height so the belly stays on the trunk.
    ar=smooth(.109,.192,x)*smooth(.527,.583,z)*smooth(.701,.631,z)*smooth(.122,.061,abs(y-.023))
    if x>=.203 and .568<z<.650: ar=1
    leg=smooth(.312,.196,z)*smooth(.025,.076,x)*smooth(.128,.053,abs(y))
    if z<.18:leg=1
    result={}
    trunk=1-ar-leg
    for n,a,b in [('Pelvis',.31,.452),('Spine',.418,.596),('Chest',.605,.724),('Neck',.685,.744)]:
        value=trunk*(1-smooth(a,b,z))
        result[n]=value;trunk-=value
    result['Head']=trunk
    for n,a,b in [('Thigh',.194,.120),('Shin',.089,.048)]:
        value=leg*(1-smooth(a,b,z))
        result[n+k]=value;leg-=value
    result['Foot'+k]=leg
    for n,a,b in [('Shoulder',.125,.198),('UpperArm',.214,.291),('Forearm',.352,.398)]:
        value=ar*(1-smooth(a,b,x));result[n+k]=value;ar-=value
    thumb=ar*smooth(-.009,-.033,y)*smooth(.392,.422,x)
    result['Thumb'+k]=thumb
    ar-=thumb
    hand=ar*(1-smooth(.411,.449,x));ar-=hand
    result['Hand'+k]=hand
    result['Fingers'+k]=ar*smooth(.449,.48,x)
    result['Knuckles'+k]=ar-result['Fingers'+k]
    return sorted(((v,n) for n,v in result.items() if v>1.e-5),reverse=True)[:4]

for ob,_ in objmat:
    ob.parent=arm
    mod=ob.modifiers.new('Naiwa skin','ARMATURE')
    mod.object=arm
    if ob!=body:
        group=ob.vertex_groups.new(name='Eye'+ob.name[-2:])
        group.add(list(range(len(ob.data.vertices))),1,'REPLACE')
    else:
        groups={b.name:ob.vertex_groups.new(name=b.name) for b in pb}
        for v in ob.data.vertices:
            w=weights(v.co)
            scale=sum(a for a,n in w)
            assert scale>.98
            for a,n in w:groups[n].add([v.index],a/scale,'REPLACE')
    assert all(1<=len(v.groups)<=4 and abs(sum(g.weight for g in v.groups)-1)<1.e-5 for v in ob.data.vertices)
    ob.data.update()

# Forward kinematics in Blender world space. Each transform is a rest-to-pose
# rotation. Bake relative quaternions so the same joint chain works in glTF.
rot={};at={};last={}
def put(n,q=Q(),offset=(0,0,0)):
    b=pb[n]
    parent=b.parent.name if b.parent else None
    qp=rot[parent] if parent else Q()
    origin=at[parent]+qp@(heads[n]-heads[parent]) if parent else heads[n].copy()
    basis=b.bone.matrix_local.to_quaternion()
    relative=basis.inverted()@qp.inverted()@q@basis
    relative.normalize()
    if n in last and relative.dot(last[n])<0: relative.negate()
    last[n]=relative.copy()
    b.rotation_quaternion=relative
    b.location=basis.inverted()@qp.inverted()@V(offset)
    at[n]=origin+V(offset)
    rot[n]=q
def pitch(a):return Q((1,0,0),radians(a))
def roll(a):return Q((0,1,0),radians(a))
def yaw(a):return Q((0,0,1),radians(a))
def aim(n,v):
    b=pb[n].bone
    return (b.tail_local-b.head_local).rotation_difference(v)
def plane(target,normal):
    # Construct an orthonormal orientation from a bone direction and dorsal side.
    x=target.normalized()
    y=normal.cross(x).normalized()
    z=x.cross(y)
    return Matrix((x,y,z)).transposed().to_quaternion()
def hinge(start,end,pole,l1,l2):
    line=end-start
    dist=max(abs(l1-l2)+.000001,min(l1+l2-.000002,line.length))
    axis=line.normalized()
    offset=(pole-axis*pole.dot(axis)).normalized()
    along=(l1*l1-l2*l2+dist*dist)/(2*dist)
    return start+along*axis+sqrt(max(0,l1*l1-along*along))*offset,start+dist*axis
def wave(t,a,b,c,d):
    return smooth(a,b,t)*smooth(d,c,t)
def draw(t,working):
    breath=sin(pi*t)
    drift=sin(2*pi*t)
    guard=wave(t,.00,.32,1.54,2) if working else 0
    # Jab, retract, load the opposing shoulder, then drive through the cross.
    jab=wave(t,.355,.530,.556,.81) if working else 0
    cross=wave(t,.93,1.132,1.179,1.50) if working else 0
    anticip1=wave(t,.06,.285,.34,.47) if working else 0
    anticip2=wave(t,.63,.84,.915,1.069) if working else 0
    recoil=wave(t,.565,.67,.69,.855)+wave(t,1.18,1.335,1.38,1.685) if working else 0
    power=jab+cross
    load=anticip1+anticip2
    shift=jab-cross
    turn=-27*jab+31*cross+10*anticip1-14*anticip2
    lean=2+1.7*breath+guard+7.5*jab+9*cross-6*load-1.5*recoil
    dip=.007+.004*breath+.012*guard+.018*load-.010*power+.009*recoil
    put('Root')
    put('Pelvis',yaw(.18*turn)@pitch(.1*lean),(.009*shift+.004*drift,-.027*power+.012*load,-dip))
    put('Spine',yaw(.54*turn)@pitch(.78*lean)@roll(2*shift))
    put('Chest',yaw(turn)@pitch(lean)@roll(-3*shift+.75*drift))
    put('Neck',yaw(.42*turn)@pitch(-3+lean*.38)@roll(-2*shift))
    look=(3*sin(pi*t) if not working else -.08*turn)
    head=yaw(look)@pitch(-2+2.2*drift-4*power+3*load)@roll(2*breath+3*shift)
    put('Head',head)
    for s,k in sides:
        put('Eye'+k,head@pitch(1.4*breath)@yaw(-look*.6))
        thigh,shin,foot='Thigh'+k,'Shin'+k,'Foot'+k
        hip=at['Pelvis']+rot['Pelvis']@(heads[thigh]-heads['Pelvis'])
        knee,ankle=hinge(hip,heads[foot],V((s*.28,-1,0)),pb[thigh].bone.length,pb[shin].bone.length)
        put(thigh,aim(thigh,knee-hip))
        put(shin,aim(shin,ankle-knee))
        put(foot,Q(),heads[foot]-ankle)
        punch= jab if s>0 else cross
        pull= anticip1 if s>0 else anticip2
        other=cross if s>0 else jab
        mob=yaw(-s*(5+10*punch+6*guard)) 
        put('Shoulder'+k,rot['Chest']@mob)
        shoulder=at['Shoulder'+k]+rot['Shoulder'+k]@(heads['UpperArm'+k]-heads['Shoulder'+k])
        home=V((s*.151,-.177-.005*breath,.485+.009*breath+.004*s*drift))
        ready=V((s*(.163+.015*pull-.028*other),-.143+.05*pull-.035*other,.585+.015*s+.018*other-.016*pull-.01*recoil))
        hit=V((s*(.044 if s>0 else .022),-.358,.605 if s>0 else .566))
        target=home.lerp(ready,guard).lerp(hit,punch)
        pole=V((s*(1-.38*guard),-.023,-.50-.66*guard))
        elbow,wrist=hinge(shoulder,target,pole,.119,.123)
        outward=V((s*.86,-.48,.6))
        upper=plane((elbow-shoulder)*s,outward)
        fore=plane((wrist-elbow)*s,V((s*.84,-.43,.55+.25*guard)))
        put('UpperArm'+k,upper)
        put('Forearm'+k,fore)
        toward=V((-s*.86,-.50,-.17)).lerp(V((-s*.59,-.60,.59)),guard).lerp(V((-s*.141,-.99,.043)),punch)
        dorsal=V((s*.48,-.85,.065)).lerp(V((s*.91,-.05,.59)),guard).lerp(V((s*.18,0,.985)),punch)
        hand=plane(toward*s,dorsal)
        put('Hand'+k,hand)
        fist=wave(t,.025,.25,1.6,1.95) if working else 0
        put('Knuckles'+k,hand@roll(s*(8+92*fist)))
        put('Fingers'+k,hand@roll(s*(18+167*fist)))
        put('Thumb'+k,hand@roll(s*(13+36*fist))@yaw(s*(2+39*fist)))
    bpy.context.view_layer.update()

arm.animation_data_create()
actions=[]
for clip in ('Idle','Work'):
    act=bpy.data.actions.new(clip);act.use_fake_user=True
    arm.animation_data.action=act;last.clear()
    for frame in range(2*FPS+1):
        draw(frame/FPS,clip=='Work')
        for b in pb:
            b.keyframe_insert(data_path='rotation_quaternion',frame=1+frame,group=b.name)
            if b.name.startswith(('Pelvis','Foot')):
                b.keyframe_insert(data_path='location',frame=1+frame,group=b.name)
    actions.append(act)
    arm.animation_data.action=None
scene.frame_start=1
scene.frame_end=2*FPS+1
arm.animation_data.action=actions[-1]
for n,t in [('左拳',.53333),('右拳',1.13333)]:
    scene.timeline_markers.new(n,frame=1+round(t*FPS))
scene.frame_set(1)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        v=area.spaces.active
        v.shading.type='SOLID';v.shading.color_type='TEXTURE'
        v.shading.light='STUDIO';v.shading.studio_light='paint.sl'
        v.shading.show_specular_highlight=False; v.shading.show_object_outline=False
        v.region_3d.view_rotation=V((-.62,1,-.13)).to_track_quat('-Z','Y')
        v.region_3d.view_distance=1.56;v.region_3d.view_location=V((0,-.055,.40));v.region_3d.view_perspective='ORTHO'
        v.overlay.show_overlays=False
bpy.context.preferences.filepaths.save_version=0
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(MASTER),compress=True)
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',export_yup=True,export_skins=True,
    export_animations=True,export_force_sampling=True,export_animation_mode='ACTIONS',
    export_optimize_animation_size=True,export_optimize_animation_keep_anim_armature=False,
    export_anim_slide_to_zero=True,export_frame_range=False,export_leaf_bone=False,
    export_def_bones=False,export_influence_nb=4,export_all_influences=False)

"""Build the four-foot and upright animation master in Blender, with a single bind pose.
Blender -b --factory-startup --python-exit-code 1 --python tools/bears/build.py
"""
import sys
from pathlib import Path
from math import radians, sin, cos, pi, atan2, hypot, acos
import bpy
from mathutils import Quaternion, Vector
import numpy as np

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import rig

BASE = HERE.parents[1]
OUT = BASE / '.work/bears'
OUT.mkdir(exist_ok=True, parents=True)
MASTER = BASE / 'scene/bears'
FPS = 60
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(MASTER / 'TimberBear_Tripo.glb'), merge_vertices=True)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start = 1
scene.frame_end = 3*FPS+1
meshes = [o for o in scene.objects if o.type == 'MESH']
assert len(meshes) == 1
body = meshes[0]
arm = rig.build(meshes)
for obj in list(scene.objects):
    if obj.type == 'EMPTY':
        bpy.data.objects.remove(obj, do_unlink=True)
body.name = body.data.name = 'GuardianCoat'
body.active_material.name = 'Chestnut'
bsdf = next(n for n in body.active_material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
bsdf.inputs['Roughness'].default_value = .87
bones = arm.pose.bones
arm.animation_data_create()
points = rig._points(body)
assert all(1 <= len(v.groups) <= 4 and abs(sum(g.weight for g in v.groups)-1)<1e-5
           for v in body.data.vertices)
left = [(1, '_L'), (-1, '_R')]


def turn(name, degrees, axis=(0,0,1)):
    b = bones[name]
    b.rotation_quaternion = b.rotation_quaternion @ Quaternion(axis, radians(degrees))


def ramp(lo,hi,x):
    f = min(1,max(0,(x-lo)/(hi-lo)))
    return f*f*(3-2*f)


def idle(u):
    breath = sin(2*pi*u)
    turn('Spine02', -.8*breath)
    turn('Neck', -2.2*breath)
    turn('Head', 1.9*breath)
    turn('Head', 4*sin(2*pi*u), (1,0,0))
    turn('Tail', 7*sin(4*pi*u))
    turn('Jaw', 3+3*sin(4*pi*u))
    # Counter the lift of the forequarters below after evaluating the pose.
    bpy.context.view_layer.update()
    for _,side in left:
        leg(side,True,0,0,0)


def bend(v):
    return atan2(-v.x,-v.z)


def leg(side,front,dx,lift,curl):
    """Planar two-bone IK; in the sagittal plane local Z always points left."""
    p,q,f = ('UpperArm','Forearm','FrontPaw') if front else ('Thigh','Shin','HindPaw')
    upper,lower,paw = [bones[x+side] for x in (p,q,f)]
    a,b = upper.bone.length,lower.bone.length
    goal = paw.bone.head_local + Vector((dx,0,lift)) - upper.head
    dist = min(a+b-1e-6,max(abs(a-b)+1e-6,hypot(goal.x,goal.z)))
    def angle(k,l):
        return acos(min(1,max(-1,(dist*dist+k*k-l*l)/(2*k*dist))))
    mode = 1 if front else -1
    angle1 = bend(goal)+mode*angle(a,b)-bend(upper.bone.tail_local - upper.bone.head_local)
    angle2 = bend(goal)-mode*angle(b,a)-bend(lower.bone.tail_local - lower.bone.head_local)
    parent = upper.parent
    pitch = bend(parent.tail - parent.head)-bend(parent.bone.tail_local - parent.bone.head_local)
    upper.rotation_quaternion=Quaternion((0,0,1),angle1-pitch)
    lower.rotation_quaternion=Quaternion((0,0,1),angle2-angle1)
    paw.rotation_quaternion=Quaternion((0,0,1),radians(curl)-angle2)


def run(u):
    # Diagonal contacts are slightly staggered. Each paw travels backwards
    # at constant speed through stance, then returns along an upturned arc.
    w = 2*pi*u
    rise = .5+.5*cos(2*w-1.8)
    root = bones['Root']
    root.location = root.bone.matrix_local.to_quaternion().inverted() @ Vector((0,0,-.078-.028*rise))
    turn('Chest', 2*sin(2*w-.6))
    turn('Neck', -4+3*sin(2*w))
    turn('Head', 4-3*sin(2*w-.8))
    turn('Jaw', 5+3*sin(2*w))
    turn('Tail', 9*sin(w))
    targets=[]
    for s,side in left:
        for front in (True,False):
            t = (u+(.5 if s<0 else 0)+(.0 if front else .5625)) % 1
            reach = .36
            contact = .3125
            if t<=contact:
                dx,lift,curl = reach*(1-2*t/contact),.0023,0
            else:
                phase = (t-contact)/(1-contact)
                wave = sin(pi*phase)
                dx = -reach*cos(pi*phase)
                lift = .0023+(.195 if front else .182)*wave**1.35
                curl = wave*(5 + 11*cos(pi*phase))
            if front:
                turn('Scapula'+side,-dx*20)
            targets.append((side,front,dx,lift,curl))
    bpy.context.view_layer.update()
    for args in targets:
        leg(*args)


def rear(u):
    t = ramp(0,.4,u)*ramp(1,.65,u)
    rig.pose_upright(arm,t)
    growl = ramp(.27,.42,u)*ramp(.69,.57,u)
    turn('Head',-11*growl)
    turn('Neck',-4*growl)
    turn('Jaw',3*growl)
    for s,side in left:
        turn('UpperArm'+side,-9*growl)
        turn('Forearm'+side,-6*growl)


def swipe(u):
    # Contact at 2/3 of the clip. The game scales the anticipation to each
    # bear's existing wind-up, then plays the follow-through during cooldown.
    up=ramp(0,.43,u)*ramp(1,.67,u)
    rig.pose_upright(arm,up)
    wind=ramp(.15,.5,u)*ramp(.69,.51,u)
    hit=ramp(.49,.67,u)*ramp(.93,.7,u)
    turn('Chest', -5*wind+20*hit)
    turn('Neck', 3*wind-10*hit)
    turn('Head', -5*wind-7*hit)
    turn('UpperArm_R', -32*wind-13*hit)
    turn('UpperArm_R', -16*wind+36*hit, (1,0,0))
    turn('Forearm_R', -15*wind+3*hit)
    turn('FrontPaw_R', -20*wind-7*hit)
    turn('UpperArm_L', 14*wind+8*hit)
    turn('FrontClaw_R', 10*hit)


def stagger(u):
    w = pi*2*u
    turn('Head', 11+4*sin(w))
    turn('Head', 10*sin(w), (1,0,0))
    turn('Neck',7-4*cos(w))
    turn('Jaw', 4+3*sin(w))
    turn('Tail', -11)


def record(name, duration, pose):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    arm.animation_data.action = action
    for i in range(duration+1):
        rig.pose_upright(arm,0)
        pose(i/duration)
        for b in bones:
            b.keyframe_insert(data_path='rotation_quaternion', frame=1+i, group=b.name)
            if b.name=='Root':
                b.keyframe_insert(data_path='location', frame=1+i, group=b.name)
    print('CLIP',name,action.frame_range[:])
    arm.animation_data.action=None
    return action


record('Idle',3*FPS,idle)
record('Run',32,run)
check = record('RearUp',3*FPS,rear)
record('Swipe',84,swipe)
record('Stagger',FPS,stagger)
rig.pose_upright(arm,0)
arm.animation_data.action = check
scene.frame_set(1)
for ob in scene.objects:
    ob.select_set(ob == arm)
bpy.context.view_layer.objects.active = arm
arm.show_in_front = False
arm.data.display_type='STICK'
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active
        space.shading.type='SOLID'
        space.shading.color_type='TEXTURE'
        space.region_3d.view_distance=5.7
        space.region_3d.view_location=Vector((0,0,1.48))
        space.region_3d.view_rotation=Vector((-1,.75,-.18)).to_track_quat('-Z','Y')
bpy.ops.file.pack_all()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(MASTER/'Guardian.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'Guardian.glb'),export_format='GLB',
                         export_yup=True,export_animations=True,export_skins=True,
                         export_animation_mode='ACTIONS',export_force_sampling=True,
                         export_optimize_animation_size=True,export_optimize_animation_keep_anim_armature=False,export_anim_slide_to_zero=True,
                         export_frame_range=False,export_leaf_bone=False,export_def_bones=False,
                         export_influence_nb=4,export_all_influences=False)

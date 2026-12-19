"""Regenerate the raccoon from TimberPets.blend with Blender 5.2.
blender -b --factory-startup --python-exit-code 1 -P tools/pets/raccoon.py
The bind pose is the original T pose. Motion is sampled with analytic IK at
60 Hz. Blender +X is the animal's left, -Y is forward and +Z points up.
"""
from pathlib import Path
from math import radians, degrees, pi, cos, sin, sqrt

import bpy
from mathutils import Quaternion, Vector, Matrix
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
MASTER = ROOT / 'scene/pets/rigged/Raccoon.blend'
OUTPUT = ROOT / 'assets/pets/Raccoon.glb'
for folder in (MASTER.parent, OUTPUT.parent):
    folder.mkdir(exist_ok=True, parents=True)

FPS = 60
IDLE, WORK = 180, 108
HITS = (28, 67)
TREE, RADIUS = .395, .25
X, Y, Z = Vector((1,0,0)), Vector((0,1,0)), Vector((0,0,1))
ZERO = Vector((0,0,0))
SIDES = ((1,'.L'), (-1,'.R'))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = 'Raccoon'
with bpy.data.libraries.load(str(ROOT / 'scene/pets/TimberPets.blend'), link=False) as (src,dst):
    dst.objects = [s for s in src.objects if s.startswith('Raccoon ·')]
[coat] = dst.objects
scene.collection.objects.link(coat)
coat.name='Raccoon_Coat'
coat.data.transform(Matrix.Translation((0,.161212,coat.location.z)))
coat.matrix_world=Matrix.Identity(4)
mat=coat.active_material
nodes=mat.node_tree.nodes
bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
bs.inputs['Metallic'].default_value=0
bs.inputs['Specular IOR Level'].default_value=.5
bs.inputs['Roughness'].default_value=.86
mat.use_backface_culling=False
tex=next(n for n in nodes if n.type=='TEX_IMAGE')
assert tex.image.packed_file and tex.image.size[:]==(2048,2048)
nodes.active=tex
scene.render.fps = FPS
scene.frame_start=1
scene.frame_end=WORK+1

mesh=coat.data
v=np.array([p.co[:] for p in mesh.vertices])
edges=np.array([e.vertices[:] for e in mesh.edges])
assert len(v)==11184
arm=bpy.data.objects.new('Raccoon',bpy.data.armatures.new('Raccoon_Skeleton'))
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
joints=arm.data.edit_bones

def bone(name,a,b,parent=None):
    j=joints.new(name)
    j.head=a
    j.tail=b
    if parent:
        j.parent=joints[parent]
        j.use_connect=(j.parent.tail-j.head).length<1e-6
    j.align_roll(Z if abs((j.tail-j.head).normalized().z)<.9 else Y)
    return b

bone('Root',(0,0,0),(0,0,.098))
joints['Root'].use_deform=False
p=bone('Pelvis',(0,0,.257),(0,0,.342),'Root')
p=bone('Spine',p,(0,0,.431),'Pelvis')
p=bone('Chest',p,(0,0,.552),'Spine')
p=bone('Neck',p,(0,-.024,.603),'Chest')
bone('Head',p,(0,-.037,.831),'Neck')
bone('Pouch',(.108,-.09,.357),(.11,-.114,.276),'Pelvis')
tail_pts=[(.02,.081,.259),(.071,.165,.228),(.139,.257,.217),
          (.217,.352,.208),(.299,.442,.227),(.359,.534,.278)]
for i in range(5):
    bone(f'Tail{i+1}',tail_pts[i],tail_pts[i+1],f'Tail{i}' if i else 'Pelvis')
for s,side in SIDES:
    bone('Ear'+side,(s*.114,-.008,.802),(s*.149,-.005,.906),'Head')
    p=bone('Thigh'+side,(s*.086,0,.249),(s*.093,-.023,.143),'Pelvis')
    p=bone('Shin'+side,p,(s*.095,.003,.066),'Thigh'+side)
    bone('Foot'+side,p,(s*.107,-.093,.022),'Shin'+side)
    p=bone('Clavicle'+side,(s*.027,.001,.527),(s*.132,0,.535),'Chest')
    p=bone('UpperArm'+side,p,(s*.252,0,.535),'Clavicle'+side)
    # The elbow bisector keeps the fur volume through a deep fold.
    bone('Elbow'+side,p,(s*.284,0,.535),'UpperArm'+side)
    p=bone('Forearm'+side,p,(s*.375,0,.535),'UpperArm'+side)
    p=bone('Palm'+side,p,(s*.435,0,.541),'Forearm'+side)
    bone('Digits'+side,p,(s*.498,0,.548),'Palm'+side)
    bone('Thumb'+side,(s*.396,-.032,.533),(s*.439,-.082,.519),'Palm'+side)
bpy.ops.object.mode_set(mode='OBJECT')
bones=arm.pose.bones

def ramp(a,b,u):
    k=np.clip((u-a)/(b-a),0,1)
    return k*k*(3-2*k)

def bind():
    """Use graduated anatomical regions, then regularise the shoulder seams
    along mesh edges. Do not diffuse across the gap between cheeks and arms."""
    x,y,z=v.T
    d=np.abs(x)
    names=[b.name for b in bones if b.name!='Root']
    w=np.zeros((len(v),len(names)))
    def put(name,weight):
        w[:,names.index(name)]=weight
    tail=ramp(.078,.141,y)*ramp(.412,.353,z)
    # Project the bushy taper onto the actual diagonal of the tail.
    path=.58*x+.815*y
    tip=tail
    for i in range(1,5):
        cx,cy,_=tail_pts[i]
        level=.58*cx+.815*cy
        right=tail*ramp(level-.083,level+.083,path)
        put(f'Tail{i}',tip-right)
        tip=right
    put('Tail5',tip)
    trunk=1-tail
    bag=trunk*ramp(.035,.081,x)*ramp(-.077,-.116,y)*ramp(.387,.342,z)*ramp(.226,.270,z)
    put('Pouch',bag)
    trunk-=bag
    legmask=trunk*ramp(.302,.174,z)*ramp(.003,.063,d)
    legmask=np.maximum(legmask,trunk*ramp(.178,.143,z))
    trunk-=legmask
    arms=ramp(.099,.170,d)*ramp(.440,.484,z)*ramp(.604,.58,z)
    clav=trunk*(1-arms)*ramp(.042,.130,d)*ramp(.439,.517,z)*ramp(.606,.568,z)
    trunk=trunk-arms-clav
    neck=trunk*ramp(.521,.587,z)
    head=neck*ramp(.554,.622,z)
    # The muzzle hangs below the ears, in front of the high collar.
    underchin=trunk*ramp(-.100,-.156,y)*ramp(.56,.58,z)
    neck=np.maximum(neck,underchin)
    head=np.maximum(head,underchin)
    ear=head*ramp(.778,.868,z)*ramp(.073,.114,d)*ramp(.092,.04,np.abs(y))
    put('Head',head-ear)
    put('Neck',neck-head)
    trunk-=neck
    back=trunk*ramp(.303,.400,z)
    upper=back*ramp(.37,.491,z)
    put('Pelvis',trunk-back)
    put('Spine',back-upper)
    put('Chest',upper)
    for s,side in SIDES:
        mask=(x>=0)==(s==1)
        put('Ear'+side,mask*ear)
        foot=legmask*ramp(.097,.049,z)
        thigh=legmask*ramp(.109,.18,z)
        put('Foot'+side,mask*foot)
        put('Shin'+side,mask*(legmask-foot-thigh))
        put('Thigh'+side,mask*thigh)
        put('Clavicle'+side,mask*clav)
        armseg=arms*mask
        elbow=armseg*ramp(.192,.276,d)
        fore=armseg*ramp(.230,.320,d)
        wrist=armseg*ramp(.333,.393,d)
        thumb=wrist*ramp(-.040,-.065,y)*ramp(.465,.436,d)
        fingers=(wrist-thumb)*ramp(.414,.463,d)
        put('UpperArm'+side,armseg-elbow)
        put('Elbow'+side,elbow-fore)
        put('Forearm'+side,fore-wrist)
        put('Palm'+side,wrist-thumb-fingers)
        put('Digits'+side,fingers)
        put('Thumb'+side,thumb)
    assert w.min()>-1e-6 and np.abs(w.sum(1)-1).max()<1e-6
    a,b=np.concatenate([edges,edges[:,::-1]]).T
    coupling=1/(np.einsum('ij,ij->i',v[a]-v[b],v[a]-v[b])+.00002)
    count=np.maximum(np.bincount(a,weights=coupling,minlength=len(v)),1)
    influence=np.where((z>.446)&(z<.622)&(d>.065)&(d<.195),.58,.056)
    influence[(z<.065)|(z>.666)|(d>.338)| (y>.16)]=0
    for _ in range(10):
        avg=np.zeros_like(w)
        np.add.at(avg,a,w[b]*coupling[:,None])
        w+=(avg/count[:,None]-w)*influence[:,None]
    inds=np.argsort(w,axis=1)[:,-4:]
    sparse=np.zeros_like(w)
    np.put_along_axis(sparse, inds, np.take_along_axis(w, inds, axis=1), axis=1)
    sparse[sparse<.002]=0
    sparse/=sparse.sum(axis=1,keepdims=True)
    for name,weights in zip(names,sparse.T):
        group=coat.vertex_groups.new(name=name)
        for idx in np.where(weights>0)[0]:
            group.add([int(idx)],float(weights[idx]),'REPLACE')
    coat.parent=arm
    coat.modifiers.new('Skin','ARMATURE').object=arm
    assert all(1<=len(p.groups)<=4 and abs(sum(g.weight for g in p.groups)-1)<1e-5 for p in mesh.vertices)
    return names,sparse
names,weights=bind()

# Evaluate the FK chain in armature space, then key local rotations. This
# makes it possible to keep soles horizontal and point the eyes at the work.
pivot={b.name:b.bone.head_local.copy() for b in bones}
axis={b.name:b.bone.matrix_local.to_quaternion() for b in bones}
pose={}

def q(x=0,y=0,z=0):
    return Quaternion(Z,radians(z))@Quaternion(Y,radians(y))@Quaternion(X,radians(x))

def start(name):
    parent=bones[name].parent
    if parent is None:
        return pivot[name]
    pos,orient=pose[parent.name]
    return pos+orient@(pivot[name]-pivot[parent.name])

def aim(name,orientation,shift=ZERO):
    pos=start(name)+shift
    pose[name]=(pos,orientation)
    bone=bones[name]
    rot=pose[bone.parent.name][1] if bone.parent else Quaternion()
    turn=axis[name].inverted()@rot.inverted()@orientation@axis[name]
    if turn.dot(bone.rotation_quaternion)<0:
        turn.negate()
    bone.rotation_quaternion=turn.normalized()
    if name=='Pelvis':
        bone.location=axis[name].inverted()@shift

def solve(u,l,d,goal,pole):
    """Two links, one fixed end point and a continuous bend direction."""
    base=start(u)
    delta=goal-base
    ref1=pivot[l]-pivot[u]
    ref2=pivot[d]-pivot[l]
    a,b=ref1.length,ref2.length
    k=min(a+b-.00018,max(abs(a-b)+.00018,delta.length))
    line=delta.normalized()
    across=(pole-pole.dot(line)*line).normalized()
    h=(k*k+a*a-b*b)/(2*k)
    first=line*h+across*sqrt(max(0,a*a-h*h))
    second=line*k-first
    return ref1.rotation_difference(first),ref2.rotation_difference(second),first,second

def curve(t,keys):
    """Shape-preserving cubic Hermite interpolation of the animator's poses."""
    table=np.array(keys,dtype=float)
    fr=table[:,0]
    if t<=fr[0]:return table[0,1:]
    if t>=fr[-1]:return table[-1,1:]
    i=np.searchsorted(fr,t,side='right')-1
    dt=np.diff(fr)
    p=table[:,1:]
    m=np.diff(p,axis=0)/dt[:,None]
    slopes=np.zeros_like(p)
    same=(m[:-1]*m[1:])>0
    slopes[1:-1][same]=(2*m[:-1]*m[1:])[same]/(m[:-1]+m[1:])[same]
    u=(t-fr[i])/dt[i]
    return ((1-u)**2*((1+2*u)*p[i]+u*dt[i]*slopes[i])
             +u*u*((3-2*u)*p[i+1]-(1-u)*dt[i]*slopes[i+1]))

# Frame relative to claw contact, wrist X out, reach, height, palm azimuth,
# palm elevation, roll, flexion of the fingers, elbow pole elevation.
ARM=[
    (-26,.220,.107,.341,107,-52,-58,16,-.32),
    (-20,.250,.065,.361, 93,-34,-52,24,-.38),
    (-14,.304,.018,.484, 82, 20,-42,38,-.44),
    ( -9,.302,.068,.604, 84, 45,-31,34,-.45),
    ( -6,.247,.158,.631, 90, 54,-24,20,-.50),
    ( -3,.166,.245,.610, 97, 45,-11,18,-.64),
    (  0,.099,.311,.561,103, 35, -4,24,-.77),
    (  5,.063,.292,.480,106, 18, -2,36,-.50),
    ( 10,.013,.292,.396,109,  2, -7,41,-.03),
    ( 15,.047,.233,.336,109,-27,-25,44, .17),
    ( 21,.199,.148,.324,102,-51,-42,29,-.06),
    ( 28,.230,.080,.347,101,-46,-58,21,-.27),
    ( 37,.220,.107,.341,107,-52,-58,16,-.32)
]

# Use the deformed fingertip envelope, rather than the palm joint, to place
# a raking stroke on the curved bark. Each digit may curl during the stroke.
fingers={}
for s,side in SIDES:
    indices=[names.index(part+side) for part in ('Palm','Digits','Thumb')]
    mask=(s*v[:,0]>.405)&(v[:,2]>.48)&(v[:,2]<.59)
    fingers[side]=(v[mask],weights[mask][:,indices])

def touch_depth(side,wx,palm,digits,thumb):
    pts,w=fingers[side]
    rel=np.zeros_like(pts)
    wrist=pivot['Palm'+side]
    for i,(n,rot) in enumerate(zip(('Palm','Digits','Thumb'),(palm,digits,thumb))):
        joint=pivot[n+side]
        rel+=w[:,i,None]*((pts-np.array(joint))@np.array(rot.to_matrix()).T
                           +np.array(palm@(joint-wrist)))
    xs=rel[:,0]+wx
    bark=RADIUS-np.sqrt(np.maximum(0,RADIUS*RADIUS-xs**2))
    # Allow a 2 mm claw bite into the bark.
    return TREE+np.min(bark+rel[:,1])+.002

def paw(s,side,t,strike,w,counter):
    wx,reach,z,az,elev,roll,curl,pole=curve(t,ARM)
    weight=strike
    # Let the free paw swing back past the tool pouch with the weight shift.
    wx+=.034*counter
    reach-=.023*counter
    z+=.011*counter
    wx=s*(wx+.007*sin(w+.6*s)*(1-weight))
    reach+=(1-weight)*.008*sin(w-.4*s)
    z+=(1-weight)*(.004*sin(w-.7)+s*.002)
    palm=q(z=-az*s)@q(y=-elev*s)@q(x=roll)
    digits=palm@q(y=s*curl)
    thumb=palm@q(x=10+curl*.25,z=s*4)
    if -5<t<16:
        adhere=ramp(-2,0,t)*ramp(16,10,t)
        target=touch_depth(side,wx,palm,digits,thumb)
        reach=reach*(1-adhere)+adhere*target
    u,l,h='UpperArm'+side,'Forearm'+side,'Palm'+side
    a,_,first,second=solve(u,l,h,Vector((wx,-reach,z)),Vector((s,.04+.29*(1-weight),pole)))
    # The elbow follows a hinge. Spread the twist along the forearm toward
    # the wrist without taking any of the gripping curl out of the hand.
    hinge=first.rotation_difference(second)@a
    twist=(palm.inverted()@hinge).to_swing_twist('X')[1]
    b=hinge@q(x=-.68*degrees(twist))
    aim(u,a)
    aim(l,b)
    aim('Elbow'+side,a.slerp(b,.50))
    aim(h,palm)
    aim('Digits'+side,digits)
    aim('Thumb'+side,thumb)

# Hip shift (mm), drop, turn, thorax pitch, shoulder line, gaze pitch,
# lateral lean and a follow-through beat. Adjacent strokes overlap.
BODY=[
    (0,  0,  0, 6, 0,  3,  2,  3, 0),
    (8,  7,  3,11, 3,  1, 10,  4, 2),
    (17,12, -4,19, 7, -3, 23, -3, 5),
    (22,10,  2,10, 4,  1, 13, -5, 4),
    (28, 1, 15, 7,-4,  9,-13, -1,-1),
    (33,-7, 23,17,-8, 14,-24,  8,-4),
    (39,-12,20,27,-9, 19,-25, 14,-6),
    (46,-11, 5,20,-7, 10,-16, 10,-3),
    (55,-14,-5,16,-7, -3,-23, -3,-5),
    (61,-11, 1, 9,-5,  0,-14, -5,-4),
    (67,-1,16, 7, 4, 10, 14,  0, 1),
    (72, 7,23,18, 8, 15, 24,  8, 4),
    (78,12,19,28, 9, 20, 25, 15, 6),
    (85,11, 6,20, 7, 11, 14, 10, 3),
    (94, 4,-2, 9, 3,  0, -3,  1,-1),
    (100,0, 1, 7,-1,  1,  0,  2, 0),
    (108,0, 0, 6, 0,  3,  2,  3, 0)
]

def animate(f,work):
    w=2*pi*f/(WORK if work else IDLE)
    breath=sin(w)
    if work:
        dx,reach,drop,yaw,pitch,thorax,gaze,lean=curve(f,BODY)
        bend=sin(w*2)
        look=1.4*sin(w*2)-(thorax-2)*.13
    else:
        dx,reach,drop,yaw,pitch,thorax,gaze,lean=curve(0,BODY)
        dx+=5*sin(w)
        pitch+=1.3*sin(w)
        drop+=2*sin(w)
        thorax+=2.8*sin(w)
        gaze+=2.3*sin(w*2)
        lean+=1.1*sin(w)
        look=6.5*sin(w)+2.5*sin(3*w)
        bend=sin(w)
    aim('Root',Quaternion())
    hips=q((pitch-3)*.22,lean*.22,yaw)
    chest=q(pitch,lean,thorax)
    head=q(gaze,lean*.48-2*sin(w),look)
    aim('Pelvis',hips,Vector((dx,-reach,-drop))*.001)
    aim('Spine',hips.slerp(chest,.56))
    aim('Chest',chest)
    aim('Neck',chest.slerp(head,.62))
    aim('Head',head)
    aim('Pouch',hips@q(-4*bend,2*breath,2*bend))
    for i in range(5):
        k=i+1
        phase=2*w if work else w
        sway=(10 if work else 14)*(.5+.13*k)*(sin(phase-i*.39)+sin(i*.39)*cos(phase*2))
        flick=sin(2*phase-.56*i)+sin(.56*i)*cos(phase)
        aim('Tail'+str(k),q(4+flick*(1+.46*k)+drop*.1,0,sway-yaw*.39))
    for s,side in SIDES:
        u,l,h='Thigh'+side,'Shin'+side,'Foot'+side
        a,b,_,_=solve(u,l,h,pivot[h],Vector((s*.32,-1,0)))
        aim(u,a)
        aim(l,b)
        aim(h,Quaternion())
        ear_t=(f-(27 if s>0 else 66)) if work else (f-(46 if s>0 else 113))
        twitch=curve(ear_t,[(-8,0),(0,-11),(5,4),(13,0)])[0]
        aim('Ear'+side,head@q(twitch-1.9*bend,s*1.5*breath,s*twitch*.32))
        rel=(f-(HITS[0] if s>0 else HITS[1])) if work else -28
        attack=ramp(-26,-13,rel)*ramp(37,20,rel)
        lift=curve(rel,[(-26,-11),(-12,7),(-6,12),(0,4),(10,-8),(18,-14),(32,-11)])[0]
        sweep=curve(rel,[(-26,4),(-14,-6),(-6,10),(0,19),(7,23),(14,13),(30,4)])[0]
        aim('Clavicle'+side,chest@q(y=-s*lift,z=-s*sweep))
        other=(f-(HITS[1] if s>0 else HITS[0])) if work else -40
        counter=ramp(-10,6,other)*ramp(21,9,other)
        paw(s,side,rel,attack,w,counter)

def key_clip(name,duration):
    act=bpy.data.actions.new(name)
    act.use_fake_user=True
    arm.animation_data.action=act
    for i in range(duration+1):
        animate(i,name=='Work')
        for b in bones:
            b.keyframe_insert(data_path='rotation_quaternion',frame=i+1,group=b.name)
            if b.name=='Pelvis':
                b.keyframe_insert(data_path='location',frame=i+1,group=b.name)
    arm.animation_data.action=None
    return act

arm.animation_data_create()
idle=key_clip('Idle',IDLE)
work=key_clip('Work',WORK)
arm.animation_data.action=work
scene.frame_set(1)
arm.data.display_type='STICK'
arm.show_in_front=False
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        sp=area.spaces.active
        sp.shading.type='SOLID'
        sp.shading.light='STUDIO'
        sp.shading.studio_light='paint.sl'
        sp.shading.color_type='TEXTURE'
        sp.shading.show_specular_highlight=False
        sp.shading.show_object_outline=False
        sp.overlay.show_floor=False
        sp.overlay.show_cursor=False
        sp.region_3d.view_distance=1.53
        sp.region_3d.view_location=Vector((0,.01,.444))
        sp.region_3d.view_rotation=Vector((-.64,1,-.17)).to_track_quat('-Z','Y')
for i,h in enumerate(HITS):
    scene.timeline_markers.new(('Left' if i==0 else 'Right')+' · contact',frame=h+1)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(MASTER),compress=True,relative_remap=False)
bpy.ops.export_scene.gltf(filepath=str(OUTPUT),export_format='GLB',
                         export_yup=True,export_animations=True,export_skins=True,
                         export_animation_mode='ACTIONS',export_force_sampling=True,
                         export_optimize_animation_size=True,export_optimize_animation_keep_anim_armature=False,
                         export_anim_slide_to_zero=True,export_frame_range=False,export_leaf_bone=False,
                         export_def_bones=False,export_influence_nb=4,export_all_influences=False)

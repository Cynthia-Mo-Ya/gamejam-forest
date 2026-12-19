"""Run with Blender 5.2 in background mode. See README.md."""
from pathlib import Path
import sys, importlib, math
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import bpy
import kit
from mathutils import Vector
from math import sin,cos,radians
ROOT=HERE.parents[1]
TEMP=ROOT/'.work/vehicles'
TEMP.mkdir(exist_ok=True,parents=True)
OUT=ROOT/'assets/vehicles'
SOURCE=ROOT/'scene/vehicles'
PICTURES=ROOT/'design/载具模型'
NAMES={'board':'01-滑板','scooter':'02-电动车','trike':'03-三轮车','truck':'04-小卡车','semirig':'05-半挂'}
def frame(objects):
    bpy.context.view_layer.update()
    return [o.matrix_world@v.co for o in objects if o.type=='MESH' for v in o.data.vertices]

def studio(points,view,quick):
    sc=bpy.context.scene
    sc.render.engine='CYCLES'
    sc.cycles.samples=5 if quick else 24
    sc.cycles.use_denoising=True
    sc.cycles.max_bounces=3
    sc.cycles.diffuse_bounces=2
    sc.cycles.use_adaptive_sampling=True
    sc.render.resolution_x=840 if quick else 1536
    sc.render.resolution_y=560 if quick else 1024
    sc.render.resolution_percentage=100
    sc.view_settings.view_transform='Standard'
    sc.world=bpy.data.worlds.new('Overcast sky')
    sc.world.color=(.51,.53,.58)
    az,el=map(radians,view)
    d=Vector((sin(az)*cos(el),cos(az)*cos(el),sin(el)))
    q=(-d).to_track_quat('-Z','Y')
    local=[q.inverted()@p for p in points]
    mx=Vector([max(p[i] for p in local) for i in range(3)])
    mn=Vector([min(p[i] for p in local) for i in range(3)])
    center=q@((mx+mn)*.5)
    span=max(mx.x-mn.x,(mx.y-mn.y)*1.5)/.932
    cam=bpy.data.cameras.new('Reference camera')
    cam.type='ORTHO';cam.ortho_scale=span
    cam.clip_start=.001;cam.clip_end=span*50
    co=bpy.data.objects.new('Reference camera',cam)
    bpy.context.collection.objects.link(co)
    co.location=center+d*(3*span)
    co.rotation_euler=q.to_euler()
    sc.camera=co
    for nm,loc,energy,size,tint in [
        ('Softbox',(1.2,1.15,1.9),64,1.38,(1,.94,.89)),
        ('Fill',(-1.1,.7,1),13,1.4,(.86,.91,1)),
        ('Edge',(-.1,-1.25,1.35),33,1.15,(1,.97,.95))]:
        light=bpy.data.lights.new(nm,'AREA')
        light.energy=energy*span*span
        light.shape='DISK';light.size=size*span
        light.color=tint
        ob=bpy.data.objects.new(nm,light);bpy.context.collection.objects.link(ob)
        ob.location=center+Vector(loc)*span
        ob.rotation_euler=(center-ob.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.mesh.primitive_plane_add(size=span*200,location=(0,0,-.0006))
    floor=bpy.context.object;floor.name='Backdrop'
    background=kit.mat('aca3a0')
    bs=next(n for n in background.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bs.inputs['Emission Color'].default_value=(1,.89,.875,1)
    bs.inputs['Emission Strength'].default_value=.175
    floor.data.materials.append(background)
    sc.render.image_settings.file_format='PNG'
    sc.render.image_settings.color_mode='RGB'

def main(args):
    name=args[0]
    test='--test' in args
    mod=importlib.import_module(name)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit.ROOT=kit.group(name.capitalize())
    mod.build()
    model=list(bpy.context.scene.objects)
    points=frame(model)
    if not test:
        for p in [OUT,SOURCE,PICTURES]:p.mkdir(exist_ok=True)
        from glb import export
        export(kit.ROOT,OUT/(name+'.glb'))
    cam=getattr(mod,'camera',(0,18))
    if '--view' in args:
        k=args.index('--view')
        cam=(float(args[k+1]),float(args[k+2]))
    studio(points,cam,test)
    scene=bpy.context.scene
    scene.render.filepath=str(TEMP/(name+'.png') if test else PICTURES/(NAMES[name]+'.png'))
    if not test:
        # Keep the editable model separate from the optional render set.
        body=bpy.data.collections.new('01  '+NAMES[name])
        stage=bpy.data.collections.new('02  Studio')
        scene.collection.children.link(body)
        scene.collection.children.link(stage)
        for ob in list(scene.objects):
            for old in list(ob.users_collection):old.objects.unlink(ob)
            dst=body if ob in model else stage
            dst.objects.link(ob)
            ob.select_set(False)
        stage.hide_select=True
        bpy.context.view_layer.update()
        bpy.context.view_layer.objects.active=kit.ROOT
        kit.ROOT.select_set(True)
        bpy.context.preferences.filepaths.save_version=0
        for area in bpy.context.screen.areas:
            if area.type=='VIEW_3D':
                v=area.spaces.active
                v.overlay.show_overlays=False
                v.shading.color_type='MATERIAL'
                v.region_3d.view_perspective='CAMERA'
        scene.render.filepath='//../../design/载具模型/'+NAMES[name]+'.png'
        bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/(name+'.blend')),compress=True,relative_remap=False)
        scene.render.filepath=str(PICTURES/(NAMES[name]+'.png'))
    bpy.ops.render.render(write_still=True)

if __name__=='__main__':main(sys.argv[sys.argv.index('--')+1:])

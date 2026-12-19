"""Run on valley.blend. Example: blender -b scene/valley.blend -P scene/src/render.py -- 1440 12 Overview Hive"""
import bpy,sys
from pathlib import Path
from mathutils import Vector
from math import pi
args=sys.argv[sys.argv.index('--')+1:]
w,n=int(args[0]),int(args[1])
scene=bpy.context.scene
sys.path.insert(0,str(Path(__file__).resolve().parent))
import run_preview
figures=run_preview.setup() if 'Chase' in args else []
pref=bpy.context.preferences.addons['cycles'].preferences
try:
    pref.compute_device_type='OPTIX'
    pref.refresh_devices()
    if any(d.type=='OPTIX' for d in pref.devices):
        for d in pref.devices:d.use=(d.type=='OPTIX')
        scene.cycles.device='GPU'
except Exception:
    scene.cycles.device='CPU'
scene.render.resolution_x=w
scene.render.resolution_y=round(w*.625)
scene.cycles.samples=n
scene.render.image_settings.file_format='PNG'
scene.render.use_persistent_data=True
scene.render.resolution_percentage=100
def haze():
    """Subtle camera-distance haze in the perspective previews only."""
    nt=bpy.data.materials['Valley_Painted'].node_tree
    bs=next(v for v in nt.nodes if v.type=='BSDF_PRINCIPLED')
    out=next(v for v in nt.nodes if v.type=='OUTPUT_MATERIAL')
    ray=nt.nodes.new('ShaderNodeCameraData')
    depth=nt.nodes.new('ShaderNodeMapRange')
    depth.inputs[1].default_value=6
    depth.inputs[2].default_value=124
    depth.inputs[4].default_value=.65
    nt.links.new(ray.outputs[1],depth.inputs[0])
    # View Z Depth, positive for visible geometry.
    fog=nt.nodes.new('ShaderNodeEmission')
    fog.inputs[0].default_value=(.55,.76,.89,1)
    mix=nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(depth.outputs[0],mix.inputs[0])
    nt.links.new(bs.outputs[0],mix.inputs[1])
    nt.links.new(fog.outputs[0],mix.inputs[2])
    nt.links.new(mix.outputs[0],out.inputs[0])
    return depth
fog=haze()
bear=bpy.data.objects['Animal_Ranger1']
old=bear.location.copy()
out=Path(__file__).resolve().parents[1]/'previews' if w>=1200 else Path(__file__).resolve().parents[2]/'.work'
for cam in args[2:]:
    scene.camera=bpy.data.objects[cam]
    for ob in figures:ob.hide_render=cam!='Chase'
    fog.inputs[4].default_value=0 if cam in ('Overview','Rangers') else (.14 if cam in ('Home','Plaza') else .40)
    bear.location=Vector((-13,-1,.256)) if cam=='Chase' else old
    scene.render.filepath=str(out/(cam+'.png'))
    bpy.ops.render.render(write_still=True)
    print('Done',cam,flush=True)

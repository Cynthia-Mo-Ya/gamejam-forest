"""Run in an isolated Blender --background --factory-startup process."""
import sys, json, math, os
from pathlib import Path
import bpy
from mathutils import Vector
DIR=Path(__file__).resolve().parent
ROOT=DIR.parent
sys.path.insert(0,str(DIR))
import land, woods, village, animals, vehicles, cable_plan
from meshkit import Model,world

def camera(name,p,target,lens=30,ortho=None):
    cam=bpy.data.cameras.new(name)
    ob=bpy.data.objects.new(name,cam)
    cameras.objects.link(ob)
    ob.location=world(p)
    ob.rotation_euler=(world(target)-ob.location).to_track_quat('-Z','Y').to_euler()
    cam.lens=lens
    cam.clip_start=.04
    cam.clip_end=1200
    if ortho:
        cam.type='ORTHO'
        cam.ortho_scale=ortho
    return ob

def lights(sc):
    sc.world=bpy.data.worlds.new('Daylight')
    sc.world.use_nodes=True
    tree=sc.world.node_tree
    bg=next(v for v in tree.nodes if v.type=='BACKGROUND')
    bg.inputs[0].default_value=(.58,.76,1.0,1)
    bg.inputs[1].default_value=.60
    sun=bpy.data.lights.new('WarmSun','SUN')
    sun.energy=3.75
    sun.angle=math.radians(5)
    sun.color=(1.0,.816,.615)
    ob=bpy.data.objects.new('WarmSun',sun)
    cameras.objects.link(ob)
    ob.location=(30,-90,106)
    ob.rotation_euler=Vector((.83,.51,-.81)).to_track_quat('-Z','Y').to_euler()
    sc.view_settings.view_transform='AgX'
    sc.view_settings.look='AgX - Medium High Contrast'
    sc.view_settings.exposure=.14
    sc.render.engine='CYCLES'
    sc.cycles.samples=12
    sc.cycles.use_denoising=True
    sc.cycles.max_bounces=3
    sc.cycles.diffuse_bounces=2
    sc.render.resolution_x=1600
    sc.render.resolution_y=1000
    sc.render.resolution_percentage=100

def attach(ob,parent):
    matrix=ob.matrix_world.copy()
    ob.parent=parent
    ob.matrix_world=matrix

def assemble():
    global cameras
    if not bpy.app.background or bpy.data.filepath:
        raise RuntimeError('Run in a clean background instance with --factory-startup.')
    data=json.loads((ROOT.parent/'design/layout.json').read_text(encoding='utf8'))
    assert len(data['trees'])==513
    b=data['buildings_minxy_maxxy']
    assert 'prize' in b
    sc=bpy.context.scene
    bpy.context.preferences.filepaths.save_version=0
    sc.name='Timber Valley'
    sc.unit_settings.system='METRIC'
    for ob in list(sc.objects):bpy.data.objects.remove(ob,do_unlink=True)
    for col in list(sc.collection.children):bpy.data.collections.remove(col)
    m=Model(land.ground)
    m.section('01 Valley')
    land.terrain(m,data)
    m.section('02 Bridges and access')
    land.roads(m,data)
    # Static Blender layout reference only; the live ride is authored in JS.
    cable_plan.build(data,land.ground)
    m.section('03 Buildings')
    village.build(m,data)
    import streets, meadow
    streets.build(m,data)
    woods.grow(m,data)
    if 'FT' not in data['edges']:
        woods.ridges(m)
        woods.landmarks(m)
    m.section('08 Team and guardians')
    animals.build_bears(m,data)
    animals.build_pets(m)
    m.section('09 Transport')
    vehicles.build(m,data)
    if 'FT' not in data['edges']:
        m.section('11 Meadow')
        meadow.build(m,data)
    m.flush()
    print('GEOMETRY',m.tri,len(m.groups),flush=True)
    for k in ('Animal_Dog','Animal_Beaver'):
        m.groups[k].rotation_euler.z=math.pi
    bpy.context.view_layer.update()
    for typ in ['RedLoaded','TealHalf','HandCart']:
        parent=m.groups.get('Vehicle_'+typ+'_body')
        if parent is None:
            continue
        for name,ob in m.groups.items():
            if name.startswith(('Vehicle_'+typ+'_','Cargo_'+typ+'_')) and ob!=parent:
                attach(ob,parent)
    markers=bpy.data.collections.new('12 Anchors')
    sc.collection.children.link(markers)
    for key,v in data['nodes'].items():
        ob=bpy.data.objects.new('POI_'+key,None)
        x,y=v['x'],v['y']
        ob.location=world((x,y,land.ground(x,y) if key not in 'UMS' else .11))
        ob['label']=v['name']
        ob.empty_display_size=.42
        markers.objects.link(ob)
    for i,event in enumerate(data.get('encounters',[])):
        x,y=event['x'],event['y']
        ob=bpy.data.objects.new('Encounter_%02d_%s'%(i+1,event['kind']),None)
        ob.location=world((x,y,land.ground(x,y)))
        ob.empty_display_type='SPHERE'
        ob.empty_display_size=.44
        markers.objects.link(ob)
    for i,(x,y) in enumerate(data['interior_spawn_slots']):
        ob=bpy.data.objects.new('Spawn_'+str(i+1),None)
        ob.location=world((x,y,.31))
        ob.empty_display_size=.32
        markers.objects.link(ob)
    cameras=bpy.data.collections.new('13 Cameras')
    sc.collection.children.link(cameras)
    lights(sc)
    # Keep authoring cameras useful when the chase extension widens the east side.
    width=float(data.get('width',192)); height=float(data.get('height',128))
    town=data['nodes'].get('T',{'x':154,'y':72})
    sc.camera=camera('Overview',(width*.53,width*1.24,237),(width*.5,height*.5,0),ortho=width+23)
    camera('Plaza',(139,105,27),(165,68,2),35)
    camera('Home',(49,116,13),(22,95,2.4),39)
    camera('TimberRun',(59,99.5,3.6),(88,99,1.75),27)
    camera('Eye',(town['x'],town['y'],1.77),(town['x']+3,town['y']-17,2.65),22)
    camera('Chase',(89,79,13),(83,68,1.1),32)
    camera('Crossing',(113,54,4.6),(137,50,1.15),35)
    camera('Load',(99,106,3.88),(111,100.2,1),36)
    camera('Forest',(47,73,land.ground(47,73)+1.67),(60,60,land.ground(60,60)+2.38),23)
    camera('Cub',(57,43,land.ground(57,43)+1.72),(55.9,35.9,land.ground(55.9,35.9)+1.67),33)
    if 'FT' in data['edges']:
        f=data['nodes']['F']; t=data['nodes']['T']; one=data['nodes']['1']
        camera('MountainRun',(f['x']-10,f['y']+10,land.ground(f['x']-10,f['y']+10)+4),
               (one['x'],one['y'],land.ground(one['x'],one['y'])+3),31)
        camera('MountainTown',(t['x']-14,t['y']+16,land.ground(t['x']-14,t['y']+16)+8),
               (t['x'],t['y'],land.ground(t['x'],t['y'])+2),29)
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            sp=area.spaces.active
            sp.region_3d.view_distance=360
            sp.region_3d.view_location=(160,-56,22)
            sp.region_3d.view_rotation=sc.camera.rotation_euler.to_quaternion()
            sp.region_3d.view_perspective='ORTHO'
            sp.shading.type='SOLID'
            sp.shading.color_type='VERTEX'
            sp.shading.show_shadows=True
            sp.shading.show_cavity=True
            sp.shading.cavity_type='WORLD'
            sp.overlay.show_overlays=False
            sp.clip_end=2000
    sc['time_of_day']='Day'
    sc['size_m']=f'{int(width)} x {int(height)}'
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'valley.blend'),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(ROOT/'valley.glb'),export_format='GLB',
        export_materials='EXPORT', export_animations=False,export_extras=True,
        export_cameras=False,export_lights=False,export_yup=True,export_apply=True)
    print('SCENE_OK', (ROOT/'valley.glb').stat().st_size,'bytes',flush=True)
    (ROOT/'previews').mkdir(exist_ok=True)
    return sc

if __name__=='__main__':assemble()

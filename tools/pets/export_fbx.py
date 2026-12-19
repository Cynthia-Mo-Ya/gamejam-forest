"""Export the four packed TimberPets rigs, then reimport and compare every frame.

Blender 5.2: blender -b --factory-startup -t 3 --python-exit-code 1 -P tools/pets/export_fbx.py
Optionally append e.g. -- Maodie Naiwa to rebuild only those files.
"""
from pathlib import Path
import sys

import bpy
import numpy as np


BASE = Path(__file__).resolve().parents[2]
RIGS = BASE / "scene/pets/rigged"
OUTPUT = RIGS / "FBX"
STAGE = BASE / ".work/pets-anim/fbx"
PETS = ("Woodpecker", "Maodie", "Raccoon", "Naiwa")
TAKES = ("Idle", "Work")


def rig_objects():
    objects = bpy.context.scene.objects
    rig, = [obj for obj in objects if obj.type == 'ARMATURE']
    meshes = sorted((obj for obj in objects if obj.type == 'MESH'), key=lambda obj: obj.name)
    assert meshes
    for obj in meshes:
        assert any(mod.type == 'ARMATURE' and mod.object == rig for mod in obj.modifiers)
        if any(n.type == 'TEX_IMAGE' for m in obj.data.materials for n in m.node_tree.nodes):
            assert obj.data.uv_layers.active
    return rig, meshes


def sample_vertices(meshes):
    # Evaluate the skinned vertices in world coordinates, including the frog's
    # separate eyes. FBX bone tips and local coordinate bases can differ.
    dg = bpy.context.evaluated_depsgraph_get()
    parts = []
    for obj in meshes:
        evaluated = obj.evaluated_get(dg)
        verts = evaluated.data.vertices
        co = np.empty((len(verts), 3), dtype=np.float32)
        verts.foreach_get("co", co.ravel())
        mat = np.array(evaluated.matrix_world, dtype=np.float32)
        parts.append(co @ mat[:3, :3].T + mat[:3, 3])
    return np.concatenate(parts)


def capture():
    scene = bpy.context.scene
    rig, meshes = rig_objects()
    assert scene.render.fps == 60 and scene.render.fps_base == 1
    topology = [(obj.name, len(obj.data.vertices), len(obj.data.polygons),
                 tuple(m.name for m in obj.data.materials)) for obj in meshes]
    bones = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}
    # Blender's Python FBX importer adds an object prefix to action names.
    clips = {action.name.split('|')[-1]: action for action in bpy.data.actions}
    assert set(clips) == set(TAKES) and len(bpy.data.actions) == len(TAKES)
    rig.data.pose_position = 'REST'
    scene.frame_set(1)
    poses = {'rest': sample_vertices(meshes)}
    rig.data.pose_position = 'POSE'
    for take in TAKES:
        action = clips[take]
        start, end = action.frame_range
        assert abs(start-1) < 1.e-3 and abs(end-round(end)) < 1.e-3 and end > start
        rig.animation_data.action = action
        frames = []
        for f in range(1, round(end)+1):
            scene.frame_set(f)
            frames.append(sample_vertices(meshes))
        poses[take] = np.stack(frames)
    return topology, bones, poses


def export(pet):
    bpy.ops.wm.open_mainfile(filepath=str(RIGS / f"{pet}.blend"), load_ui=False)
    rig, meshes = rig_objects()
    source, hierarchy, ref = capture()
    # FBX represents a bone by a single joint. On import Blender infers the
    # length of a single-child root from its child, then auto-connects a
    # collinear pelvis. This locks translation even if Force Connect is off.
    # Tilt only the unused root's tail in memory by ~0.06 degrees, preserving
    # its origin, the pelvis pivot, the entire hierarchy and every mesh.
    if pet in ('Raccoon', 'Naiwa'):
        bpy.context.view_layer.objects.active = rig
        rig.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT')
        root = rig.data.edit_bones['Root']
        root.tail.y += root.length * .001
        bpy.ops.object.mode_set(mode='OBJECT')
    image, = [i for i in bpy.data.images if i.packed_file]
    assert image.size[:] == (2048, 2048)
    png = image.packed_file.data
    assert png.startswith(b'\x89PNG')
    image.filepath_raw = f"//{pet}_BaseColor.png"
    # Named NLA strips keep the FBX takes exactly "Idle" and "Work". Blender
    # prepends the rig name when using Export All Actions. Only touch RAM.
    anim = rig.animation_data
    anim.action = None
    assert not anim.nla_tracks
    for take in TAKES:
        track = anim.nla_tracks.new()
        track.name = take
        strip = track.strips.new(take, 1, bpy.data.actions[take])
        strip.name = take
        strip.extrapolation = 'NOTHING'
    bpy.context.scene.frame_set(1)
    file = STAGE / f"{pet}.fbx"
    status = bpy.ops.export_scene.fbx(
        filepath=str(file), object_types={'ARMATURE', 'MESH'},
        apply_unit_scale=True, apply_scale_options='FBX_SCALE_UNITS',
        axis_forward='-Z', axis_up='Y', use_space_transform=True,
        add_leaf_bones=False, use_armature_deform_only=False,
        use_mesh_modifiers=False, mesh_smooth_type='FACE',
        path_mode='COPY', embed_textures=True, bake_anim=True,
        bake_anim_use_all_bones=True, bake_anim_use_all_actions=False,
        bake_anim_use_nla_strips=True, bake_anim_step=1.0,
        bake_anim_simplify_factor=0, bake_anim_force_startend_keying=True)
    assert status == {'FINISHED'}, status
    data = file.read_bytes()
    assert png in data, f"{pet}: missing or changed embedded PNG"
    assert data.count(b'\x00\x01AnimStack') == 2
    for name in TAKES:
        assert name.encode()+b'\x00\x01AnimStack' in data

    bpy.ops.wm.read_factory_settings(use_empty=True)
    status = bpy.ops.import_scene.fbx(
        filepath=str(file), use_anim=True, anim_offset=1,
        use_image_search=False, ignore_leaf_bones=False)
    assert status == {'FINISHED'}, status
    loaded = [n.image for m in bpy.data.materials if m.node_tree
              for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]
    assert len(loaded) == 1 and loaded[0].size[:] == (2048, 2048)
    topology, bones, actual = capture()
    assert source == topology, (source, topology)
    assert hierarchy == bones, (hierarchy, bones)
    errors = {}
    for key, a in ref.items():
        b = actual[key]
        assert a.shape == b.shape, (pet, key, a.shape, b.shape)
        maxerr = float(np.linalg.norm(a-b, axis=-1).max())
        errors[key] = maxerr
        assert maxerr < 0.0001, (pet, key, maxerr)
    durations = {name: (len(actual[name])-1)/60 for name in TAKES}
    print(f"Verified {pet}: {len(bones)} bones, {len(meshes)} meshes, "
          f"seconds {durations}, peak deviations (m) {errors}", flush=True)
    file.replace(OUTPUT / file.name)


if __name__ == "__main__":
    names = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else PETS
    assert names and all(name in PETS for name in names)
    OUTPUT.mkdir(exist_ok=True, parents=True)
    STAGE.mkdir(exist_ok=True, parents=True)
    for name in names:
        export(name)

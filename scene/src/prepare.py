"""Prepare a raw GLB for the browser build.

Run from Blender, after ``--``:
    blender --background --factory-startup --python-exit-code 1 --python \
      scene/src/prepare.py -- raw.glb output.glb height tris yaw tex_width

The script never edits the input. It bakes imported world transforms into one
mesh, removes tiny disconnected debris, reduces triangle count, normalizes the
asset around the world origin, and exports a self-contained GLB.
"""

import json
import math
import shutil
import sys
import tempfile
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector


def _arguments():
    if '--' not in sys.argv:
        raise ValueError('Expected arguments after --')
    args = sys.argv[sys.argv.index('--') + 1:]
    if len(args) != 6:
        raise ValueError('Usage: prepare.py -- <raw.glb> <output.glb> <height> <tris> <yaw> <tex_width>')
    raw, output, height, tris, yaw, tex_width = args
    raw, output = Path(raw).expanduser().resolve(), Path(output).expanduser().resolve()
    height, tris, yaw, tex_width = float(height), int(tris), float(yaw), int(tex_width)
    if not raw.is_file() or raw.suffix.lower() != '.glb':
        raise ValueError('raw.glb must exist and use the .glb extension')
    if raw == output:
        raise ValueError('output.glb must be different from raw.glb')
    if height <= 0 or tris < 4 or tex_width < 16:
        raise ValueError('height > 0, tris >= 4, and tex_width >= 16 are required')
    if output.suffix.lower() != '.glb':
        output = output.with_suffix('.glb')
    output.parent.mkdir(parents=True, exist_ok=True)
    return raw, output, height, tris, yaw, tex_width


def _triangles(mesh):
    return sum(max(0, len(poly.vertices) - 2) for poly in mesh.polygons)


def _mesh_objects():
    return [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']


def _import(raw):
    bpy.ops.import_scene.gltf(filepath=str(raw))
    meshes = _mesh_objects()
    if not meshes:
        raise RuntimeError('No mesh objects found in input GLB')
    # GLB nodes may use parent transforms. Updating first makes matrix_world real.
    bpy.context.view_layer.update()
    for obj in meshes:
        obj.data.transform(obj.matrix_world)
        obj.matrix_world = Matrix.Identity(4)
        obj.parent = None
        obj.data.validate(verbose=False)
        obj.data.update()
    return meshes


def _join(meshes):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = 'PreparedAsset'
    return obj


def _drop_tiny_loose(mesh):
    """Remove only negligible disconnected fragments, never meaningful limbs."""
    if len(mesh.polygons) < 2:
        return 0
    bm = bmesh.new()
    bm.from_mesh(mesh)
    faces = list(bm.faces)
    seen, components = set(), []
    for face in faces:
        if face in seen:
            continue
        stack, component = [face], []
        seen.add(face)
        while stack:
            current = stack.pop()
            component.append(current)
            for vert in current.verts:
                for linked in vert.link_faces:
                    if linked not in seen:
                        seen.add(linked)
                        stack.append(linked)
        components.append(component)
    total = sum(len(component) for component in components)
    # Only two-triangle (or smaller) islands are considered export debris. Small
    # modeled leaves, tags, buttons and handles remain part of the asset.
    limit = 2
    trash = [face for component in components if len(component) <= limit for face in component]
    if trash and len(trash) < len(faces):
        bmesh.ops.delete(bm, geom=trash, context='FACES_ONLY')
    removed = len(trash) if len(trash) < len(faces) else 0
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return removed


def _decimate(obj, target):
    before = _triangles(obj.data)
    if before <= target:
        return before, before
    modifier = obj.modifiers.new('BrowserTriangleBudget', 'DECIMATE')
    modifier.decimate_type = 'COLLAPSE'
    modifier.ratio = max(.001, min(1.0, target / before))
    modifier.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    return before, _triangles(obj.data)


def _bounds(mesh):
    vertices = [vertex.co.copy() for vertex in mesh.vertices]
    if not vertices:
        raise RuntimeError('Mesh has no vertices after cleanup')
    return (min(v.x for v in vertices), min(v.y for v in vertices), min(v.z for v in vertices),
            max(v.x for v in vertices), max(v.y for v in vertices), max(v.z for v in vertices))


def _normalize(obj, target_height, yaw):
    """Rotate, scale to requested height, then center xy and put the bottom at z=0."""
    rotation = Matrix.Rotation(math.radians(yaw), 4, 'Z')
    obj.data.transform(rotation)
    lo_x, lo_y, lo_z, hi_x, hi_y, hi_z = _bounds(obj.data)
    source_height = hi_z - lo_z
    if source_height <= 1e-6:
        raise RuntimeError('Cannot normalize an asset with zero height')
    obj.data.transform(Matrix.Diagonal((target_height / source_height,) * 3 + (1.0,)))
    lo_x, lo_y, lo_z, hi_x, hi_y, hi_z = _bounds(obj.data)
    shift = Matrix.Translation((-(lo_x + hi_x) / 2, -(lo_y + hi_y) / 2, -lo_z))
    obj.data.transform(shift)
    obj.matrix_world = Matrix.Identity(4)
    obj.data.update()
    return _bounds(obj.data)


def _principled(node_tree):
    for node in node_tree.nodes:
        if node.type == 'BSDF_PRINCIPLED':
            return node
    return None


def _base_texture_node(node_tree, principled):
    socket = principled.inputs.get('Base Color')
    if not socket or not socket.is_linked:
        return None
    node = socket.links[0].from_node
    return node if node.type == 'TEX_IMAGE' else None


def _flatten_pbr_and_textures(temp_dir, tex_width):
    """Keep each material's Base Color image only, resized as a packed JPEG."""
    cache, converted, removed = {}, 0, 0
    for material in list(bpy.data.materials):
        if material.node_tree is None:
            continue
        tree = material.node_tree
        principled = _principled(tree)
        if principled is None:
            continue
        base_node = _base_texture_node(tree, principled)
        if base_node and base_node.image:
            source = base_node.image
            key = source.as_pointer()
            if key not in cache:
                width = max(1, int(source.size[0]))
                height = max(1, int(source.size[1]))
                out_h = max(1, round(height * tex_width / width))
                copy = source.copy()
                copy.scale(tex_width, out_h)
                path = temp_dir / ('base_%03d.jpg' % len(cache))
                copy.filepath_raw = str(path)
                copy.file_format = 'JPEG'
                copy.save()
                packed = bpy.data.images.load(str(path), check_existing=False)
                packed.pack()
                cache[key] = packed
                bpy.data.images.remove(copy)
            base_node.image = cache[key]
            converted += 1
        # Delete regular PBR inputs and any image nodes no longer used by Base Color.
        for name in ('Metallic', 'Roughness', 'Normal', 'Occlusion', 'Emission Color', 'Alpha'):
            socket = principled.inputs.get(name)
            if socket:
                for link in list(socket.links):
                    tree.links.remove(link)
        if principled.inputs.get('Metallic'):
            principled.inputs['Metallic'].default_value = 0.0
        if principled.inputs.get('Roughness'):
            principled.inputs['Roughness'].default_value = .86
        for node in list(tree.nodes):
            # Blender can wrap the same RNA node in a fresh Python object while
            # iterating, so use RNA equality instead of ``is`` here.
            if node.type == 'TEX_IMAGE' and node != base_node:
                tree.nodes.remove(node)
                removed += 1
    return converted, removed


def _export(obj, output):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
    )
    if not output.is_file() or output.stat().st_size == 0:
        raise RuntimeError('GLB exporter did not create output')


def main():
    raw, output, height, target, yaw, tex_width = _arguments()
    for obj in list(bpy.context.scene.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    meshes = _import(raw)
    source_objects = len(meshes)
    obj = _join(meshes)
    initial = _triangles(obj.data)
    loose = _drop_tiny_loose(obj.data)
    before_decimate, final_tris = _decimate(obj, target)
    tmp = Path(tempfile.mkdtemp(prefix='prepare_glb_'))
    try:
        converted, removed = _flatten_pbr_and_textures(tmp, tex_width)
        bounds = _normalize(obj, height, yaw)
        _export(obj, output)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    log = {
        'input': str(raw), 'output': str(output), 'objects_joined': source_objects,
        'triangles_input': initial, 'triangles_before_decimate': before_decimate,
        'triangles_output': final_tris, 'loose_faces_removed': loose,
        'height_requested_m': height, 'yaw_degrees': yaw, 'texture_width': tex_width,
        'base_color_textures_converted': converted, 'pbr_texture_nodes_removed': removed,
        'output_bytes': output.stat().st_size, 'bounds': [round(v, 5) for v in bounds],
    }
    print('PREPARE_GLB ' + json.dumps(log, ensure_ascii=False, sort_keys=True))


if __name__ == '__main__':
    main()

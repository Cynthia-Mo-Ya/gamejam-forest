"""Quadruped bear skin for Blender 5.2. Call build() on the imported rest meshes.

Axes after fitting are +X forward, +Y animal's left, +Z up, metres. All
deformation joints have local Z pointing left, including on the right side.
The rest mesh, its UVs and materials are retained. No remeshing is performed.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector, Quaternion


def _points(obj):
    p = np.empty(3 * len(obj.data.vertices), dtype=np.float32)
    obj.data.vertices.foreach_get('co', p)
    return p.reshape(-1, 3)


def _fit(objects, forward, height):
    # Bake the imported node transforms once. Subsequent bind matrices and
    # mesh coordinates share one basis, independently of glTF's up-axis.
    yaw = {'+X': 0, '-X': math.pi, '+Y': -math.pi/2, '-Y': math.pi/2}[forward]
    bases = [Matrix.Rotation(yaw, 4, 'Z') @ o.matrix_world for o in objects]
    points = np.concatenate([_points(o) @ np.array(b.to_3x3()).T + np.array(b.translation)
                             for o, b in zip(objects, bases)])
    lo, hi = points.min(axis=0), points.max(axis=0)
    size = hi - lo
    if height <= 0 or size.min() < 1e-6 or size[0] < size[1]:
        raise ValueError('Use a quadruped mesh and set forward to the Blender-space muzzle direction.')
    # Ground centre is the mean of all four rest contacts. Fit individual
    # paws from the actual low vertices to accommodate a staggered stance.
    p = (points - lo) / size
    p[:, 1] = 2*p[:, 1] - 1
    u, v, z = p.T
    feet, support = {}, []
    for front in (False, True):
        for s in (-1, 1):
            mask = (z < .128) & (s*v > .08) & ((u > .49) == front)
            if mask.sum() < 4:
                raise ValueError('Expected four distinct paws. Check forward axis and stance.')
            a, b = np.quantile(u[mask], [.015, .985])
            y0, y1 = np.quantile(v[mask], [.02, .98])
            support.append(((a+b)/2, (y0+y1+2)/4, 0))
            feet[front, s] = (a + .32*(b-a), (y0+y1)/2, b)
    # Tripo's four soles differ by a few millimetres. Set their lowest
    # vertices on the same plane without tilting the torso or moving the toes.
    settle = np.zeros_like(z)
    for front, side in feet:
        region = ((u > .49) == front) & (v*side > .08)
        settle[region] = z[region].min() * _smooth(.14, .04, z[region])
    z -= settle
    scale = height / size[2]
    start = 0
    shift = lo + size * np.mean(support, axis=0)
    for obj, basis in zip(objects, bases):
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        obj.data.transform(Matrix.Scale(scale, 4) @ Matrix.Translation(-Vector(shift)) @ basis,
                           shape_keys=True)
        count = len(obj.data.vertices)
        xyz = _points(obj)
        xyz[:, 2] -= settle[start:start+count]*height
        obj.data.vertices.foreach_set('co', xyz.ravel())
        start += count
        obj.data.update()
    return p.astype(np.float32), feet, (lo-shift)*scale, size*scale


def _skeleton(feet, origin, size):
    rig = bpy.data.objects.new('RangerBear', bpy.data.armatures.new('RangerBear'))
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    rig.show_in_front = True
    rig.data.display_type = 'OCTAHEDRAL'
    bpy.ops.object.mode_set(mode='EDIT')
    bones = rig.data.edit_bones

    def xyz(point):
        u, v, z = point
        return Vector(origin + size * [u, (v+1)*.5, z])

    def joint(name, start, end, parent=None):
        bone = bones.new(name)
        bone.head, bone.tail = xyz(start), xyz(end)
        if parent:
            bone.parent = bones[parent]
            bone.use_connect = (bone.head - bone.parent.tail).length < 1e-5
        bone.align_roll(Vector((0, 1, 0)))
        return end

    pivot = -origin[0] / size[0]
    lateral = -2*origin[1] / size[1] - 1
    joint('Root', (pivot, lateral, 0), (pivot, lateral, .135))
    bones['Root'].use_deform = False
    hip = (np.mean([feet[False, s][0] for s in (-1, 1)]) + .021, 0, .535)
    p = joint('Pelvis', hip, (.329, 0, .554), 'Root')
    p = joint('Spine01', p, (.446, 0, .586), 'Pelvis')
    p = joint('Spine02', p, (.565, 0, .637), 'Spine01')
    p = joint('Chest', p, (.710, 0, .564), 'Spine02')
    p = joint('Neck', p, (.825, 0, .508), 'Chest')
    joint('Head', p, (.978, 0, .546), 'Neck')
    joint('Jaw', (.927, 0, .508), (.971, 0, .476), 'Head')
    joint('Tail', (.125, 0, .669), (.011, 0, .563), 'Pelvis')
    for s, suffix in ((1, '_L'), (-1, '_R')):
        for front in (True, False):
            ankle, y, tip = feet[front, s]
            # Keep each limb in one sagittal plane for stable bend axes.
            if front:
                p = joint('Scapula'+suffix, (.627, y, .784), (.727, y, .578), 'Chest')
                p = joint('UpperArm'+suffix, p, (.690, y, .318), 'Scapula'+suffix)
                p = joint('Forearm'+suffix, p, (ankle, y, .112), 'UpperArm'+suffix)
                parent, side = 'Forearm', 'Front'
            else:
                p = joint('Thigh'+suffix, (hip[0], y, hip[2]), (.276, y, .304), 'Pelvis')
                p = joint('Shin'+suffix, p, (ankle, y, .108), 'Thigh'+suffix)
                parent, side = 'Shin', 'Hind'
            p = joint(side+'Paw'+suffix, p, (ankle + .66*(tip-ankle), y, .063), parent+suffix)
            joint(side+'Claw'+suffix, p, (tip, y, .023), side+'Paw'+suffix)
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def _smooth(start, end, value):
    t = np.clip((value-start)/(end-start), 0., 1.)
    return t*t*(3. - 2.*t)


def _weights(points, feet, names):
    """Partition into a central trunk, lateral limbs and small face/tail masks."""
    u, v, z = points.T
    side = np.abs(v)
    w = np.zeros((len(points), len(names)), dtype=np.float32)

    def put(name, values):
        w[:, names.index(name)] = values

    # The inner chest and the belly stay attached to the spine when the
    # forearms are raised. Below the belly all facing surfaces follow legs.
    trunk = np.ones(len(points), dtype=np.float32)
    for s, suffix in ((1, '_L'), (-1, '_R')):
        for front in (True, False):
            ankle, _, tip = feet[front, s]
            bend, root, prefix = (.690, .727, 'Front') if front else (.276, .248, 'Hind')
            axis = ankle + (bend-ankle)*_smooth(.11, .32, z) + (root-bend)*_smooth(.32, .55, z)
            if front:
                outer = _smooth(.205, .50, side) * _smooth(.175, .063, np.abs(u-axis))
                outer *= _smooth(.858, .516, z) * _smooth(.892, .819, u)
            else:
                outer = _smooth(.036, .349, side) * _smooth(.164, .028, np.abs(u-axis))
                outer *= _smooth(.615, .329, z)
            # The belly descends to 26% of standing height between the legs.
            # Only the paw and shin below this plane can span the entire limb.
            low = _smooth(.271, .211, z) * _smooth(.02, .18, side)
            low *= _smooth(.255, .155, np.abs(u-axis))
            region = (outer + low*(1-outer)) * ((v > 0) == (s > 0))
            # Horizontal paws: bend at the carpus/tarsus and again near the nails.
            region = np.minimum(region, trunk)
            trunk -= region
            paw = region * _smooth(.164, .068, z)
            claw = paw * _smooth(ankle + .47*(tip-ankle), ankle + .83*(tip-ankle), u)
            put(prefix+'Claw'+suffix, claw)
            put(prefix+'Paw'+suffix, paw-claw)
            upper = (region-paw) * _smooth(.235, .422, z)
            put(('Forearm' if front else 'Shin')+suffix, region-paw-upper)
            if front:
                scapula = upper * _smooth(.466, .687, z)
                put('Scapula'+suffix, scapula)
                put('UpperArm'+suffix, upper-scapula)
            else:
                put('Thigh'+suffix, upper)

    tail = trunk * _smooth(.144, .076, u) * _smooth(.35, .185, side)
    tail *= _smooth(.487, .558, z) * _smooth(.776, .684, z)
    put('Tail', tail)
    trunk -= tail
    # Avoid a hard fold under the low V-shaped breast patch when rearing.
    trunk_u = u + .073 * _smooth(.553, .286, z) * _smooth(.498, .78, u)
    for name, a, b in [('Pelvis', .228, .424), ('Spine01', .332, .548),
                       ('Spine02', .455, .661), ('Chest', .603, .79), ('Neck', .708, .849)]:
        rest = trunk * _smooth(a, b, trunk_u)
        put(name, trunk-rest)
        trunk = rest
    jaw = trunk * _smooth(.900, .963, u) * _smooth(.245, .157, side)
    jaw *= _smooth(.515, .497, z + .20*(u-.923))
    put('Jaw', jaw)
    put('Head', trunk-jaw)
    return w


def _skin(objects, rig, points, feet, smooth_steps):
    # Share weights across UV seams and split normals. Diffuse only along
    # surface edges, so close paws or an arm next to the belly remain separate.
    unique, inverse = np.unique(points.round(6), axis=0, return_inverse=True)
    inverse = inverse.ravel()
    names = [b.name for b in rig.data.bones if b.use_deform]
    w = _weights(unique, feet, names)
    edges, offset = [], 0
    for ob in objects:
        mesh = ob.data
        pair = np.empty(2*len(mesh.edges), dtype=np.int32)
        mesh.edges.foreach_get('vertices', pair)
        edges.append(inverse[pair.reshape(-1, 2) + offset])
        offset += len(mesh.vertices)
    pairs = np.concatenate(edges)
    a, b = np.concatenate([pairs, pairs[:, ::-1]]).T
    # Tripo has dense bevels adjacent to broad, sparse belly polygons.
    # Weight short edges more strongly to avoid creases across those seams.
    spans = (unique[a] - unique[b]) * [1.47, .386, 1.]
    factor = 1 / np.maximum(np.sum(spans**2, axis=1), 1e-6)
    degree = np.bincount(a, weights=factor, minlength=len(unique))
    blend = .44 * _smooth(.045, .139, unique[:, 2]) * (degree > 0)
    blend *= 1 - .76*_smooth(.815, .917, unique[:, 0])
    for _ in range(smooth_steps):
        for i in range(len(names)):
            adj = np.bincount(a, weights=w[b, i]*factor, minlength=len(unique))
            w[:, i] += blend * (adj / np.maximum(degree, 1) - w[:, i])

    # The two tiny upper canines pass in front of the lower lip. Restore
    # rigid skull weights on their tapered tips after the jaw smoothing.
    u, v, z = unique.T
    canines = ((np.abs(u-.9657) < .0014) & (np.abs(np.abs(v)-.097) < .007)
               & (z > .487) & (z < .49))
    for _ in range(3):
        canines[b[canines[a]]] = True
    w[canines] = 0
    w[canines, names.index('Head')] = 1
    order = np.argpartition(w, -4, axis=1)[:, -4:]
    values = np.take_along_axis(w, order, axis=1)
    values[values < .001] = 0
    values /= values.sum(axis=1, keepdims=True)
    if not np.isfinite(values).all():
        raise RuntimeError('Missing or invalid weights in bear rig.')
    offset = 0
    for obj in objects:
        obj.vertex_groups.clear()
        groups = [obj.vertex_groups.new(name=name) for name in names]
        for j, k in enumerate(inverse[offset:offset+len(obj.data.vertices)]):
            for idx, weight in zip(order[k], values[k]):
                if weight > 0:
                    groups[idx].add([j], float(weight), 'REPLACE')
        offset += len(obj.data.vertices)
        obj.parent = rig
        obj.matrix_parent_inverse.identity()
        skin = obj.modifiers.new(name='Bear skin', type='ARMATURE')
        skin.object = rig
        # Use linear skinning in Blender, as in the glTF/Three.js runtime.
        skin.use_deform_preserve_volume = False


def build(objects, *, forward='+X', height=2.02, smooth_steps=5):
    """Bind one unrigged bear. Input is the mesh object list, in Blender axes."""
    objects = [o for o in objects if o.type == 'MESH' and o.data.vertices]
    if not objects or any(o.find_armature() for o in objects):
        raise ValueError('Provide only the unrigged meshes of one bear.')
    bpy.context.view_layer.update()
    points, feet, origin, size = _fit(objects, forward, height)
    rig = _skeleton(feet, origin, size)
    _skin(objects, rig, points, feet, smooth_steps)
    bpy.context.view_layer.update()
    return rig


def pose_upright(rig, t):
    """An unkeyed pose check. t=0 resets to rest, t=1 rears up on planted hind feet."""
    t = min(1., max(0., t))
    bones = rig.pose.bones
    for b in bones:
        b.matrix_basis = Matrix.Identity(4)
        b.rotation_mode = 'QUATERNION'

    def turn(name, degrees):
        bones[name].rotation_quaternion = Quaternion((0, 0, 1), math.radians(degrees*t))

    for bone, angle in [('Pelvis', -57), ('Spine01', -24), ('Spine02', 4),
                        ('Chest', 0), ('Neck', 35), ('Head', 31), ('Jaw', 42), ('Tail', 19)]:
        turn(bone, angle)
    for s, suffix in ((1, '_L'), (-1, '_R')):
        turn('Thigh'+suffix, 57)
        turn('UpperArm'+suffix, 67)
        # Slight abduction to keep lifted arms clear of the chest and flank.
        arm = bones['UpperArm'+suffix]
        arm.rotation_quaternion = arm.rotation_quaternion @ Quaternion((1, 0, 0), math.radians(s*23*t))
        turn('Forearm'+suffix, -10)
        turn('FrontPaw'+suffix, 72)
        turn('FrontClaw'+suffix, 14)
    bpy.context.view_layer.update()


def test_action(rig, fps=30):
    """Key one in-place 1.2 s rise, a short hold, and the return to all fours."""
    rig.animation_data_create()
    action = bpy.data.actions.new('Bear_Rise_Check')
    rig.animation_data.action = action
    rise = max(2, round(1.2*fps))
    hold = round(.4*fps)
    for i in range(rise*2+hold+1):
        t = min(1, i/rise, (rise*2+hold-i)/rise)
        pose_upright(rig, t*t*(3-2*t))
        for b in rig.pose.bones:
            if b.name in ('Root', 'Shin_L', 'Shin_R') or b.name.startswith('Hind'):
                continue
            b.keyframe_insert(data_path='rotation_quaternion', frame=i+1, group=b.name)
    return action

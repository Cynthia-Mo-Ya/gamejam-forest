"""Open cab shells and a single translucent mesh per cab, in Blender Z-up metres."""
from kit import *

def carve(cutter,*panels):
    """Use one opening through every layer of the door, including its rubber trim."""
    for panel in panels:
        op=panel.modifiers.new('Cut opening','BOOLEAN')
        op.operation='DIFFERENCE'
        op.object=cutter
        op.solver='EXACT'
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    baked=[bpy.data.meshes.new_from_object(panel.evaluated_get(graph)) for panel in panels]
    for panel,data in zip(panels,baked):
        panel.modifiers.clear()
        panel.data=data
    bpy.data.objects.remove(cutter,do_unlink=True)

def pane(group,points,gleam=False):
    # A single two-sided surface keeps the occupants clear from both sides.
    color=mat('e9fbff' if gleam else '84cee9')
    alpha=.11 if gleam else .145
    color.diffuse_color[3]=alpha
    bs=next(n for n in color.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bs.inputs['Alpha'].default_value=alpha
    mesh('Sky reflection' if gleam else 'Glazing',points,[list(range(len(points)))],color,parent=group)

def interior(parent,seat,wheel,radius):
    x,y,z=seat
    scale=radius/.205
    for side in (-1,1):
        anchor('Seat' if side>0 else 'PassengerSeat',(x,side*y,z),parent)
        # Low backs and contrasting piping keep the drivers' faces unobstructed.
        def cushion(name,dx,dz,size,color,r):
            box(name,(x+dx*scale,side*y,z+dz*scale),[v*scale for v in size],color,r*scale,2,parent=parent)
        cushion('Leather seat',0,-.07,(.66,.77,.14),'8c4730',.059)
        cushion('Backrest',-.323,.235,(.145,.77,.69),'593436',.066)
        cushion('Leather inset',-.266,.247,(.062,.655,.552),'93503b',.029)
        cushion('Seat piping',-.247,.484,(.038,.616,.027),'e7b577',.011)
    x,y,z=wheel
    bar('Steering column',(x,y,z),(x+.195*scale,y,z-.21*scale),.036*scale,'35363a',parent=parent)
    ring('Steering wheel',wheel,radius,.84*radius,.153*radius,'342e34',axis='X',r=.05*radius,
         parent=parent).rotation_euler.y=.58
    box('Steering spokes',wheel,(.12*radius,1.85*radius,.22*radius),'4f4750',.01*scale,parent=parent)
    box('Wheel hub',wheel,(.32*radius,.63*radius,.43*radius),'ca8c47',.014*scale,parent=parent)

"""Static Blender-only cableway reference; gameplay uses play/cable.js."""
import bpy
from mathutils import Vector
from meshkit import world

def _mat(name,rgba):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color=rgba
    return m

def _cube(col,name,loc,scale,mat):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o=bpy.context.object;o.name=name;o.scale=scale;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(mat);col.objects.link(o);return o

def _cyl(col,name,loc,r,depth,mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=r,depth=depth,location=loc)
    o=bpy.context.object;o.name=name;o.data.materials.append(mat);col.objects.link(o);return o

def _line(col,name,points,mat):
    cu=bpy.data.curves.new(name,'CURVE');cu.dimensions='3D';cu.bevel_depth=.045;cu.bevel_resolution=2
    spl=cu.splines.new('NURBS');spl.points.add(len(points)-1)
    for p,q in zip(spl.points,points):p.co=(*q,1)
    spl.order_u=min(3,len(points));spl.use_endpoint_u=True
    o=bpy.data.objects.new(name,cu);col.objects.link(o);o.data.materials.append(mat);return o

def _point(t,top,home):
    # Matches cable.js mountain -> home cubic exactly.
    u=1-t;a=(top['x'],top['y']);b=(home['x'],home['y']);c=(a[0]-63,a[1]+29);d=(b[0]+93,b[1]+10)
    return (u*u*u*a[0]+3*u*u*t*c[0]+3*u*t*t*d[0]+t*t*t*b[0],u*u*u*a[1]+3*u*u*t*c[1]+3*u*t*t*d[1])

def build(data,ground):
    old=bpy.data.collections.get('Cable_Plan')
    if old:
        for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.collections.remove(old)
    col=bpy.data.collections.new('Cable_Plan');bpy.context.scene.collection.children.link(col)
    timber=_mat('Cable_Plan_Timber',(.31,.13,.055,1));steel=_mat('Cable_Plan_Steel',(.09,.15,.18,1));roof=_mat('Cable_Plan_Roof',(.72,.19,.07,1));rope=_mat('Cable_Plan_Rope',(.025,.035,.04,1))
    root=bpy.data.objects.new('Cable_Plan_Root',None);col.objects.link(root)
    top=data.get('nodes',{}).get('O',{'x':362,'y':34});home_xy=data.get('cable',{}).get('to',[79,76]);home={'x':home_xy[0],'y':home_xy[1]}
    def station(label,p):
        x,y=p['x'],p['y'];h=ground(x,y);w=world((x,y,h));base=_cube(col,'Cable_Plan_'+label+'_Platform',w,(7.5,6,.08),timber);base.parent=root
        # Two roof wings leave the central twin-line boarding channel open.
        for side in (-1,1):
            wing=_cube(col,'Cable_Plan_'+label+'_RoofWing_'+str(side),(w.x,w.y+side*5.05,h+4.18),(7.65,.9,.19),roof);wing.parent=root
            for dx in (-5.7,5.7):
                post=_cyl(col,'Cable_Plan_'+label+'_Post', (w.x+dx,w.y+side*5.05,h+2),.16,4,timber);post.parent=root
        return h
    ht=station('Mountain',top);hh=station('Home',home)
    tower_points=[]
    shifts=((0,10),(-9,7),(-12,10))
    for i,t in enumerate((.22,.46,.69),1):
        x,y=_point(t,top,home);sx,sy=shifts[i-1];bx,by=x+sx,y+sy;bh=ground(bx,by);anchor=world((x,y,max(ground(x,y)+24,28)));base=world((bx,by,bh))
        post=_cyl(col,'Cable_Plan_Tower_%d'%i,base,.23,12.8,steel);post.parent=root
        # angled yoke demonstrates road-clear tower base and high twin sheave.
        arm=_cube(col,'Cable_Plan_Tower_%d_Yoke'%i,((base.x+anchor.x)/2,(base.y+anchor.y)/2,(base.z+12.8+anchor.z)/2),(.09,.09,(Vector((base.x,base.y,base.z+12.8))-anchor).length/2),steel);arm.parent=root
        tower_points.append(anchor)
    endpoints=[world((top['x'],top['y'],ht+2.52)),*tower_points,world((home['x'],home['y'],hh+2.52))]
    for side,name in ((-2.5,'Passenger'),(2.5,'Vehicle')):
        pts=[(p.x,p.y+side,p.z) for p in endpoints]
        cable=_line(col,'Cable_Plan_Rope_'+name,pts,rope);cable.parent=root
    # Empty anchors make tower/terminal selection easy in the Blender outliner.
    for i,p in enumerate(endpoints):
        e=bpy.data.objects.new('Cable_Plan_Anchor_%02d'%i,None);e.location=p;e.empty_display_type='CIRCLE';e.empty_display_size=.6;col.objects.link(e);e.parent=root
    return root

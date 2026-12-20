@tool
extends SubViewportContainer
const BODY=preload("res://assets/doudou.glb")
const ATLAS=preload("res://assets/expressions.jpg")
const EXTRA_ATLAS=preload("res://assets/expressions_extra.png")
const EXTRA_START=6
# Slots 7–10 are read left to right, with mouths above eyes on the second sheet.
const MOUTHS=[
    Rect2(357,115,87,75),Rect2(581,126,122,43),Rect2(797,121,217,81),
    Rect2(1175,162,73,23),Rect2(1415,170,242,64),Rect2(1871,181,45,37),
    Rect2(123,165,68,23),Rect2(481,166,26,18),Rect2(790,83,193,124),Rect2(1163,56,264,135)]
const EYES=[
    Rect2(74,391,205,93),Rect2(355,387,237,61),Rect2(682,434,228,48),
    Rect2(1089,401,220,157),Rect2(1473,421,248,131),Rect2(1827,421,165,68),
    Rect2(77,444,190,41),Rect2(374,374,258,174),Rect2(789,389,170,192),Rect2(1141,389,282,124)]
const MOUTH_WIDTH=[.074,.121,.153,.078,.155,.067,.084,.045,.177,.216]
const MOUTH_Y=[.333,.321,.331,.321,.321,.321,.321,.321,.339,.351]
const EYE_WIDTH=[.265,.255,.249,.231,.25,.205,.206,.249,.191,.257]
# The two eyes originally drawn with noses are cropped above the nose.
# Preserve the eye positions from saved layouts when changing the crop.
const EYE_Y=[.209,.17458,.209,.209,.209,.18167,.203,.183,.215,.195]
const NOSE_NAMES=["无鼻","双鼻孔","长鼻","小狗鼻"]
const NOSE_HEIGHT=[.06,.063,.088,.061]
const NOSE_Y=[.27,.273,.247,.270]
const HEIGHT=510.0
const FULL_VIEW_Y=.6075
const FULL_VIEW_HEIGHT=1.21496
# Reference wheel, clockwise from red. Keep these in sRGB for the
# compatibility renderer, in the same order as the picker.
const SKINS=[
    Color("e93534"),Color("e65f32"),Color("eb8546"),Color("f2b343"),
    Color("fdf552"),Color("9ac656"),Color("4da55b"),Color("4ba59d"),
    Color("2f66ca"),Color("6821d9"),Color("9e26c8"),Color("cf2f6f")
]
var mat=ShaderMaterial.new()
var rig=Node3D.new()
var cam=Camera3D.new()
var yaw=0.0
var zoomed=false
var zoom_amount=0.0
var turning:Tween
var lens:Tween
var bounce:Tween

func _ready():
    mouse_filter=MOUSE_FILTER_IGNORE
    stretch=true
    material=ShaderMaterial.new()
    material.shader=preload("res://model/lens.gdshader")
    var vp=SubViewport.new()
    vp.transparent_bg=true
    vp.own_world_3d=true
    vp.msaa_3d=Viewport.MSAA_4X
    vp.render_target_update_mode=SubViewport.UPDATE_ALWAYS
    add_child(vp)
    vp.add_child(cam)
    vp.add_child(rig)
    cam.projection=Camera3D.PROJECTION_ORTHOGONAL
    reset_view()
    var src=BODY.instantiate()
    var model:MeshInstance3D=src.find_children("*","MeshInstance3D",true,false)[0]
    var data=model.mesh.surface_get_arrays(0)
    # Smooth coincident vertices only in the display copy; preserve all 390 triangles.
    var normals:PackedVector3Array=data[Mesh.ARRAY_NORMAL]
    var verts:PackedVector3Array=data[Mesh.ARRAY_VERTEX]
    var sums={}
    for i in verts.size():
        var key=verts[i].snapped(Vector3.ONE*.001)
        sums[key]=sums.get(key,Vector3.ZERO)+normals[i]
    for i in verts.size():
        normals[i]=sums[verts[i].snapped(Vector3.ONE*.001)].normalized()
    data[Mesh.ARRAY_NORMAL]=normals
    var actor=MeshInstance3D.new()
    actor.mesh=ArrayMesh.new()
    actor.mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,data)
    # Reset the import offset. Raw -Y has the two rear lobes.
    actor.transform=Transform3D(Basis(Vector3.LEFT,Vector3.BACK,Vector3.UP).scaled(Vector3.ONE*.01),Vector3(-.0325,.0378,0))
    rig.add_child(actor)
    src.free()
    mat.shader=preload("res://model/body.gdshader")
    mat.set_shader_parameter("atlas",ATLAS)
    mat.set_shader_parameter("extra_atlas",EXTRA_ATLAS)
    var line=ShaderMaterial.new()
    line.shader=preload("res://model/outline.gdshader")
    mat.next_pass=line
    actor.material_override=mat

func set_skin(index:int):
    var color:Color=SKINS[index]
    mat.set_shader_parameter("skin_rgb",Vector3(color.r,color.g,color.b))

func set_expression(m:int,e:int,offsets:Array,nose:int=0):
    var whole:Vector3=offsets[0]
    var eyes:Rect2=EYES[e]
    var mouth:Rect2=MOUTHS[m]
    var eye_x=.014 if e==8 else 0. # The right tear extends beyond the eye.
    mat.set_shader_parameter("extra_eyes",e>=EXTRA_START)
    mat.set_shader_parameter("extra_mouth",m>=EXTRA_START)
    mat.set_shader_parameter("brows",Vector4(eyes.position.x,eyes.position.y,eyes.size.x,eyes.size.y))
    mat.set_shader_parameter("lips",Vector4(mouth.position.x,mouth.position.y,mouth.size.x,mouth.size.y))
    mat.set_shader_parameter("eyes_box",_placement(whole,offsets[1],Vector2(eye_x,EYE_Y[e]),eyes.size*(EYE_WIDTH[e]/eyes.size.x)))
    mat.set_shader_parameter("mouth_box",_placement(whole,offsets[2],Vector2(0,MOUTH_Y[m]),mouth.size*(MOUTH_WIDTH[m]/mouth.size.x)))
    var nose_offset:Vector3=offsets[3] if offsets.size()>3 else Vector3(0,0,1)
    var anchor=Vector2(0,NOSE_Y[nose])
    var height:float=NOSE_HEIGHT[nose]
    if nose==2 and e==1:
        # Continue the right eyebrow of the original long-nose drawing.
        anchor=Vector2(.017,.242)
        height=.123
    elif nose==1 and e==5:
        anchor=Vector2(.006,.262)
    elif e==3:
        # Give the inner edges of the large oval eyes a little extra room.
        anchor.x=-.003
        if nose!=2:
            anchor.y=.274
            height*=.93
    mat.set_shader_parameter("nose_id",nose)
    mat.set_shader_parameter("nose_box",_placement(whole,nose_offset,anchor,Vector2(58./46.,1.)*height))

func _placement(whole:Vector3,part:Vector3,anchor:Vector2,span:Vector2)->Vector4:
    const CENTER=Vector2(0,.254)
    var delta=Vector2(whole.x,whole.y)+Vector2(part.x,part.y)*whole.z
    var pos=CENTER+(anchor-CENTER)*whole.z+delta*.001
    span*=whole.z*part.z
    return Vector4(pos.x,pos.y,span.x,span.y)

func reset_view():
    # A skipped reboot must show the full figure, even mid-turn or mid-zoom.
    for tween in [turning,lens,bounce]:
        if tween: tween.kill()
    _face(0.)
    rig.scale=Vector3.ONE
    zoomed=false
    _lens_amount(0.)
    cam.position=Vector3(0,FULL_VIEW_Y,4)
    cam.size=size.y/HEIGHT*FULL_VIEW_HEIGHT

func spin(delta:float):
    if turning: turning.kill()
    yaw=wrapf(yaw+delta,-PI,PI)
    rig.rotation.y=yaw

func turn(delta:float,front=false):
    if turning: turning.kill()
    var target=0.0 if front else wrapf(yaw+delta,-PI,PI)
    turning=create_tween().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
    turning.tween_method(_face,yaw,yaw+angle_difference(yaw,target),.32)

func _face(a:float):
    yaw=wrapf(a,-PI,PI)
    rig.rotation.y=yaw

func zoom(active:bool):
    zoomed=active
    if lens: lens.kill()
    lens=create_tween().set_parallel().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
    lens.tween_property(cam,"size",size.y/HEIGHT*FULL_VIEW_HEIGHT/(1.93 if active else 1.0),.28)
    lens.tween_property(cam,"position:y",.924 if active else FULL_VIEW_Y,.28)
    lens.tween_method(_lens_amount,zoom_amount,1.0 if active else 0.0,.28)

func _lens_amount(amount:float):
    zoom_amount=amount
    material.set_shader_parameter("zoom_amount",amount)

func pop():
    if bounce: bounce.kill()
    bounce=create_tween()
    bounce.tween_property(rig,"scale",Vector3(1.028,.975,1.025),.065)
    bounce.tween_property(rig,"scale",Vector3.ONE,.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


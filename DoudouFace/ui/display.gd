@tool
extends TextureRect

# A logical UI canvas projected into the four corners of the inked bezel.
# Rendering, hit testing and relative motion all use the same homography.
var panel=SubViewport.new()
var forward:Basis
var backward:Basis
var canvas_size:Vector2

func setup(dimensions:Vector2i, corners:PackedVector2Array, frame:Texture2D,upper:bool=false):
    canvas_size=Vector2(dimensions)
    var bounds=Rect2(corners[0],Vector2.ZERO)
    for c in corners: bounds=bounds.expand(c)
    bounds=bounds.grow(10.)
    position=bounds.position
    expand_mode=TextureRect.EXPAND_IGNORE_SIZE
    size=bounds.size
    var points=PackedVector2Array()
    for c in corners: points.append((c-position)/size)
    var a=points[0]
    var b=points[1]
    var c=points[2]
    var d=points[3]
    var delta=a-b+c-d
    var denom=(b-c).cross(d-c)
    var g=delta.cross(d-c)/denom
    var h=(b-c).cross(delta)/denom
    forward=Basis(Vector3(b.x*(1.+g)-a.x,b.y*(1.+g)-a.y,g),
                  Vector3(d.x*(1.+h)-a.x,d.y*(1.+h)-a.y,h),
                  Vector3(a.x,a.y,1.))
    backward=forward.inverse()
    panel.size=dimensions
    panel.transparent_bg=true
    panel.handle_input_locally=true
    panel.render_target_update_mode=SubViewport.UPDATE_WHEN_VISIBLE
    add_child(panel)
    texture=panel.get_texture()
    material=ShaderMaterial.new()
    material.shader=preload("res://ui/display.gdshader")
    material.set_shader_parameter("unproject",backward)
    material.set_shader_parameter("case_art",frame)
    material.set_shader_parameter("upper",upper)
    var art_size=frame.get_size()
    material.set_shader_parameter("rect_uv",Vector4(position.x,position.y,size.x,size.y)/Vector4(art_size.x,art_size.y,art_size.x,art_size.y))
    mouse_entered.connect(panel.notify_mouse_entered)
    mouse_exited.connect(panel.notify_mouse_exited)
    return self

func to_panel(p:Vector2)->Vector2:
    var uv=p/size
    var v=backward*Vector3(uv.x,uv.y,1.)
    return Vector2(v.x,v.y)/v.z*canvas_size

func from_panel(p:Vector2)->Vector2:
    var uv=p/canvas_size
    var v=forward*Vector3(uv.x,uv.y,1.)
    return Vector2(v.x,v.y)/v.z*size

func _has_point(p:Vector2)->bool:
    return Rect2(Vector2.ZERO,canvas_size).has_point(to_panel(p))

func _gui_input(event:InputEvent):
    if Engine.is_editor_hint() or not event is InputEventMouse: return
    var mapped=event.duplicate()
    mapped.position=to_panel(event.position)
    mapped.global_position=mapped.position
    if event is InputEventMouseMotion:
        mapped.relative=mapped.position-to_panel(event.position-event.relative)
    panel.push_input(mapped,true)
    var target=panel.gui_get_hovered_control()
    mouse_default_cursor_shape=target.mouse_default_cursor_shape if target else CURSOR_ARROW
    accept_event()

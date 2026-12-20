@tool
extends Button
const S=preload("res://ui/sketch.gd")
var mark:String
var caption:String

func setup(center:Vector2,extent:Vector2,action:String,tip:String):
    flat=true
    for key in ["normal","hover","pressed","disabled","focus","hover_pressed"]:
        add_theme_stylebox_override(key,StyleBoxEmpty.new())
    position=center-extent*.5
    size=extent
    mark=action
    accessibility_name=tip
    tooltip_text=tip
    mouse_default_cursor_shape=Control.CURSOR_POINTING_HAND
    mouse_entered.connect(queue_redraw)
    mouse_exited.connect(queue_redraw)
    button_up.connect(queue_redraw)
    button_down.connect(queue_redraw)
    return self

func _draw():
    var mid=size*.5
    var large=size.x>80
    var ink=S.INK if not disabled else Color("312b2655")
    if is_hovered() and not disabled:
        if large:
            draw_set_transform(mid,-.03,Vector2(1,1))
            draw_colored_polygon(PackedVector2Array([Vector2(-61,-31),Vector2(36,-31),Vector2(59,31),Vector2(-34,31)]),Color("ffc44399"))
        else:
            draw_set_transform(mid,-.35,Vector2(1,.86))
            draw_circle(Vector2.ZERO,20,Color("ffc443aa"),true,-1,true)
        draw_set_transform(Vector2.ZERO)
    if is_pressed(): mid+=Vector2(1,3)
    if large:
        draw_set_transform_matrix(Transform2D(Vector2(1,-.035),Vector2(.4,.94),mid))
        S.text(self,caption,Vector2.ZERO,32,ink,1)
        draw_set_transform(Vector2.ZERO)
    else:
        var dir={"left":Vector2.LEFT,"right":Vector2.RIGHT,"up":Vector2.UP,"down":Vector2.DOWN}[mark]
        var turn=dir.orthogonal()
        var pts=[]
        for v in [-dir*7-turn*9,dir*7,-dir*7+turn*9]:
            pts.append(mid+Vector2(v.x+.36*v.y,v.y*.88))
        S.path(self,pts,ink,4.5)

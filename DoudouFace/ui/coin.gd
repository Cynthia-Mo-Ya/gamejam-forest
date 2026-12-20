@tool
extends ColorRect

const ART=preload("res://assets/handheld.jpg")
const CENTER=Vector2(423,187.5)
const PERIOD=3.85
const TURN=2.24

func _init():
    size=Vector2(178,178)
    position=CENTER-size*.5
    mouse_filter=MOUSE_FILTER_STOP
    mouse_default_cursor_shape=CURSOR_POINTING_HAND
    tooltip_text="重置造型、位置和大小，重新开机"
    accessibility_name=tooltip_text
    material=ShaderMaterial.new()
    material.shader=preload("res://ui/coin.gdshader")
    material.set_shader_parameter("art",ART)
    material.set_shader_parameter("center",CENTER)
    material.set_shader_parameter("extent",size)
    set_clock(-1.)

func _has_point(point:Vector2)->bool:
    # Keep the hit area on the coin even when its animated face turns sideways.
    return ((point-size*.5)/Vector2(66,69)).length_squared()<=1.

func set_clock(seconds:float):
    var t=fposmod(maxf(seconds,0.),PERIOD)
    var idle=clampf((t-TURN)/(PERIOD-TURN),0.,1.)
    var angle=TAU*smoothstep(0.,TURN,t)+.28*sin(TAU*idle)*sin(PI*idle)
    material.set_shader_parameter("turn",Vector2(cos(angle),sin(angle)))
    material.set_shader_parameter("power",smoothstep(0.,.23,seconds))
    material.set_shader_parameter("gleam",lerpf(-1.6,1.6,smoothstep(.1,.95,idle)))

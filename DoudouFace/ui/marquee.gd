@tool
extends TextureRect

# Light the individual letters directly on the illustrated shell.
const MESSAGE="请选择进入豆豆王国的形象"
const ART=preload("res://assets/handheld.jpg")
const TYPE=preload("res://assets/Kuaile.ttf")

func _init():
    expand_mode=TextureRect.EXPAND_IGNORE_SIZE
    size=Vector2(376,148)
    position=Vector2(443,327)-size*.5
    pivot_offset=size*.5
    rotation=-.034
    mouse_filter=MOUSE_FILTER_IGNORE
    var leds=SubViewport.new()
    leds.size=Vector2i(286,38)
    leds.transparent_bg=true
    leds.disable_3d=true
    leds.render_target_update_mode=SubViewport.UPDATE_ONCE
    add_child(leds)
    var letters=Label.new()
    letters.text=MESSAGE
    letters.add_theme_font_override("font",TYPE)
    letters.add_theme_font_size_override("font_size",25)
    letters.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
    letters.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
    letters.size=leds.size
    letters.mouse_filter=MOUSE_FILTER_IGNORE
    leds.add_child(letters)
    texture=leds.get_texture()
    material=ShaderMaterial.new()
    material.shader=preload("res://ui/marquee.gdshader")
    material.set_shader_parameter("art",ART)
    material.set_shader_parameter("origin",position+pivot_offset)
    material.set_shader_parameter("extent",size)
    material.set_shader_parameter("tilt",rotation)

func set_clock(t:float):
    material.set_shader_parameter("elapsed",t)

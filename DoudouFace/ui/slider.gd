@tool
extends HSlider
const S=preload("res://ui/sketch.gd")

func _ready():
    mouse_default_cursor_shape=Control.CURSOR_POINTING_HAND
    for key in ["slider","grabber_area","grabber_area_highlight","focus"]:
        add_theme_stylebox_override(key,StyleBoxEmpty.new())
    var image=Image.create(24,24,false,Image.FORMAT_RGBA8)
    image.fill(Color.TRANSPARENT)
    var blank=ImageTexture.create_from_image(image)
    for key in ["grabber","grabber_highlight","grabber_disabled"]:add_theme_icon_override(key,blank)
    value_changed.connect(func(_v):queue_redraw())
    mouse_entered.connect(queue_redraw)
    mouse_exited.connect(queue_redraw)

func _draw():
    var y=size.y*.5
    var x=12+ratio*(size.x-24)
    var a=Vector2(12,y)
    var b=Vector2(size.x-12,y)
    draw_rect(Rect2(a.x,y-7,b.x-a.x,14),S.NAVY)
    draw_rect(Rect2(a.x,y-4,b.x-a.x,8),S.AQUA)
    draw_rect(Rect2(a.x,y-4,x-a.x,8),S.GOLD)
    S.cap(self,Rect2(x-18,y-18,36,36),S.GOLD if Rect2(Vector2.ZERO,size).has_point(get_local_mouse_position()) else S.PAPER,S.NAVY,4.,3.)
    S.text(self,str(int(value))+("%" if min_value>0 else ""),Vector2(size.x+83,y),32,S.INK)



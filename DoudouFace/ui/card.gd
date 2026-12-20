@tool
extends Button
const S=preload("res://ui/sketch.gd")
var label=""
var glyph=""
var kind=""
var chosen=false
var stamp:ColorRect
var serial=0
var swatch_color=Color.WHITE
var anim:Tween

func setup(box:Rect2,caption:String,symbol:String,style:String,id:int=0):
    flat=true
    for key in ["normal","hover","pressed","disabled","focus","hover_pressed"]:
        add_theme_stylebox_override(key,StyleBoxEmpty.new())
    kind=style
    label=caption
    glyph=symbol
    serial=id
    position=box.position
    size=box.size
    pivot_offset=size*.5
    mouse_default_cursor_shape=Control.CURSOR_POINTING_HAND
    mouse_entered.connect(_animate)
    mouse_exited.connect(_animate)
    button_up.connect(_animate)
    button_down.connect(_animate)
    focus_entered.connect(queue_redraw)
    focus_exited.connect(queue_redraw)
    return self

func _animate():
    if anim: anim.kill()
    anim=create_tween().set_parallel().set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_QUAD)
    var active=is_hovered()
    anim.tween_property(self,"scale",Vector2.ONE*(.95 if is_pressed() else (1.048 if active else 1.)),.10)
    queue_redraw()

func ink(rect:Rect2,atlas:Texture2D,extra:bool,fit:Vector2):
    stamp=ColorRect.new()
    var mat=ShaderMaterial.new()
    mat.shader=preload("res://ui/stamp.gdshader")
    mat.set_shader_parameter("extra_atlas" if extra else "atlas",atlas)
    mat.set_shader_parameter("extra",extra)
    mat.set_shader_parameter("region",Vector4(rect.position.x,rect.position.y,rect.size.x,rect.size.y))
    stamp.material=mat
    stamp.size=rect.size*minf(fit.x/rect.size.x,fit.y/rect.size.y)
    stamp.position=(size-stamp.size)*.5
    stamp.mouse_filter=MOUSE_FILTER_IGNORE
    add_child(stamp)

func nose(index:int):
    if index==0:
        glyph="none"
        return
    stamp=ColorRect.new()
    stamp.material=ShaderMaterial.new()
    stamp.material.shader=preload("res://ui/nose.gdshader")
    stamp.material.set_shader_parameter("nose_id",index)
    stamp.size=Vector2(78,62)
    stamp.position=(size-stamp.size)*.5
    stamp.mouse_filter=MOUSE_FILTER_IGNORE
    add_child(stamp)

func _draw():
    var box=Rect2(Vector2.ZERO,size)
    var mid=size*.5
    var hot=is_hovered()
    var fg=S.NAVY
    if kind=="option":
        var bg=Color("ffdc68") if chosen else (Color("fff7c1") if hot else Color("f9fff4"))
        var rim=Color("568c87")
        S.cap(self,box,bg,fg if chosen or hot else rim,6.,5. if chosen or hot else 3.6)
        if glyph=="none":
            S.icon(self,"none",mid,1.44,fg if chosen else S.SOFT)
        if chosen:
            var p=Vector2(size.x-9,6)
            S.block(self,Rect2(p-Vector2.ONE*15,Vector2.ONE*30),3,fg)
            S.tick(self,p,2.8,Color.WHITE)
    elif kind=="swatch":
        var r=26. if chosen or hot else 24.
        var spot=Rect2(mid-Vector2.ONE*r,Vector2.ONE*r*2)
        if chosen:
            S.block(self,spot.grow(6),7,fg)
            S.block(self,spot.grow(2),6,Color.WHITE)
        S.cap(self,spot,swatch_color,fg if not chosen else Color.WHITE,5.,3.)
        if chosen:
            var check_color=S.INK if swatch_color.get_luminance()>.56 else Color.WHITE
            S.tick(self,mid,3.5,check_color)
    elif kind=="arrow":
        S.cap(self,box.grow(-5),S.GOLD if hot else Color("f4fff3"),fg,9.,5.)
        var arrow=["....##","...###","..###.",".###..","###...",".###..","..###.","...###","....##"]
        if glyph=="next":
            for i in arrow.size(): arrow[i]=arrow[i].reverse()
        S.pixels(self,arrow,mid,5.1,fg)
    elif kind=="tool":
        if hot:
            S.block(self,box.grow(-10),8,Color("ffea9b"))
        if glyph=="dice":
            S.pixels(self,[".#########.","##.......##","#.##...##.#","#.##...##.#","#.........#","#....#....#","#.........#","#.##...##.#","#.##...##.#","##.......##",".#########."],mid,5.4,fg)
        else:
            S.pixels(self,["..#####.....",".##...##....","##.....##...","#...#...#..." if glyph=="zoom" else "#.......#...","#.#####.#...","#...#...#..." if glyph=="zoom" else "#.......#...","##.....##...",".##...###...","..#####.##..",".........##.","..........##","...........#"],mid,5.2,fg)
    else:
        var fs=26
        if kind in ["primary","secondary","random","pill"]:
            var bg=Color("fffcf2")
            if kind=="primary":
                bg=Color("ffdb62") if hot else S.GOLD
                fs=34
            if kind=="secondary":
                bg=Color("fff3cd") if hot else S.PAPER
                fs=31
            if kind=="random":
                bg=Color("ffe6d3") if hot else Color("fffaf0")
                fs=23
            if kind=="pill":
                bg=S.GOLD if chosen else (Color("ffefcf") if hot else S.PAPER)
                fs=32
            S.cap(self,box,bg,fg,7.,3.6)
        elif kind=="link":
            fs=23
            fg=S.RED if hot else S.INK
        var span=S.FONT.get_string_size(label,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x
        if glyph!="" and label.is_empty():
            S.icon(self,glyph,mid,1.51,fg)
        elif glyph!="":
            S.icon(self,glyph,mid-Vector2(.5*span+9,0),1.13 if kind=="primary" else .91,fg)
            mid.x+=18
        if not label.is_empty():
            S.text(self,label,mid,fs,fg,2 if kind=="primary" else 1)
    if has_focus() and not hot and Input.is_key_pressed(KEY_TAB):
        draw_rect(box.grow(5),S.RED,false,2,true)


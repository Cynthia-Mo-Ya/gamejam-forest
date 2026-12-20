@tool
extends Control
signal face_confirmed(configuration:Dictionary)
const Avatar=preload("res://model/avatar.gd")
# Both rows use contiguous slots but keep their original v1 save IDs.
const EYE_IDS=[1,2,3,4,5,6,7,8,10]
const MOUTH_IDS=[1,2,3,4,5,6,7,8]
const MOUTHS=8
const EYES=9
const NOSES=4
const FACE_COUNT=MOUTHS*EYES*NOSES
const Paper=preload("res://ui/page.gd")
const Card=preload("res://ui/card.gd")
const Scrub=preload("res://ui/slider.gd")
const Display=preload("res://ui/display.gd")
const Coin=preload("res://ui/coin.gd")
const Marquee=preload("res://ui/marquee.gd")
const Sounds=preload("res://ui/sound.gd")
const POWER_ON=1.46
const BOOT_END=2.06
const Key=preload("res://ui/shell_button.gd")
const CASE=preload("res://assets/handheld.jpg")
# Coordinates on the original illustration, clockwise from the top left.
const TOP=[Vector2(641,99),Vector2(1220,86),Vector2(1235,431),Vector2(617,443)]
const BOTTOM=[Vector2(390,604),Vector2(1046,580),Vector2(1125,919),Vector2(320,947)]
const PARTS=["face","upper","lower","nose_transform"]
var save_path="user://face.json"
const DEFAULT=Vector3(0,0,1)
const BOUNDS=[Vector3(43,58,1.22),Vector3(37,49,1.25),Vector3(66,49,1.48),Vector3(59,50,1.5)]
@export_range(1,MOUTHS) var initial_mouth:int=3
@export_range(1,EYES) var initial_eyes:int=4
@export_range(1,NOSES) var initial_nose:int=1
@export_range(1,12) var initial_skin:int=4
@export var load_last_face=true
@export var play_startup=true
@export var sound_enabled=true
@export_range(-30.,0.,.5) var sound_db=-4.5
@export_range(0.,1.,.05) var pixel_strength=1.

var sfx=Sounds.new()
var notice_tween:Tween
var coin=Coin.new()
var marquee=Marquee.new()
var clock_seconds=0.
var startup_cover=Control.new()
var mouth:int
var eyes:int
var skin:int
var nose:int
var swatches=[]
var offsets=[DEFAULT,DEFAULT,DEFAULT,DEFAULT]
var tab=0
var editing=false
var dragged=false
var studio=Control.new()
var page=Paper.new()
var sheet=Paper.new()
var top=Display.new()
var bottom=Display.new()
var shell_keys=[]
var preview_keys=Control.new()
var avatar=Avatar.new()
var picker=Control.new()
var adjust=Control.new()
var tiles=[]
var tabs=[]
var sliders=[]
var magnify
var old_zoom=false
var save_tween:Tween

func _set_defaults():
    mouth=clampi(initial_mouth-1,0,MOUTHS-1)
    eyes=clampi(initial_eyes-1,0,EYES-1)
    nose=initial_nose-1 if initial_nose in range(1,NOSES+1) else 0
    skin=initial_skin-1
    offsets.fill(DEFAULT)

func _ready():
    _set_defaults()
    if not Engine.is_editor_hint() and load_last_face: _restore()

    var white=ColorRect.new()
    white.mouse_filter=MOUSE_FILTER_IGNORE
    add_child(white)
    white.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    studio.size=CASE.get_size()
    add_child(studio)
    resized.connect(_layout)
    _layout()
    var art=TextureRect.new()
    art.texture=CASE
    art.mouse_filter=MOUSE_FILTER_IGNORE
    studio.add_child(art)
    studio.add_child(coin)
    coin.gui_input.connect(_coin_input)
    studio.add_child(marquee)
    studio.add_child(top.setup(Vector2i(1000,570),PackedVector2Array(TOP),CASE,true))
    studio.add_child(bottom.setup(Vector2i(1000,510),PackedVector2Array(BOTTOM),CASE))
    for screen in [top,bottom]:
        screen.material.set_shader_parameter("pixel_strength",pixel_strength)
    _build_preview()
    _build_controls()
    _build_keys()
    _pick_skin(skin,false)
    _refresh(false)
    _hotspot(Rect2(267,395,300,73),"开关音效 (M)",_toggle_sound)
    sfx.enabled=sound_enabled
    sfx.level_db=sound_db
    add_child(sfx)
    startup_cover.size=studio.size
    startup_cover.gui_input.connect(_boot_input)
    studio.add_child(startup_cover)
    if play_startup and not Engine.is_editor_hint():
        _restart()
    else:
        _set_clock(POWER_ON+3.1)
    var fiber=ColorRect.new()
    fiber.mouse_filter=MOUSE_FILTER_IGNORE
    fiber.material=ShaderMaterial.new()
    fiber.material.shader=preload("res://ui/paper.gdshader")
    add_child(fiber)
    fiber.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

func _hotspot(rect:Rect2,tip:String,action:Callable):
    var area=Control.new()
    area.position=rect.position
    area.size=rect.size
    area.tooltip_text=tip
    area.mouse_default_cursor_shape=CURSOR_POINTING_HAND
    area.gui_input.connect(func(event):
        if event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and event.pressed:
            action.call()
    )
    studio.add_child(area)

func _toggle_sound():
    sound_enabled=not sound_enabled
    sfx.enabled=sound_enabled
    if sound_enabled: sfx.play("pick")
    else: sfx.stop_all()
    page.notice="音效开" if sound_enabled else "已静音"
    page.queue_redraw()
    if notice_tween: notice_tween.kill()
    notice_tween=create_tween()
    notice_tween.tween_interval(1.1)
    notice_tween.tween_callback(func():page.notice="";page.queue_redraw())

func _restart():
    sfx.stop_all()
    _set_clock(0.)
    sfx.play("power")

func _skip():
    sfx.stop_all()
    _set_clock(BOOT_END)
    sfx.play("pick",1.18,-3.)

func _process(delta:float):
    if Engine.is_editor_hint() or not is_node_ready(): return
    # The first frame may be long while the driver compiles the shaders.
    var previous=clock_seconds
    _set_clock(clock_seconds+minf(.065,delta))
    if previous<.44 and clock_seconds>=.44: sfx.play("static")
    if previous<POWER_ON and clock_seconds>=POWER_ON: sfx.play("boot")

func _set_clock(seconds:float):
    clock_seconds=seconds
    startup_cover.visible=seconds<BOOT_END
    for screen in [top,bottom]:
        screen.material.set_shader_parameter("elapsed",seconds)
    coin.set_clock(seconds-POWER_ON)
    marquee.set_clock(seconds-POWER_ON)

func _coin_input(event:InputEvent):
    if event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and event.pressed:
        _reset_studio()
        _restart()

func _reset_studio():
    # Reset only the working copy. The confirm button owns the save file.
    _set_defaults()
    if save_tween: save_tween.kill()
    if notice_tween: notice_tween.kill()
    page.notice=""
    old_zoom=false
    _show_editor(false)
    _set_tab(0,false)
    avatar.reset_view()
    _sync_zoom_button()
    _pick_skin(skin,false)
    _refresh(false)

func _boot_input(event:InputEvent):
    if event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and event.pressed:
        _skip()

func _input(event:InputEvent):
    if Engine.is_editor_hint() or not event is InputEventKey or not event.pressed or event.echo: return
    if event.keycode==KEY_M:
        _toggle_sound()
        get_viewport().set_input_as_handled()
    elif startup_cover.visible:
        if event.keycode in [KEY_ENTER,KEY_SPACE,KEY_ESCAPE]: _skip()
        get_viewport().set_input_as_handled()
    elif event.keycode==KEY_B:
        _restart()
        get_viewport().set_input_as_handled()

func _build_preview():
    page.upper=true
    page.size=top.canvas_size
    avatar.position=Vector2(40,0)
    avatar.size=Vector2(920,570)
    top.panel.add_child(avatar)
    top.panel.add_child(page)
    var drag=Control.new()
    drag.size=page.size
    drag.mouse_default_cursor_shape=Control.CURSOR_DRAG
    top.panel.add_child(drag)
    drag.gui_input.connect(_on_drag)
    preview_keys.size=page.size
    preview_keys.mouse_filter=MOUSE_FILTER_IGNORE
    top.panel.add_child(preview_keys)
    for i in 2:
        var dir=-1 if i==0 else 1
        var arrow=_add(preview_keys,Rect2(72+762*i,237,94,94),"","prev" if i==0 else "next","arrow",_turn.bind(dir*PI/4),i)
        arrow.accessibility_name="左转" if i==0 else "右转"
    var dice=_add(preview_keys,Rect2(59,41,100,100),"","dice","tool",_shuffle)
    dice.accessibility_name="随机五官和肤色"
    magnify=_add(preview_keys,Rect2(841,41,100,100),"","zoom","tool",_toggle_zoom)
    magnify.accessibility_name="看近点"

func _build_controls():
    sheet.size=bottom.canvas_size
    bottom.panel.add_child(sheet)
    for layer in [picker,adjust]:
        layer.size=sheet.size
        layer.mouse_filter=MOUSE_FILTER_IGNORE
        bottom.panel.add_child(layer)
    var names=[
        ["嘟嘴","抿嘴","吐舌","微张","坏笑","小月牙","浅笑","小撇嘴"],
        ["斜眼","冷静","豆豆眼","瞪大眼","紧张","无辜","点点眼","翻白眼","眯眼笑"],
        Avatar.NOSE_NAMES]
    for part in 3:
        var row=[2,0,1][part]
        var step=834.0/names[part].size()
        var gap=19.0 if part==2 else 11.0
        for slot in names[part].size():
            var i=tiles.size()
            var rect=Rect2(120.5+step*slot+gap*.5,42+121*row,step-gap,94)
            var tile=_add(picker,rect,"","","option",_pick.bind(i),i)
            tile.accessibility_name=names[part][slot]
            if part==2:
                tile.nose(slot)
            else:
                var region=Avatar.MOUTHS[slot] if part==0 else Avatar.EYES[slot]
                var extra=slot>=Avatar.EXTRA_START
                var fit=Vector2(63,69) if part==1 else Vector2([40,50,58,43,61,34,45,27][slot],54)
                tile.ink(region,Avatar.EXTRA_ATLAS if extra else Avatar.ATLAS,extra,fit)
            tiles.append(tile)
    var hues=["红","橙红","橙","橙黄","黄","黄绿","绿","蓝绿","蓝","蓝紫","紫","紫红"]
    for i in Avatar.SKINS.size():
        var dot=_add(picker,Rect2(120+69.5*i,407,69.5,78),"","","swatch",_pick_skin.bind(i),i)
        dot.swatch_color=Avatar.SKINS[i]
        dot.accessibility_name="肤色 "+hues[i]+"色"
        swatches.append(dot)
    for i in 4:
        var slot=[0,1,3,2][i]
        var tab_button=_add(adjust,Rect2(68+219*slot,37,199,67),"整张脸" if i==0 else "",["","eyes","mouth","nose"][i],"pill",_set_tab.bind(i))
        tab_button.accessibility_name=["整张脸","眉眼","嘴巴","鼻子"][i]
        tabs.append(tab_button)
    for i in 3:
        var slide=Scrub.new()
        slide.position=Vector2(203,133+80*i)
        slide.size=Vector2(580,60)
        adjust.add_child(slide)
        slide.value_changed.connect(_change.bind(i))
        sliders.append(slide)
    _add(adjust,Rect2(62,394,257,69),"重置本项","undo","secondary",_reset_part)
    _add(adjust,Rect2(345,394,257,69),"全部重置","","secondary",_reset_all)
    _add(adjust,Rect2(628,394,306,69),"调好了","check","primary",_edit.bind(false))
    adjust.hide()

func _build_keys():
    var locations=[Vector2(1195,668),Vector2(1342,666),Vector2(1261,596),Vector2(1293,736),Vector2(1268,849),Vector2(1397,846)]
    var tips=["左转","右转","看近点","看全身","调整位置 (F2)","保存造型"]
    for i in 6:
        var key=Key.new().setup(locations[i],Vector2(67,66) if i<4 else Vector2(116,81),["left","right","up","down","tweak","save"][i],tips[i])
        key.pressed.connect(_hardware.bind(i))
        studio.add_child(key)
        shell_keys.append(key)
    _update_keys()

func _hardware(i:int):
    if editing:
        match i:
            0,1,2,3:
                var axis=0 if i<2 else 1
                sliders[axis].value+=-2 if i%2==0 else 2
            4: _edit(false)
            5:
                _edit(false,false)
                _save()
    else:
        match i:
            0: _turn(-PI/4)
            1: _turn(PI/4)
            2: _set_zoom(true)
            3: _set_zoom(false)
            4: _edit(true)
            5: _save()

func _update_keys():
    var tips=["向左移","向右移","向上移","向下移","返回 (Esc)","保存造型"] if editing else ["左转","右转","看近点","看全身","调整位置 (F2)","保存造型"]
    shell_keys[4].caption="返回" if editing else "微调"
    shell_keys[5].caption="确认"
    for i in shell_keys.size():
        shell_keys[i].tooltip_text=tips[i]
        shell_keys[i].accessibility_name=tips[i]
        shell_keys[i].queue_redraw()

func _layout():
    var factor=minf(size.x/studio.size.x,size.y/studio.size.y)
    studio.scale=Vector2.ONE*factor
    studio.position=(size-studio.size*factor)*.5

func _add(layer:Control,rect:Rect2,txt:String,symbol:String,kind:String,callback:Callable,id:int=0):
    var btn=Card.new().setup(rect,txt,symbol,kind,id)
    layer.add_child(btn)
    btn.pressed.connect(callback)
    return btn

func _refresh(animate=true):
    avatar.set_expression(mouth,eyes,offsets,nose)
    for i in tiles.size():
        tiles[i].chosen=i==mouth or i==eyes+MOUTHS or i==nose+MOUTHS+EYES
        tiles[i].queue_redraw()
    if animate:
        avatar.pop()
        avatar.turn(0,true)
    page.saved=false
    page.queue_redraw()

func _pick(i:int):
    if i<MOUTHS: mouth=i
    elif i<MOUTHS+EYES: eyes=i-MOUTHS
    else: nose=i-MOUTHS-EYES
    sfx.play("pick",1. if i<MOUTHS else (1.12 if i<MOUTHS+EYES else .90))
    _refresh()

func _pick_skin(index:int,audible:bool=true):
    if audible: sfx.play("color",.91+index*.032)
    skin=index
    avatar.set_skin(skin)
    for i in swatches.size():
        swatches[i].chosen=i==skin
        swatches[i].queue_redraw()
    page.saved=false
    page.queue_redraw()

func _shuffle():
    sfx.play("shuffle")
    var current=mouth+MOUTHS*(eyes+EYES*nose)
    var next=(current+randi_range(1,FACE_COUNT-1))%FACE_COUNT
    mouth=next%MOUTHS
    eyes=floori(float(next)/MOUTHS)%EYES
    nose=floori(float(next)/(MOUTHS*EYES))
    # Choose uniformly from the other swatches. Play the dice sound just once.
    _pick_skin((skin+randi_range(1,swatches.size()-1))%swatches.size(),false)
    _refresh()

func _toggle_zoom():
    _set_zoom(not avatar.zoomed)

func _turn(angle:float):
    sfx.play("turn",.95 if angle<0. else 1.05)
    avatar.turn(angle)

func _set_zoom(active:bool,audible:bool=true):
    if audible and active!=avatar.zoomed: sfx.play("zoom" if active else "back")
    avatar.zoom(active)
    _sync_zoom_button()

func _sync_zoom_button():
    page.queue_redraw()
    magnify.accessibility_name="看全身" if avatar.zoomed else "看近点"
    magnify.glyph="less" if avatar.zoomed else "zoom"
    magnify.queue_redraw()

func _edit(which:bool,audible:bool=true):
    if which==editing: return
    if audible: sfx.play("pick" if which else "back")
    _show_editor(which)
    if which:
        old_zoom=avatar.zoomed
        avatar.turn(0,true)
        _set_tab(0,false)
    _set_zoom(true if which else old_zoom,false)

func _show_editor(which:bool):
    dragged=false
    editing=which
    picker.visible=not which
    adjust.visible=which
    sheet.edit=which
    sheet.queue_redraw()
    preview_keys.visible=not which
    _update_keys()
    page.saved=false

func _set_tab(value:int,audible:bool=true):
    if audible and value!=tab: sfx.play("pick",.93+value*.07)
    tab=value
    for i in 4:
        tabs[i].chosen=i==tab
        tabs[i].queue_redraw()
    for i in 3:
        var slider=sliders[i]
        var lo:float=70. if i==2 else -BOUNDS[tab][i]
        var hi:float=round(BOUNDS[tab][i]*100.) if i==2 else BOUNDS[tab][i]
        slider.set_block_signals(true)
        slider.min_value=lo
        slider.max_value=hi
        slider.value=round(offsets[tab][i]*(100. if i==2 else 1.))
        slider.set_block_signals(false)
        slider.queue_redraw()

func _change(value:float,axis:int):
    sfx.play("tick",.95+.05*axis)
    offsets[tab][axis]=value*.01 if axis==2 else value
    _refresh(false)

func _reset_part():
    sfx.play("back")
    offsets[tab]=DEFAULT
    _set_tab(tab)
    _refresh(false)

func _reset_all():
    offsets.fill(DEFAULT)
    _reset_part()

func _on_drag(event:InputEvent):
    if event is InputEventMouseButton:
        if event.button_index==MOUSE_BUTTON_LEFT: dragged=event.pressed
        if not editing and event.pressed:
            if event.button_index==MOUSE_BUTTON_WHEEL_UP: _set_zoom(true)
            if event.button_index==MOUSE_BUTTON_WHEEL_DOWN: _set_zoom(false)
    if dragged and event is InputEventMouseMotion:
        if editing:
            var scale_factor:float=1000./(Avatar.HEIGHT*1.93*(1.0 if tab==0 else offsets[0].z))
            for i in 2:
                sliders[i].value+=event.relative[i]*scale_factor
        else: avatar.spin(event.relative.x*.012)

func _unhandled_key_input(event:InputEvent):
    if Engine.is_editor_hint() or not event.is_pressed() or event.is_echo():return
    match event.keycode:
        KEY_F2: _edit(not editing)
        KEY_ESCAPE: _edit(false)
        KEY_R:
            if not editing: _shuffle()
        KEY_HOME:
            avatar.turn(0,true)
            sfx.play("turn")

func configuration()->Dictionary:
    var data={"mouth":MOUTH_IDS[mouth],"eyes":EYE_IDS[eyes],"nose":nose+1,"skin":skin+1,"version":1}
    for i in PARTS.size():
        var v:Vector3=offsets[i]
        data[PARTS[i]]=[v.x,v.y,v.z]
    return data

func _save():
    if Engine.is_editor_hint():return
    var data=configuration()
    var f=FileAccess.open(save_path,FileAccess.WRITE)
    if f==null:
        push_error("无法写入 "+save_path)
        return
    f.store_string(JSON.stringify(data,"  "))
    f.close()
    sfx.play("confirm")
    page.notice=""
    avatar.turn(0,true)
    avatar.pop()
    page.saved=true
    page.queue_redraw()
    if save_tween:save_tween.kill()
    save_tween=create_tween()
    save_tween.tween_interval(2.)
    save_tween.tween_callback(func():page.saved=false;page.queue_redraw())
    face_confirmed.emit(data)

func _style_slot(ids:Array,id:int,fallback:int)->int:
    var slot=ids.find(clampi(id,1,10))
    return slot if slot>=0 else fallback-1

func _restore():
    if not FileAccess.file_exists(save_path):return
    var data=JSON.parse_string(FileAccess.get_file_as_string(save_path))
    if not data is Dictionary or data.get("version")!=1:return
    mouth=_style_slot(MOUTH_IDS,int(data.get("mouth",3)),3)
    eyes=_style_slot(EYE_IDS,int(data.get("eyes",4)),4)
    skin=clampi(int(data.get("skin",initial_skin))-1,0,Avatar.SKINS.size()-1)
    # Older portraits included a drawn nose in the second and sixth eye options.
    var original_nose={1:3,5:2}.get(eyes,1)
    # Retired choices must not silently select the last remaining style.
    var stored_nose=int(data.get("nose",original_nose))
    nose=stored_nose-1 if stored_nose>=1 and stored_nose<=NOSES else 0
    for i in PARTS.size():
        var arr=data.get(PARTS[i])
        if arr is Array and arr.size()==3:
            var limit:Vector3=BOUNDS[i]
            offsets[i]=Vector3(arr[0],arr[1],arr[2]).clamp(Vector3(-limit.x,-limit.y,.7),limit)
        else:
            offsets[i]=DEFAULT
    if not data.has("nose") and original_nose!=1:
        offsets[3]=offsets[1]

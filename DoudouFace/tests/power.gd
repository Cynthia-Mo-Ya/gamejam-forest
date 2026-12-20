extends SceneTree

var ui
var errors=[]

func _initialize():
    call_deferred("run")

func check(ok:bool,msg:String):
    if not ok: errors.append(msg)

func panel_sample(bitmap:Image,screen,uv:Vector2)->Color:
    var p=screen.from_panel(uv*screen.canvas_size)
    var pixel=root.get_stretch_transform()*screen.get_global_transform_with_canvas()*p
    return bitmap.get_pixelv(Vector2i(pixel).clamp(Vector2i.ZERO,bitmap.get_size()-Vector2i.ONE))

func capture(seconds:float,key:String):
    ui._set_clock(seconds)
    for i in 3: await RenderingServer.frame_post_draw
    var bitmap=root.get_texture().get_image()
    bitmap.save_png(OS.get_environment("TEMP")+"/deck_"+key+".png")
    return bitmap

func click(point:Vector2):
    for state in [true,false]:
        var event=InputEventMouseButton.new()
        event.button_index=MOUSE_BUTTON_LEFT
        event.pressed=state
        event.position=ui.studio.get_global_transform()*point
        root.push_input(event,true)

func run():
    ui=load("res://main.tscn").instantiate()
    ui.load_last_face=false
    ui.sound_enabled=false
    ui.save_path="user://test_coin_"+str(Time.get_ticks_usec())+".json"
    root.add_child(ui)
    ui.set_process(false)
    var defaults=ui.configuration()
    var preview={}
    for key in ["eyes_box","mouth_box","nose_box","brows","lips","nose_id","skin_rgb"]:
        preview[key]=ui.avatar.mat.get_shader_parameter(key)
    check(ui.startup_cover.visible,"startup should block selection")
    var dark=await capture(.23,"off")
    var snow=await capture(.90,"snow")
    var blank=await capture(1.405,"blank")
    var lit=await capture(2.20,"edge")
    # Compare the two flat poses before the idle gleam crosses the gold.
    var back=await capture(ui.POWER_ON+ui.Coin.TURN*.5,"reverse")
    var front=await capture(ui.POWER_ON+ui.Coin.TURN,"obverse")
    var different=0
    var to_pixel=root.get_stretch_transform()*ui.studio.get_global_transform_with_canvas()
    for y in range(-40,41,2):
        for x in range(-40,41,2):
            var p=Vector2i(to_pixel*(ui.Coin.CENTER+Vector2(x,y)))
            if absf(back.get_pixelv(p).g-front.get_pixelv(p).g)>.12: different+=1
    check(different>100,"the coin repeats the same illustration on both sides")
    # The stroke must extend past the curved symbol at both ends.
    for y in [-42,39]:
        var center=ui.Coin.CENTER+Vector2(-3.-.076*y,y)
        var ink=back.get_pixelv(Vector2i(to_pixel*center)).g
        var gold=back.get_pixelv(Vector2i(to_pixel*(center+Vector2(8,0)))).g
        check(ink<gold-.09,"missing reverse stroke at "+str(y))
    var ready=await capture(4.56,"on")
    for screen in [ui.top,ui.bottom]:
        var min_lum=1.
        var max_lum=0.
        for i in 9:
            var uv=Vector2(.14+.086*i,.39)
            var off=panel_sample(dark,screen,uv).get_luminance()
            var white=panel_sample(blank,screen,uv).get_luminance()
            var lum=panel_sample(snow,screen,uv).get_luminance()
            min_lum=minf(min_lum,lum)
            max_lum=maxf(max_lum,lum)
            check(off<.16 and white>.94,"black then white: %f, %f"%[off,white])
        check(max_lum-min_lum>.12,"static variation")
    check(not ui.startup_cover.visible,"interface restored")
    check(ui.coin.material.get_shader_parameter("power")==1.,"coin light")
    check(ui.marquee.material.get_shader_parameter("elapsed")>0.,"message light")
    ui._set_zoom(true)
    await create_timer(.42).timeout
    var blue=await capture(4.56,"blue")
    click(Vector2(442,327))
    var event=InputEventKey.new()
    event.keycode=KEY_D
    event.pressed=true
    root.push_input(event,true)
    var unchanged=await capture(4.56,"still_blue")
    for screen in [ui.top,ui.bottom]:
        var uv=Vector2(.27,.29)
        for frame in [blue,unchanged]:
            check(panel_sample(frame,screen,uv).get_luminance()>.70,"light LCD")
    for frame in [dark,lit,ready]:
        for y in [299,355]:
            var p=root.get_stretch_transform()*ui.studio.get_global_transform_with_canvas()*Vector2(443,y)
            check(frame.get_pixelv(Vector2i(p)).get_luminance()>.70,"bare shell behind prompt")
    ui._pick(ui.MOUTHS-1)
    ui._pick(ui.MOUTHS+ui.EYES-1)
    ui._pick(ui.tiles.size()-1)
    ui._pick_skin(7)
    ui._edit(true)
    for part in ui.PARTS.size():
        ui._set_tab(part)
        ui.sliders[0].value=8+part
        ui.sliders[1].value=-6-part
        ui.sliders[2].value=110+part
    var before=ui.configuration()
    for part in ui.PARTS:
        check(before[part]!=defaults[part],"adjusted "+part)
    event.keycode=KEY_B
    event.pressed=true
    root.push_input(event,true)
    check(ui.startup_cover.visible,"B to replay")
    event.keycode=KEY_SPACE
    root.push_input(event,true)
    check(not ui.startup_cover.visible and ui.configuration()==before,"B replay preserves adjusted face")
    ui._save()
    var saved=FileAccess.get_file_as_string(ui.save_path)
    ui.avatar.spin(PI/2.)
    check(ui.editing and ui.avatar.zoomed and ui.page.saved and not saved.is_empty(),"reset from close-up editor")
    click(ui.Coin.CENTER+Vector2(60,62))
    check(not ui.startup_cover.visible and ui.configuration()==before,"miss outside coin keeps edits")
    click(ui.Coin.CENTER)
    check(ui.startup_cover.visible and ui.configuration()==defaults,"coin resets style and all transforms before reboot")
    check(not ui.page.saved and not ui.editing and ui.picker.visible and not ui.adjust.visible,"reset exits editor and clears saved hint")
    check(ui.tab==0 and ui.sliders[0].value==0 and ui.sliders[1].value==0 and ui.sliders[2].value==100,"reset slider positions")
    check(not ui.avatar.zoomed and ui.avatar.zoom_amount==0 and ui.avatar.yaw==0 and ui.avatar.rig.scale==Vector3.ONE,"instant view reset")
    click(Vector2(490,655))
    await create_timer(.42).timeout
    check(not ui.startup_cover.visible and ui.configuration()==defaults,"skip without click-through")
    check(not ui.avatar.zoomed and is_zero_approx(ui.avatar.zoom_amount) and is_zero_approx(ui.avatar.yaw),"front full-body view")
    check(ui.swatches[defaults.skin-1].chosen and ui.tiles[defaults.mouth-1].chosen and ui.tiles[ui.MOUTHS+defaults.eyes-1].chosen and ui.tiles[ui.MOUTHS+ui.EYES+defaults.nose-1].chosen,"default selections")
    for key in preview:
        check(ui.avatar.mat.get_shader_parameter(key)==preview[key],"restored preview "+key)
    check(FileAccess.get_file_as_string(ui.save_path)==saved,"coin leaves saved face untouched")
    ui._save()
    ui._shuffle()
    ui._restore()
    check(ui.configuration()==defaults,"confirm saves the reset layout")
    if FileAccess.file_exists(ui.save_path): DirAccess.remove_absolute(ProjectSettings.globalize_path(ui.save_path))
    check(ui.sfx.players.size()==11 and not ui.sfx.enabled,"sound bank and mute")
    event.keycode=KEY_M
    root.push_input(event,true)
    check(ui.sfx.enabled and ui.sfx.players.pick.playing,"M enables audio")
    click(Vector2(330,416))
    check(not ui.sfx.enabled and not ui.sfx.players.pick.playing,"speaker mutes audio")
    # Give the dummy mixer a cycle to retire the playback before engine shutdown.
    ui.queue_free()
    await create_timer(.2).timeout
    print("BOOT ",root.size," black, static, white, backlight, coin reset, replay, skip, blue LCD, sound. Errors: ",errors)
    quit(0 if errors.is_empty() else 1)

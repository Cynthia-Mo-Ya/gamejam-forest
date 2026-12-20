extends SceneTree

var ui
var received={}
var problems=[]

func _initialize():
    call_deferred("run")

func check(ok:bool,what:String):
    if not ok: problems.append(what)

func shot(key:String):
    await create_timer(.42).timeout
    await RenderingServer.frame_post_draw
    root.get_texture().get_image().save_png(OS.get_environment("TEMP")+"/deck_"+key+".png")

func mouse(point:Vector2,down:bool):
    var ev=InputEventMouseButton.new()
    ev.button_index=MOUSE_BUTTON_LEFT
    ev.pressed=down
    ev.position=point
    root.push_input(ev,true)

func click_at(point:Vector2):
    mouse(point,true)
    mouse(point,false)
    await process_frame

func move_pointer(a:Vector2,b:Vector2):
    mouse(a,true)
    var motion=InputEventMouseMotion.new()
    motion.button_mask=MOUSE_BUTTON_MASK_LEFT
    motion.position=b
    motion.relative=b-a
    root.push_input(motion,true)
    mouse(b,false)
    await process_frame

func art(p:Vector2)->Vector2:
    return ui.studio.get_global_transform()*p

func on_screen(screen,p:Vector2)->Vector2:
    return screen.get_global_transform()*screen.from_panel(p)

func tile(i:int):
    await click_at(on_screen(ui.bottom,ui.tiles[i].get_rect().get_center()))

func run():
    ui=load("res://main.tscn").instantiate()
    ui.load_last_face=false
    ui.sound_enabled=false
    ui.play_startup=false
    ui.save_path="user://test_face_"+str(Time.get_ticks_usec())+".json"
    root.add_child(ui)
    await shot("main")
    var original=ui.configuration()
    var eye_start=ui.MOUTHS
    var nose_start=ui.MOUTHS+ui.EYES
    check(ui.tiles.size()==21 and ui.FACE_COUNT==288,"8 mouths, 9 eyes, 4 nose choices")
    for screen in [ui.top,ui.bottom]:
        for x in [0.,.23,.74,1.]:
            for y in [0.,.39,.68,1.]:
                var p=screen.canvas_size*Vector2(x,y)
                check(screen.to_panel(screen.from_panel(p)).distance_to(p)<.01,"projection")
    # Click points measured on the artwork, independent of the UI transform.
    await click_at(art(Vector2(487,650)))
    check(ui.eyes==0,"upper left tile")
    await click_at(art(Vector2(1000,628)))
    check(ui.eyes==8 and ui.configuration().eyes==10 and ui.tiles[eye_start+8].accessibility_name=="眯眼笑","upper right tile")
    await click_at(art(Vector2(990,710)))
    check(ui.nose==3,"last nose")
    await click_at(art(Vector2(1030,786)))
    check(ui.mouth==7 and ui.configuration().mouth==8 and ui.tiles[7].accessibility_name=="小撇嘴","last mouth")
    await click_at(art(Vector2(1045,872)))
    check(ui.skin==11,"last swatch")
    await click_at(art(Vector2(310,900)))
    check(ui.skin==11 and not ui.editing,"outside screen")
    await tile(ui.MOUTH_IDS.find(original.mouth))
    await tile(eye_start+ui.EYE_IDS.find(original.eyes))
    await tile(nose_start+original.nose-1)
    var samples=[]
    for i in 12:
        await click_at(on_screen(ui.bottom,ui.swatches[i].get_rect().get_center()))
        await RenderingServer.frame_post_draw
        check(ui.skin==i and ui.configuration().skin==i+1,"skin %s"%i)
        check(ui.swatches.filter(func(s):return s.chosen).size()==1 and ui.swatches[i].chosen,"selected %s"%i)
        var sample=ui.avatar.get_child(0).get_texture().get_image().get_pixel(460,290)
        check(sample.a>.95 and not samples.has(sample),"body preview %s"%i)
        samples.append(sample)
    check(ui.configuration().mouth==original.mouth and ui.configuration().eyes==original.eyes and ui.nose+1==original.nose,"skin preserves face")
    await click_at(art(Vector2(1155,252)))
    await create_timer(.36).timeout
    check(abs(ui.avatar.yaw-PI/4)<.025,"preview arrow")
    await click_at(art(Vector2(1194,670)))
    await create_timer(.36).timeout
    check(abs(ui.avatar.yaw)<.03,"hardware left")
    await move_pointer(art(Vector2(848,265)),art(Vector2(1005,261)))
    check(abs(ui.avatar.yaw)>2.7,"turn by dragging")
    await click_at(art(Vector2(831,879)))
    check(abs(ui.avatar.yaw)>2.7 and ui.skin==7,"skin preserves rotation")
    await shot("back")
    await click_at(art(Vector2(1261,596)))
    check(ui.avatar.zoomed,"up zoom")
    await click_at(art(Vector2(1293,736)))
    check(not ui.avatar.zoomed,"down zoom")
    await click_at(art(Vector2(1157,143)))
    check(ui.avatar.zoomed,"magnifier")
    for i in ui.MOUTHS:
        await tile(i)
        for j in ui.EYES:
            await tile(j+eye_start)
            for k in ui.NOSES:
                await tile(k+nose_start)
                check(ui.mouth==i and ui.eyes==j and ui.nose==k,"face %d/%d/%d"%[i,j,k])
                check(ui.tiles[i].chosen and ui.tiles[j+eye_start].chosen and ui.tiles[k+nose_start].chosen,"selected tiles")
                check(ui.avatar.mat.get_shader_parameter("extra_eyes")==(j>=6),"eye sheet")
                check(ui.avatar.mat.get_shader_parameter("extra_mouth")==(i>=6),"mouth sheet")
                check(ui.avatar.mat.get_shader_parameter("lips").x==ui.avatar.MOUTHS[i].position.x,"lip region")
                check(ui.avatar.mat.get_shader_parameter("brows").x==ui.avatar.EYES[j].position.x,"eye region")
                check(ui.avatar.mat.get_shader_parameter("nose_id")==k,"nose style")
    await tile(nose_start)
    for i in range(6,ui.MOUTHS):
        await tile(i)
        await tile(eye_start+i)
        await shot("extra"+str(i+1))
    await tile(2)
    await tile(eye_start+3)
    await tile(nose_start+3)
    await shot("zoom")
    await click_at(art(Vector2(1268,849)))
    check(ui.editing and ui.avatar.zoomed,"edit mode")
    for i in [0,1,2,3]:
        await click_at(on_screen(ui.bottom,ui.tabs[i].get_rect().get_center()))
        check(ui.tab==i,"tab %s"%i)
    await shot("edit")
    await click_at(on_screen(ui.bottom,Vector2(567,243)))
    check(ui.offsets[3].y>0,"slider change")
    await move_pointer(on_screen(ui.top,Vector2(490,281)),on_screen(ui.top,Vector2(506,286)))
    check(ui.offsets[3].x>0 and ui.offsets[1]==Vector3(0,0,1),"drag nose alone")
    await click_at(on_screen(ui.bottom,Vector2(183,426)))
    check(ui.offsets[3]==Vector3(0,0,1),"reset")
    await click_at(art(Vector2(1342,666)))
    check(ui.offsets[3].x==2,"hardware right in edit mode")
    await click_at(on_screen(ui.bottom,Vector2(780,426)))
    check(not ui.editing and ui.avatar.zoomed,"exit adjustment")
    await click_at(art(Vector2(705,151)))
    check(ui.mouth!=2 or ui.eyes!=3 or ui.nose!=3,"random")
    check(ui.skin!=7 and ui.swatches[ui.skin].chosen,"dice changes skin")
    var rolled_skin=ui.skin
    var roll_key=InputEventKey.new()
    roll_key.keycode=KEY_R
    roll_key.pressed=true
    root.push_input(roll_key,true)
    await process_frame
    check(ui.skin!=rolled_skin and ui.swatches[ui.skin].chosen,"R changes skin")
    rolled_skin=ui.skin
    await shot("shuffled")
    await tile(ui.MOUTHS-1)
    await tile(eye_start+8)
    await tile(nose_start+3)
    ui.face_confirmed.connect(func(data): received=data)
    await click_at(art(Vector2(1397,846)))
    check(ui.page.saved and not received.is_empty(),"confirm")
    await shot("saved")
    var other=load("res://main.tscn").instantiate()
    other.play_startup=false
    other.sound_enabled=false
    other.save_path=ui.save_path
    root.add_child(other)
    check(other.configuration()==received,"saved config")
    check(other.mouth==7 and other.eyes==8 and other.tiles[7].chosen and other.tiles[eye_start+8].chosen,"saved extra eyes and mouth")
    check(other.skin==rolled_skin and other.swatches[rolled_skin].chosen,"saved randomized skin")
    check(other.nose==3 and other.offsets[3].x==2,"saved nose and position")
    for retired in [["eyes",9],["mouth",9],["mouth",10]]:
        var feature=retired[0]
        var previous_face=received.duplicate(true)
        previous_face[feature]=retired[1]
        var old_save=FileAccess.open(ui.save_path,FileAccess.WRITE)
        old_save.store_string(JSON.stringify(previous_face))
        old_save.close()
        other._restore()
        previous_face[feature]=original[feature]
        check(other.configuration()==previous_face,"retired %s %d resets only itself"%retired)
    for retired in [5,6]:
        var older=received.duplicate(true)
        older.nose=retired
        var old_file=FileAccess.open(ui.save_path,FileAccess.WRITE)
        old_file.store_string(JSON.stringify(older))
        old_file.close()
        other._restore()
        older.nose=1
        check(other.configuration()==older,"retired nose %d loads as none"%retired)
    for i in 100:
        var previous=other.skin
        other._shuffle()
        check(other.configuration().eyes in ui.EYE_IDS and other.configuration().mouth in ui.MOUTH_IDS,"random excludes retired options")
        check(other.nose>=0 and other.nose<4,"random valid nose")
        check(other.skin!=previous and other.skin>=0 and other.skin<12,"random new skin")
        var expected=other.avatar.SKINS[other.skin]
        check(other.avatar.mat.get_shader_parameter("skin_rgb")==Vector3(expected.r,expected.g,expected.b),"random skin on model")
        check(other.swatches[other.skin].chosen and other.swatches.filter(func(s):return s.chosen).size()==1,"one selected skin")
    var legacy=ui.configuration().duplicate(true)
    for key in ["skin","nose","nose_transform"]: legacy.erase(key)
    legacy.eyes=2
    legacy.upper=[2,4,1.1]
    var f=FileAccess.open(ui.save_path,FileAccess.WRITE)
    f.store_string(JSON.stringify(legacy))
    f.close()
    other._restore()
    check(other.skin+1==other.initial_skin and other.eyes==1 and other.mouth==ui.mouth,"legacy save")
    check(other.nose==2 and other.offsets[3]==other.offsets[1],"legacy nose")
    if FileAccess.file_exists(ui.save_path): DirAccess.remove_absolute(ProjectSettings.globalize_path(ui.save_path))
    print("TEST ",root.size," perspective, 12 skins, ",ui.FACE_COUNT," faces, controls, sliders, drag, save, reload, legacy. Failures: ",problems.size()," ",problems.slice(0,12))
    quit(0 if problems.is_empty() else 1)

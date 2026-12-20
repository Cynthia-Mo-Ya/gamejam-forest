@tool
extends Node

# Short, original one-shots. Keep the handheld independent of the game's music
# and of the operating system volume, even when this scene is embedded.
const CLIPS={
    "power":preload("res://audio/power.wav"),
    "static":preload("res://audio/static.wav"),
    "boot":preload("res://audio/boot.wav"),
    "pick":preload("res://audio/pick.wav"),
    "color":preload("res://audio/color.wav"),
    "shuffle":preload("res://audio/shuffle.wav"),
    "turn":preload("res://audio/turn.wav"),
    "zoom":preload("res://audio/zoom.wav"),
    "back":preload("res://audio/back.wav"),
    "tick":preload("res://audio/tick.wav"),
    "confirm":preload("res://audio/confirm.wav")
}
var enabled=true
var level_db=-4.5
var players={}
var last_tick=-1000

func _ready():
    if Engine.is_editor_hint(): return
    for id in CLIPS:
        var player=AudioStreamPlayer.new()
        player.name="SFX_"+id
        player.stream=CLIPS[id]
        player.max_polyphony=1
        add_child(player)
        players[id]=player

func stop_all():
    for player in players.values(): player.stop()

func play(id:String,pitch:float=1.,gain_db:float=0.):
    if not enabled or Engine.is_editor_hint() or not is_inside_tree(): return
    # A diagonal drag updates both axes several times per frame.
    if id=="tick":
        var now=Time.get_ticks_msec()
        if now-last_tick<82: return
        last_tick=now
    var player:AudioStreamPlayer=players[id]
    player.pitch_scale=pitch
    player.volume_db=level_db+gain_db
    player.play()

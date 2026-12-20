@tool
extends Control
const S=preload("res://ui/sketch.gd")
var edit=false
var saved=false
var upper=false
var notice=""

func _ready():
    mouse_filter=MOUSE_FILTER_IGNORE

func _draw():
    if upper:
        if not notice.is_empty():
            S.block(self,Rect2(49,449,184,63),8.,S.GOLD)
            S.text(self,notice,Vector2(141,481),31,S.INK)
        elif saved:
            S.block(self,Rect2(49,449,184,63),8.,S.NAVY)
            S.tick(self,Vector2(82,481),3.0,S.GOLD)
            S.text(self,"已保存",Vector2(155,481),32,Color.WHITE)
        return
    var line=S.AQUA
    var fg=S.NAVY
    if not edit:
        for i in 3:
            S.icon(self,["eyes","nose","mouth"][i],Vector2(75,89+121*i),1.68,fg)
        S.icon(self,"palette",Vector2(75,446),1.59,fg)
        draw_dashed_line(Vector2(53,395),Vector2(949,395),line,3,11,true,true)
    else:
        for i in 3:
            S.text(self,["左右","上下","大小"][i],Vector2(119,163+i*80),34,fg)
        draw_dashed_line(Vector2(60,371),Vector2(931,371),line,3,11,true,true)

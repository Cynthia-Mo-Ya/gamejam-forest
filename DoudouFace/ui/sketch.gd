@tool
extends RefCounted
const INK=Color("312b26")
const SOFT=Color("80786a")
const RED=Color("f36748")
const GOLD=Color("ffcb4a")
const PAPER=Color("fffdf5")
const FONT=preload("res://assets/Kuaile.ttf")
const NAVY=Color("233e47")
const AQUA=Color("68b3ac")

# Stepped corners and a two-tone bevel, drawn in the screen's local pixel grid.
static func block(c:CanvasItem,r:Rect2,k:float,color:Color):
    var a=r.position
    var b=r.end
    c.draw_rect(Rect2(a.x,a.y+k*2,r.size.x,r.size.y-k*4),color)
    for y in [a.y+k,b.y-k*2]:
        c.draw_rect(Rect2(a.x+k,y,r.size.x-2*k,k),color)
    for y in [a.y,b.y-k]:
        c.draw_rect(Rect2(a.x+2*k,y,r.size.x-4*k,k),color)

static func cap(c:CanvasItem,r:Rect2,fill:Color,border:Color,unit:float,edge:float):
    var down=Vector2(0,unit)
    block(c,Rect2(r.position+down,r.size),unit,border)
    block(c,r,unit,border)
    var inner=r.grow(-edge)
    block(c,inner,unit*.88,fill.darkened(.17))
    block(c,Rect2(inner.position,inner.size-down),unit*.88,fill)
    c.draw_rect(Rect2(inner.position+Vector2(unit*1.8,0),Vector2(inner.size.x-3.6*unit,unit*.73)),fill.lightened(.56))

static func pixels(c:CanvasItem,pattern:Array,mid:Vector2,unit:float,col:Color):
    var start=mid-Vector2(pattern[0].length(),pattern.size())*unit*.5
    for y in pattern.size():
        for x in pattern[y].length():
            if pattern[y][x]=="#":
                c.draw_rect(Rect2(start+Vector2(x,y)*unit,Vector2.ONE*unit),col)

static func tick(c:CanvasItem,mid:Vector2,unit:float,col:Color):
    pixels(c,["......##",".....###","....###.","##.###..","#####...",".###....","..#....."],mid,unit,col)

static func path(c:CanvasItem,pts:Array,col:Color=INK,width=3.0):
    c.draw_polyline(PackedVector2Array(pts),col,width,true)
    for p in [pts.front(),pts.back()]:
        c.draw_circle(p,width*.5,col,true,-1,true)

static func shape(c:CanvasItem,box:Rect2,r:float,fill:Color,border=INK,width:float=3,seed_value=1.0,rough=1.0):
    var points=PackedVector2Array()
    var a=box.position
    var b=box.end
    var centers=[a+Vector2(r,r),Vector2(b.x-r,a.y+r),b-Vector2(r,r),Vector2(a.x+r,b.y-r)]
    for i in 4:
        for j in 10:
            var ang=PI+i*PI/2+j*PI/18
            var p:Vector2=centers[i]+Vector2.from_angle(ang)*(r+rough*.5*sin(seed_value+i*2+j*.46))
            points.append(p)
        var end:Vector2=centers[(i+1)%4]+Vector2.from_angle(PI+(i+1)*PI/2)*r
        var start=points[-1]
        var count=floori(start.distance_to(end)/19.0)
        for k in range(1,count):
            var point=start.lerp(end,float(k)/count)
            point+=Vector2.from_angle(PI+(i+1)*PI/2)*rough*.65*sin(seed_value+i*7+k*.92)
            points.append(point)
    if fill.a>0: c.draw_colored_polygon(points,fill)
    if width>0:
        points.append(points[0])
        c.draw_polyline(points,border,width,true)

static func text(c:CanvasItem,word:String,mid:Vector2,sz:int,col=INK,stroke=1):
    var p=mid+Vector2(-FONT.get_string_size(word,HORIZONTAL_ALIGNMENT_LEFT,-1,sz).x*.5,(FONT.get_ascent(sz)-FONT.get_descent(sz))*.5)
    if stroke: c.draw_string_outline(FONT,p,word,HORIZONTAL_ALIGNMENT_LEFT,-1,sz,stroke,col)
    c.draw_string(FONT,p,word,HORIZONTAL_ALIGNMENT_LEFT,-1,sz,col)

static func star(c:CanvasItem,p:Vector2,r:float,color=GOLD,w=2.8):
    var pts=PackedVector2Array()
    for i in 40:
        var a=i*TAU/40
        pts.append(p+Vector2(sign(cos(a))*pow(abs(cos(a)),3),sign(sin(a))*pow(abs(sin(a)),3)*1.16)*r)
    c.draw_colored_polygon(pts,color)
    pts.append(pts[0])
    c.draw_polyline(pts,INK,w,true)

static func icon(c:CanvasItem,key:String,p:Vector2,k:float=1,col=INK):
    c.draw_set_transform(p,0,Vector2(k,k))
    match key:
        "check":
            path(c,[Vector2(-10,0),Vector2(-3,7),Vector2(11,-8)],col,4)
        "prev","next":
            var s=1 if key=="prev" else -1
            path(c,[Vector2(6*s,-13),Vector2(-7*s,0),Vector2(6*s,13)],col,5)
        "mouth":
            c.draw_colored_polygon(PackedVector2Array([Vector2(-15,-6),Vector2(0,-4),Vector2(15,-6),Vector2(11,3),Vector2(5,10),Vector2(-4,10),Vector2(-12,2)]),RED)
            c.draw_arc(Vector2(0,-5),15,0,PI,24,col,3,true)
            path(c,[Vector2(-16,-6),Vector2(-7,-4),Vector2(7,-4),Vector2(16,-6)],col,3)
            c.draw_arc(Vector2(0,11),8,3.6,5.83,12,col,2,true)
        "eyes":
            for i in [-1,1]:
                c.draw_set_transform(p+Vector2(i*8*k,0),.09,Vector2(k*.72,k))
                c.draw_circle(Vector2.ZERO,11,Color.WHITE,true,-1,true)
                c.draw_circle(Vector2.ZERO,11,col,false,3,true)
                c.draw_circle(Vector2(3,1),5,INK if col.get_luminance()>.5 else col,true,-1,true)
        "nose":
            path(c,[Vector2(-2,-13),Vector2(-4,-6),Vector2(-9,1),Vector2(-9,4),Vector2(-5,6),Vector2(1,6),Vector2(3,9)],col,3.2)
            path(c,[Vector2(7,5),Vector2(10,3),Vector2(10,0)],col,3.)
        "none":
            c.draw_circle(Vector2.ZERO,12,col,false,2.7,true)
            path(c,[Vector2(-8,8),Vector2(8,-8)],col,2.7)
        "palette":
            var contour=PackedVector2Array()
            for i in 52:
                var a=i*TAU/52
                var notch=exp(-pow((a-.46)/.42,2))
                contour.append(Vector2(16*cos(a),14*sin(a))*(1.-.51*notch))
            c.draw_colored_polygon(contour,Color("ffe4b5"))
            contour.append(contour[0])
            c.draw_polyline(contour,col,2.6,true)
            c.draw_circle(Vector2(1,5),2.25,col,true,-1,true)
            c.draw_circle(Vector2(-9,2),3.1,RED,true,-1,true)
            c.draw_circle(Vector2(-5,-6),3.1,Color("53aa83"),true,-1,true)
            c.draw_circle(Vector2(5,-6),3.1,Color("4885cf"),true,-1,true)
        "dice":
            c.draw_set_transform(p,-.22,Vector2(k,k))
            shape(c,Rect2(-12,-12,24,24),5,Color.WHITE,col,2.6,3,.3)
            for v in [Vector2(-6,-6),Vector2(6,6),Vector2(-6,6),Vector2(6,-6),Vector2.ZERO]:c.draw_circle(v,2.1,col,true,-1,true)
        "sliders":
            for i in 3:
                var y=i*9-9
                path(c,[Vector2(-13,y),Vector2(13,y)],col,2.8)
                var t=Vector2([-5,6,-3][i],y)
                c.draw_circle(t,3.9,GOLD,true,-1,true)
                c.draw_circle(t,3.9,col,false,2.2,true)
        "zoom","less":
            c.draw_circle(Vector2(-3,-3),10,col,false,3,true)
            path(c,[Vector2(5,5),Vector2(13,13)],col,4)
            c.draw_line(Vector2(-8,-3),Vector2(2,-3),col,2,true)
            if key=="zoom":c.draw_line(Vector2(-3,-8),Vector2(-3,2),col,2,true)
        "rotate","undo":
            c.draw_set_transform(p,0,Vector2(k,k*(.54 if key=="rotate" else 1.)))
            c.draw_arc(Vector2.ZERO,13,-1.42,3.95,32,col,3.3,true)
            path(c,[Vector2(-11,-18),Vector2(-10,-8),Vector2(-1,-8)],col,3.2)
        "back":
            path(c,[Vector2(0,-10),Vector2(-11,0),Vector2(0,10)],col,3.2)
            path(c,[Vector2(-11,0),Vector2(12,0)],col,3.2)
    c.draw_set_transform(Vector2.ZERO)


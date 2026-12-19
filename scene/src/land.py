"""Road-free valley, river cuts, ramps, ground, bridges and landmarks."""
import math, random
from math import sin,cos,pi,exp,hypot,atan2
from functools import lru_cache
from mountain import elevation

R=random.Random(86)
MAP_W, MAP_H, TOWN_DX = 192, 128, 0
def smooth(t):
    v=max(0,min(1,t))
    return v*v*(3-2*v)

def active(t,lo,hi,fall):
    return smooth((t-lo)/fall)*smooth((hi-t)/fall)

def road_mid(x):
    if x<65:return 100
    if x<77:return 100-(x-65)/6
    if x<90:return 98+(x-77)*3/13
    return 101

def bump(x,y):
    d=y-road_mid(x)
    crest=3.1*exp(-((x-76)/6.4)**2)
    ripple=.16*exp(-((x-83)/4)**2)*sin((x-76)*2.1)
    rise=active(x,54,96,9)*(crest+ripple)*(.27+.73*smooth((3.9-d)/7.8))
    # North half of the approach to the ford. A truck can pass on the south.
    lip=active(x,110,118,4)*1.02*smooth((.6-d)/3.6)
    return (rise+lip)*active(d,-12,13,7)

def setup(data):
    global axis, MAP_W, MAP_H, TOWN_DX
    axis=data['river_axis']
    MAP_W, MAP_H = int(data.get('width',192)), int(data.get('height',128))
    TOWN_DX = data.get('nodes',{}).get('T',{}).get('x',154)-154
    river_x.cache_clear()

@lru_cache(maxsize=None)
def river_x(y):
    for (ax,ay),(bx,by) in zip(axis,axis[1:]):
        if y<=by:return ax+(bx-ax)*(y-ay)/(by-ay)
    return axis[-1][0]

def ground(x,y):
    # The mountain owns its absolute height map; the original valley remains
    # untouched to the west of its foothill seam.
    if x>=220:return elevation(x,y)
    d=abs(x-river_x(y))
    ford=active(y,93,109,4)
    if d<12:
        ford=1-smooth((abs(y-101)-5)/4)
        return -(1-smooth((d-5.4)/2.6))*1.56*(1-ford)-.82*ford*(1-smooth((d-2)/10))
    if 142+TOWN_DX<x<MAP_W-2 and 21<y<114:return 0.
    z=active(x,1,124,19)*active(y,0,82,12)
    floor=1.28+.76*sin(x*.102+y*.085)+.5*cos(y*.178-x*.047)
    floor+=3.95*exp(-((x-32)/23)**2-((y-25)/17)**2)
    floor+=2.2*exp(-((x-69)/36)**2-((y-15)/12)**2)
    floor*=.18+.82*smooth((hypot(x-84,y-70)-9)/10)
    z*=floor*smooth((d-8)/7)
    return z+bump(x,y)+active(y,111,176,14)*active(x,0,166,19)*(1.65+.85*sin(x*.09+y*.13)+.46*cos(x*.16-y*.08))

def terrain(m,data):
    setup(data)
    m.group('Terrain_Valley',(MAP_W/2,MAP_H/2,0))
    # Increase sampling on the banks and the uneven south lane.
    xs=sorted(set(range(0,MAP_W+1,2))|set(range(55,151)))
    ys=sorted(set(range(0,MAP_H+1,2))|set(range(88,113)))
    pts={(x,y):(x,y,ground(x,y)) for x in xs for y in ys}
    for x,xx in zip(xs,xs[1:]):
        for y,yy in zip(ys,ys[1:]):
            d=abs(x-river_x(y))
            v=.55*sin(x*.18+y*.08)+.35*cos(y*.28-x*.05)+.14*sin(x*.63-y*.5)+R.uniform(-.1,.1)
            colors=['#B98F46','#C79B48','#D0A448','#D6AB51','#DEB356','#E5BC62']
            if d<7.5:colors=['#CFB87B','#D7BF85','#E5CE92']
            elif hypot(x-84,y-70)<12:colors=['#DBA747','#E1AD4E','#EEBD64']
            elif x<124 and y<77:colors=['#8A833E','#979143','#A99A42','#B9A148','#CFAC4A']
            if 142+TOWN_DX<=x<MAP_W-4 and 40<=y<111:colors=['#E5C289','#EAC891','#EBCD97','#EFD19D']
            if 9<=x<43 and 81<=y<112:colors=['#B6C866','#BCCD70','#BDD775']
            c=colors[round(max(0,min(1,(v+1)/2))*(len(colors)-1))]
            p=[pts[x,y],pts[xx,y],pts[xx,yy],pts[x,yy]]
            m.face(p[:3],c);m.face([p[0],p[2],p[3]],c)
    m.group('Terrain_Soil')
    rim=[(x,0) for x in xs]+[(MAP_W,y) for y in ys[1:]]+[(x,MAP_H) for x in reversed(xs[:-1])]+[(0,y) for y in reversed(ys[1:-1])]
    for i,p in enumerate(rim):
        a,b=rim[i-1],p
        m.face([(*a,-5.2),(*b,-5.2),pts[b],pts[a]],'#866649')
    m.face([(*a,-5.2) for a in rim[::-1]],'#745039')
    m.group('River_Water')
    for y in range(MAP_H):
        a,b=river_x(y),river_x(y+1)
        m.face([(a-7.18,y,-.70),(a+7.18,y,-.70),(b+7.18,y+1,-.70),(b-7.18,y+1,-.70)],'#42B7C5' if not 96<=y<106 else '#75CFC9')
        for _ in range(2):
            x=a+R.uniform(-5.6,5.6)
            m.box((x,y+.2,-.69),(R.uniform(.25,1.2),.09,.02),R.choice(['#91DACC','#B0EAD8','#66D8D7']))
    for i in range(64):
        y=R.uniform(1,MAP_H-1)
        if min(abs(y-s) for s in (51,72,101))<6:continue
        x=river_x(y)+R.choice([-1,1])*R.uniform(4.8,6.1)
        r=R.uniform(.35,1.16)
        m.ball((x,y,-.73),(r,r*.7,r*.43),'#95A091',6,3)
    # Ford stones follow the data river rather than the former x=120 crossing.
    for i in range(17):
        yy=R.choice([96.8,105.2])
        m.ball((river_x(yy)+R.uniform(-6.8,6.8),yy,-.61),(.5,.32,.25),'#C9BC97',6,3)

def roads(m,data):
    town_dx=data.get('nodes',{}).get('T',{}).get('x',154)-154
    m.group('Roads_Outer')
    for k,e in data['edges'].items():
        w=e['width']
        for a,b in zip(e['path'],e['path'][1:]):
            vx,vy=b[0]-a[0],b[1]-a[1]
            length=hypot(vx,vy)
            segments=math.ceil(length/.6)
            slices=10
            ring=None
            for i in range(segments+1):
                row=[]
                for j in range(slices+1):
                    off=(j/slices-.5)*w
                    x=a[0]+vx*i/segments-vy*off/length
                    y=a[1]+vy*i/segments+vx*off/length
                    z=ground(x,y)+.048
                    if 96<=y<=106 and abs(x-river_x(y))<8:z=min(z,-.73)
                    row.append((x,y,z))
                if ring:
                    for j in range(slices):
                        c='#BD935D' if j in [0,slices-1] else '#A88158'
                        m.face([ring[j],row[j],row[j+1],ring[j+1]],c)
                ring=row
            if k not in ('WJ','JS','SG','MT','UT','QM','NU') or a[0] in (144,146,151,152,143,99):
                x,y=a
                if k not in ('HE','HW') and abs(x-river_x(y))>9:
                    m.cyl((x,y,ground(x,y)+.011),w/2,.065,'#AE875D',18)
    # Clearly readable unloading court, open access around it.
    m.group('Market_Scale')
    market=data['nodes']['T']; mx,my=market['x'],market['y']; mz=ground(mx,my)
    m.cyl((mx,my,mz+.017),8.45,.103,'#D5A564',36)
    m.cyl((mx,my,mz+.078),7.81,.022,'#E5B776',36)
    for i in range(20):
        a=pi*i/10
        m.box((mx+7.97*cos(a),my+7.97*sin(a),mz+.094),(.22,1.32,.04),'#FFF0B5',i*18)
    # The road mesh follows the long chase paths. These two solid decks keep its
    # river portions drivable: cargo is 14 m clear, foot bridge is 7 m clear,
    # both have a 22 m crossing measured along X.
    u=data['nodes']['U']; mid=data['nodes']['M']
    for x,y,w,k in [(u['x'],u['y'],14,'Freight'),(mid['x'],mid['y'],7,'Foot')]:
        m.group('Bridge_'+k)
        for side in [-1,1]:
            yy=y+side*w*.5
            m.box((x,yy,-.16),(22,.34,.44),'#77432A')
            for j in range(8):
                xx=x-11+22*j/7
                m.cyl((xx,yy,.17),.185,2.03,'#77432A',8)
                m.cyl((xx,yy,1.20),.205,.135,'#FFDC82',8)
                if j<6:
                    if k=='Freight':
                        m.box((xx+11/7,yy,.9),(22/7+.1,.2,.21),'#A65732')
                        m.beam((xx,yy,.22),(xx+22/7,yy,.94),.12,'#995134')
                    else:
                        for t in [.6,1.04]:
                            m.rod((xx,yy,t),(xx+11/7,yy,t-.17),.047,'#775738',6)
                            m.rod((xx+11/7,yy,t-.17),(xx+22/7,yy,t),.047,'#775738',6)
        for j in range(37):
            m.box((x-10.7+22*j/36,y,-.023),(22/36+.03,w,.255),R.choice(['#C2834E','#D59C5B','#DAA565','#D59853']))
    m.group('Road_SlopeSigns')
    # Only roadside western markers remain here; the old east-side coordinates
    # would now sit in the middle of the extended pursuit routes.
    for x,y in [(61,95),(89,96),(114,96),(42,86)]:
        z=ground(x,y)
        m.cyl((x,y,z+1.55),.105,3.6,'#855230',7)
        for j in (0,1):
            m.box((x,y,z+.53+j*.56),(.24,.24,.25),'#F2DB91')
        if x in [61,89,114]:
            m.box((x,y,z+2.7),(.2,1.85,1.85),'#EE9C33')
            for s in [-1,1]:
                m.beam((x+.12*s,y-.74,z+2.29),(x+.12*s,y+.63,z+3.07),.19,'#69362A')
        else:
            m.face([(x,y,z+2.26),(x+2.44,y+.33,z+2.85),(x,y,z+3.35)],'#E64A33')
            m.face([(x,y,z+3.35),(x+2.44,y+.33,z+2.85),(x,y,z+2.26)],'#E64A33')
    # Edge reflectors at the crest. The south shoulder has less cross slope.
    for x in range(59,93,3):
        for sign in [-1,1]:
            y=road_mid(x)+sign*3.7
            z=ground(x,y)
            m.cyl((x,y,z+.25),.092,.7,'#854F31',6)
            m.cyl((x,y,z+.62),.098,.18,'#E66832' if sign<0 else '#FFE6AD',6)

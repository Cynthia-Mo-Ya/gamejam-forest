"""Harvest props, understory and silhouettes at the edge of the valley."""
import random,math
from math import sin,cos,pi,hypot
from land import river_x
r=random.Random(244)
def tree(m,p,s,kind,decor=False):
    x,y,z=p
    base={'pine':10.7,'maple':7.6,'birch':6.3,'oak':6.5}[kind]*s
    trunk={'pine':'#7B4629','maple':'#72402A','birch':'#FFF3CE','oak':'#88562B'}[kind]
    rad=s*dict(birch=.28,oak=.39,pine=.4,maple=.39)[kind]
    m.cyl((x,y,z+base*.28-.21),rad,base*.56+.42,trunk,n=7,top=rad*.69)
    if kind=='pine':
        palette=r.choice([['#104B49','#185954','#246861'],['#183D3C','#21534E','#355E51'],['#214745','#225C58','#347368']])
        for j,(f,w,h) in enumerate([(.47,.265,.36),(.646,.226,.36),(.823,.164,.374)]):
            # Staggered drooping tips and deep colour shifts distinguish spruce.
            n=14 if not decor else 12
            ring=[]
            for a in range(n):
                phi=pi*2*a/n+j*.53
                rr=w*base*(.8 if a%2 else 1.08)
                zz=z+base*(f-h*.5+(.062 if a%2 else -.03))
                ring.append((x+rr*cos(phi),y+rr*sin(phi),zz))
            for a in range(n):
                m.face([ring[a-1],ring[a],(x,y,z+base*(f+h*.52))],palette[j])
                m.face([ring[a],ring[a-1],(x,y,z+base*(f-h*.46))],palette[0])
    else:
        colors=dict(birch=['#D57E20','#F6AE23','#FFCB3D','#E39720'],
                    oak=['#4F8B49','#6CA342','#6EB655','#83BC56'],
                    maple=['#BD4327','#E86C28','#F38B26','#DA4822'])[kind]
        if kind=='birch':
            for i in range(3):
                m.cyl((x,y,z+s*(.78+i*.84)),rad*(.94-i*.05),.11*s,'#5F5A4B',n=7)
        if decor:
            m.ball((x,y,z+.695*base),(.34*base,.30*base,.37*base),r.choice(colors),7,4)
        else:
            phase=r.uniform(0,6.27)
            for j in range(3):
                a=phase+2.09*j
                b=(x+cos(a)*.19*base,y+sin(a)*.19*base,z+base*(.59+.045*j))
                m.rod((x,y,z+.32*base),b,rad*.47,trunk,n=5)
                m.ball(b,(base*.20,base*.18,base*.228),colors[j],6,3)
            m.ball((x,y,z+.815*base),(.241*base,.221*base,.235*base),colors[r.choice([1,2,3])],7,4)

def grow(m,data):
    m.section('04 Harvest')
    thickets={}
    for i,t in enumerate(data['trees']):
        x,y,s,k=t['x'],t['y'],t['scale'],t['kind']
        z=m.ground(x,y)
        if t['grove']:
            m.group('Tree_%s_%03d'%(t['grove'],i),(x,y,z),grove=t['grove'],species=k,tree_index=i,integrity=100)
            tree(m,(x,y,z),s,k)
        else:
            thickets.setdefault((int(x/25),int(y/25)),[]).append(((x,y,z),s,k))
    m.section('05 Woodland')
    for (a,b),trees in thickets.items():
        m.group('Grove_%d_%d'%(a,b))
        for pt,s,k in trees:tree(m,pt,s,k,True)
    m.group('Understory')
    for t in data['trees']:
        x,y=t['x'],t['y']
        if not t['grove'] and r.random()<.65:
            for i in range(2):
                a=r.uniform(0,2*pi);xx=x+.94*cos(a);yy=y+.94*sin(a)
                if abs(xx-river_x(yy))<8 or xx<.15 or yy<.15 or yy>127.9 or xx>191.9:continue
                m.ball((xx,yy,m.ground(xx,yy)+.26),(.77,.61,.53),r.choice(['#528B36','#83B945','#6DA744']),6,3)
        if y<10:continue
        for j in range(3):
            xx=x+r.uniform(-1.3,1.3);yy=y+r.uniform(-1.3,1.3)
            if not 0<xx<192 or not 0<yy<128:continue
            z=m.ground(xx,yy)
            m.cyl((xx,yy,z+.09),.134,.37,r.choice(['#DFDB76','#A8CA4D','#5E8B31']),4,.012)
    m.group('Wildflowers')
    for _ in range(120):
        a=r.uniform(0,2*pi);d=r.uniform(8.5,12)
        x=84+cos(a)*d;y=70+sin(a)*d
        m.cyl((x,y,m.ground(x,y)+.085),.091,.23,r.choice(['#7963C5','#5955BF','#FFF5CE']),5,.17)

def ridges(m):
    m.section('06 Ridge')
    m.group('Ridge_Snowcaps')
    for i in range(36):
        if i<20:
            x=i*10+r.uniform(-3,3);y=r.uniform(1,5)
            if 119<x<143:continue
        elif i<28:
            x=r.uniform(.3,3);y=(i-20)*15+11
        else:
            x=(i-28)*23+12;y=126.8
            if 105<x<132:continue
        height=r.uniform(11,22)*(1 if i<28 else .42);radius=height*.689
        cx,cy=x+r.uniform(-2,2),y+r.uniform(-2,2)
        ring,ice=[],[]
        for j in range(9):
            a=2*pi*j/9
            k=r.uniform(.79,1.07)
            b=(x+radius*cos(a)*k,y+radius*sin(a)*k*.73,-.26)
            f=r.uniform(.58,.82)
            ring.append(b)
            ice.append((b[0]*(1-f)+cx*f,b[1]*(1-f)+cy*f,height*f))
        for j in range(9):
            m.face([ring[j-1],ring[j],ice[j],ice[j-1]],r.choice(['#668377','#6E8D79','#789278','#789182']))
            m.face([ice[j-1],ice[j],(cx,cy,height)],'#F4F4E0' if i<28 else '#91A37E')

def landmarks(m):
    m.section('07 Landmarks')
    m.group('Den_Cave')
    x,y=70,15
    z=m.ground(x,y)
    for i in range(10):
        a=pi*(i+.5)/10
        m.ball((x+5.55*cos(a),y+.46,z+5.55*sin(a)-.8),(2.72,4.7,2.36),
               r.choice(['#8F8466','#776853','#A0926B','#726752']),8,4)
    m.ball((70,11.75,z+1.87),(5.83,2.15,3.7),'#443F33',8,5)
    # Oversized paw above the entrance, visible from the red grove.
    m.box((70,20,z+5.98),(4.43,.35,2.93),'#77492B')
    m.ball((70,20.22,z+5.63),(.89,.18,.64),'#F9D380',8,4)
    for i in range(4):
        m.ball((68.83+i*.78,20.21,z+6.61-.32*(i in [0,3])),(.34,.18,.42),'#F9D380',7,4)
    m.group('Claw_Stump')
    x,y=46,42
    z=m.ground(x,y)
    m.cyl((x,y,z+.81),1.19,2.15,'#854626',10,.91)
    m.cyl((x,y,z+1.91),.87,.065,'#F3C873',10)
    for i in range(3):
        m.beam((x-.5+i*.37,y+1.05,z+.66),(x-.21+i*.37,y+.99,z+1.6),.11,'#F9B05A')
    m.group('Home_Fences')
    for a,b in [((10,81),(33,81)),((10,81),(10,111)),((10,111),(42,111)),((42,111),(42,105))]:
        n=math.ceil(math.dist(a,b)/3.2)
        for i in range(n+1):
            x=a[0]+(b[0]-a[0])*i/n
            y=a[1]+(b[1]-a[1])*i/n
            m.box((x,y,.67),(.25,.25,1.57),'#815337')
        for h in [.48,1.03]:m.beam((*a,h),(*b,h),.18,'#CE9151')
    m.group('Home_Firewood')
    for j in range(3):
        for k in range(4-j):
            y=104+k*.55+j*.275;z=.3+.49*j
            m.rod((26,y,z),(30,y,z),.27,'#975633',8)
            m.rod((30,y,z),(30.02,y,z),.224,'#F2B463',8)
    m.group('Hay_Bales')
    for x in (67,69.35,71.7):
        z=m.ground(x,92)
        m.rod((x,91,z+1),(x,93,z+1),1.06,'#D7A745',10)
        for y in [91.34,92.6]:m.rod((x,y,z+1),(x,y+.11,z+1),1.08,'#AA6E24',10)

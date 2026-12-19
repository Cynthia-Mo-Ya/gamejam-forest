"""A pressed maple board with continuous kicktails. No cargo volume."""
from kit import *

camera=(-26,16.5)
R=.0415
WIDTH=.113
L=.427

def zdeck(x, y=0):
    # Flat underfoot, subtle concavity along both rails and curved kicktails.
    u=max(0,(abs(x)-.249)/.178)
    return .129 + (.047 if x>0 else .032)*u**1.72 + .0035*(y/WIDTH)**2

def make_deck():
    # Each cross-section is swept continuously between the upturned ends.
    # The grip tape inlays share edges, avoiding overlay z-fighting.
    sections=[-.427,-.426,-.421,-.414,-.404,-.39,-.374,-.356,-.336,-.315,
              -.292,-.267,-.245,-.19,-.10,0,.10,.19,.245,.263,.279,.297,
              .313,.331,.347,.361,.375,.389,.402,.414,.421,.426,.427]
    across=[-1,-.64,0,.64,1]
    def width(x):
        t=max(0,(abs(x)-.311)/.116)
        return WIDTH*max(.008,max(0,1-t**2.5)**.4)*(1-.045*math.exp(-(x/.21)**2))
    def layer(name,c,h0,h1,inset=0,grip=False):
        verts=[];faces=[]; stripes=[]
        for h in [h0,h1]:
            for x in sections:
                for a in across:
                    y=width(x)*a
                    xx=x*(1-inset/L)
                    yy=y*(1-inset/WIDTH)
                    verts.append((xx,yy,zdeck(xx,yy)+h))
        m=len(across); count=len(sections)*m
        for i in range(len(sections)-1):
            for k in range(m-1):
                j=i*m+k
                faces.append((j,j+1,j+m+1,j+m))
                j+=count
                if grip and sections[i] in (.297,.331):stripes.append(len(faces))
                faces.append((j,j+m,j+m+1,j+1))
            for k in [0,m-1]:
                j=i*m+k
                faces.append((j,j+m,j+m+count,j+count))
        for i in [0,len(sections)-1]:
            for k in range(m-1):
                j=i*m+k
                faces.append((j,j+1,j+1+count,j+count))
        o=mesh(name,verts,faces,c)
        if grip:
            o.data.materials.append(mat('e27635'))
            for i in stripes:o.data.polygons[i].material_index=1
        return o
    layer('Lacquer','3b6067',-.009,-.004)
    layer('Maple','e4a268',-.004,.004)
    layer('Veneer','ffd5a0',.004,.008)
    layer('Grip','272936',.008,.0089,.008,True)

def suspension(x,axle,sign):
    dark='333846'; steel='777d86'; rim='ed7124'
    box('Mount',(x,0,.1225),(.067,.09,.017),dark,.003,rot=(0,-.115 if sign>0 else .04,0))
    box('Baseplate',(x,0,.111),(.070,.079,.015),steel,.004)
    profile('Hanger',[(x-.022,.106),(x+.022,.106),(x+.015,.069),
                      (x+.012,.041),(x-.013,.041),(x-.015,.069)],-.017,.017,'96979c',r=.003)
    cyl('Bushing',(x-sign*.020,0,.064),.014,.025,'424653','Z',n=12)
    cyl('Axle',(x,0,R),.016,.18,'858992','Y',n=10,r=.002)
    for side,label in [(-1,'R'),(1,'L')]:
        bar('Truck brace',(x-sign*.020,side*.015,.094),(x,side*.052,.044),.0115,'a0a2a7',8)
        y=side*.088
        at=(x,y,R)
        p=group('Wheel_'+axle+label,at)
        ring('Urethane',at,R,.017,.044,rim,n=24,r=.0055,seg=2,parent=p)
        cyl('Bearing',at,.017,.040,dark,n=20,r=.0015,parent=p)
        cyl('AxleCap',(x,y+side*.021,R),.0105,.0035,'494d56',n=16,r=.0008,parent=p)

def build():
    make_deck()
    suspension(.307,'F',1);suspension(-.27,'R',-1)
    anchor('Stand',(0,0,zdeck(0)+.0089))

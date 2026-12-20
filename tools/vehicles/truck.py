"""Timber Valley · compact dropside. Dimensions in metres, +X points forward."""
from math import pi, sin, cos
from kit import *
from coachwork import carve, pane, interior

camera = (-36, 24)
PAINT='df6a40'
EDGE='e86f44'
GAP='87381f'
LINER='cf5d36'
SEAL='34353a'
TIRE='2c2c30'
RIM='c1c1c1'
FRAME='373940'
FENDER='474952'
HINGE='55565b'
FB,RB,HALF,DECK,TOP=.865,-2.105,.907,.805,1.84
CX=(FB+RB)/2

def rounded(poly, cut, n=3):
    """Small quadratic fillets on the corners of an arbitrary convex 2D outline."""
    out=[]
    for i,(x,z) in enumerate(poly):
        p=poly[i-1]
        q=poly[(i+1)%len(poly)]
        f=min(cut/ max(1e-8,((x-p[0])**2+(z-p[1])**2)**.5),.49)
        g=min(cut/ max(1e-8,((x-q[0])**2+(z-q[1])**2)**.5),.49)
        for j in range(n+1):
            t=j/n
            out.append((x+(p[0]-x)*f*(1-t)**2+(q[0]-x)*g*t*t,
                        z+(p[1]-z)*f*(1-t)**2+(q[1]-z)*g*t*t))
    return out

def strip(name, pts, transform, depth, color, parent=None):
    a=[transform(x,z,0) for x,z in pts]
    b=[transform(x,z,depth) for x,z in pts]
    n=len(a)
    faces=[list(reversed(range(n))),list(range(n,n*2))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    return mesh(name,a+b,faces,color,parent=parent)

def clip(poly,edge,test):
    kept=[]
    for i,b in enumerate(poly):
        a=poly[i-1]
        da,db=edge(*a),edge(*b)
        if (da>=0)!=(db>=0):
            t=da/(da-db)
            kept.append((a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t))
        if test(db): kept.append(b)
    return kept

def window(glazing,panels,name,pts,mapping,tilt,at,width):
    u=sum(p[0] for p in pts)/len(pts)
    v=sum(p[1] for p in pts)/len(pts)
    def layer(d):
        return lambda x,z,h:mapping(x,z,d+h)
    gasket=strip(name+'_gasket', rounded(pts,.064,4),layer(-.006),.025,SEAL)
    glass=rounded([(u+.911*(x-u),v+.89*(z-v)) for x,z in pts],.044,4)
    carve(strip('Opening',glass,layer(-.182),.24,SEAL),gasket,*panels)
    pane(glazing,[mapping(x,z,.017) for x,z in glass])
    gleam=clip(clip(glass,lambda x,z:x+tilt*z-at,lambda d:d>=0),
               lambda x,z:x+tilt*z-at-width,lambda d:d<=0)
    if len(gleam)>=3:
        pane(glazing,[mapping(x,z,.018) for x,z in gleam],True)

def wheel(x,y,code):
    z=.355
    s=1 if y>0 else -1
    p=group('Wheel_'+code,(x,y,z))
    def axis(h):return (x,y+s*h,z)
    ring('Radial',axis(0),.355,.214,.23,TIRE,n=32,r=.046,seg=2,parent=p)
    cyl('Drum',axis(-.012),.219,.16,'39383a',n=30,r=.009,parent=p)
    # One turned steel rim with five through-slots. The dark inner drum is
    # visible behind the apertures and rotates with its parent wheel.
    sections=[(.218,.06),(.224,.108),(.221,.115),(.204,.115),
              (.198,.111),(.191,.095),(.134,.095),(.099,.105),
              (.050,.105),(.049,.074),(.125,.074),(.198,.074)]
    verts=[]
    faces=[]
    def polar(angle,radius,h):
        verts.append((x+radius*cos(angle),y+s*h,z+radius*sin(angle)))
        return len(verts)-1
    for j,(radius,h) in enumerate(sections):
        for i in range(30):
            polar((i+.65)*pi/15,radius,h)
            if j in (5,10):
                continue
            q=30*((j+1)%len(sections))
            faces.append((j*30+i,j*30+(i+1)%30,q+(i+1)%30,q+i))
    # Match each 72-degree sector to a rounded slot in the plane of the steel.
    for k in range(5):
        def contour(ring1,ring2):
            return ([ring1*30+(6*k+i)%30 for i in range(7)] +
                    [ring2*30+(6*k+i)%30 for i in range(6,-1,-1)])
        def bridge(a,b):
            for i in range(len(a)):
                faces.append((a[i-1],a[i],b[i],b[i-1]))
        a=contour(5,6)
        for h,bevel in ((.095,.0035),(.091,0),(.074,0)):
            side=[]
            for direction in [1,-1]:
                for d,dr in [(-.271,.002),(-.25,.011),(-.175,.017),
                              (0,.017),(.175,.017),(.25,.011),(.271,.002)]:
                    angle=(6*k+3.65)*pi/15 + direction*d*(1+bevel*18)
                    side.append(polar(angle,.162+direction*(dr+bevel),h))
            bridge(a,side)
            a=side
        bridge(a,contour(11,10))
    mesh('Dished_rim',verts,faces,RIM,parent=p)
    cyl('Hub',axis(.117),.061,.042,'4a4a4e',n=20,r=.008,parent=p)

def cab():
    # Main shell. Bottom notch runs between the wheel wells, front glass follows A pillars.
    shell=[(.899,2.055),(.972,2.13),(1.47,2.13),
           (1.55,2.077),(1.868,1.185),(1.878,1.115),(1.878,.492),
           (1.83,.46),(1.577,.46),(1.437,.776),(1.376,.818),
           (1.017,.818),(.967,.767),(.899,.62)]
    body=profile('Cab_shell',shell,-.845,.845,PAINT,r=.027,seg=1)
    carve(profile('Cabin space',[(.942,.937),(.942,2.041),(1.511,2.041),
                  (1.817,1.171),(1.817,.937)],-.787,.787,PAINT),body)
    glazing=group('CabGlass')
    interior(None,(1.26,.397,1.14),(1.60,.397,1.365),.146)
    box('Dashboard',(1.743,0,1.17),(.191,1.597,.201),FRAME,.025)
    box('Dash trim',(1.74,0,1.235),(.211,1.595,.026),'e8aa70',.009)
    box('Under_cab',(1.352,0,.523),(.95,1.26,.539),FRAME,.055)
    box('Sill',(1.175,0,.762),(.512,1.164,.282),PAINT,.032)
    window(glazing,[body],'Back_window',[(-.746,1.366),(.746,1.366),(.716,1.986),(-.716,1.986)],
           lambda y,z,d:(.899-d,y,z),.74,1.12,.326)
    window(glazing,[body],'Windshield',[(-.774,1.245),(.774,1.245),(.761,2.012),(-.761,2.012)],
           lambda y,z,d:(1.868-(z-1.185)*.318/.892+d,y,z),.74,1.08,.24)
    for s in (-1,1):
        def sides(name,pts,lo,hi,color,r=0):
            return profile(name,pts,*sorted([s*lo,s*hi]),color,r=r)
        door=[(.984,.779),(.984,1.955),(1.041,2.031),(1.486,2.031),
              (1.533,1.973),(1.798,1.205),(1.798,.689),
              (1.576,.689),(1.516,.797),(1.406,.883),(1.045,.883)]
        seam=sides('Door_seam',rounded(door,.016,2),.84,.85,GAP)
        doorface=[(1.38+(x-1.38)*.983,1.36+(z-1.36)*.988) for x,z in door]
        skin=sides('Door_skin',rounded(doorface,.018,2),.849,.858,PAINT,.002)
        window(glazing,[body,seam,skin],'Side_window',[(1.038,1.249),(1.744,1.249),(1.478,1.972),(1.038,1.972)],
               lambda x,z,d:(x,(.858+d)*s,z),.72,2.415,.159)
        box('Door_pull',(1.136,.877*s,1.102),(.184,.044,.06),HINGE,.009)
        box('Handle_shadow',(1.136,.859*s,1.085),(.159,.01,.079),GAP,.003)
        bar('Mirror_stem',(1.724,.845*s,1.196),(1.724,.982*s,1.226),.022,FRAME)
        bar('Mirror_elbow',(1.724,.982*s,1.212),(1.724,.982*s,1.321),.022,FRAME)
        box('Mirror_case',(1.724,s*.982,1.429),(.078,.163,.267),FRAME,.028,seg=2)
        mirror=[(.982*s-.064,1.319),(.982*s+.064,1.319),
                (.982*s+.064,1.541),(.982*s-.064,1.541)]
        profile('Side_mirror',rounded(mirror,.024),1.679,1.688,'49515c',axis='X')
        # Small front fender lip in body color.
        arch=[(.735,.40),(.919,.759),(.979,.826),(1.036,.847),(1.353,.847),
              (1.424,.82),(1.493,.744),(1.634,.412),
              (1.571,.405),(1.448,.692),(1.403,.749),(1.361,.773),(1.036,.773),
              (.981,.745),(.956,.697),(.797,.403)]
        sides('Front_arch',arch,.586,.912,EDGE,.011)
        sides('Rear_mudguard',[(x-2.36,z*.80+.102) for x,z in arch],.60,.933,FENDER,.009)
        # Front-facing details only.
        box('Headlamp_bezel',(1.879,s*.595,.824),(.04,.394,.202),SEAL,.016)
        box('Headlamp',(1.904,s*.562,.824),(.029,.292,.157),'ffe5b7',.012)
        box('Indicator',(1.901,s*.754,.824),(.039,.072,.16),'ec8d23',.012)
    box('Nose_bumper',(1.812,0,.377),(.215,1.737,.267),FENDER,.048)
    box('Grille',(1.887,0,.824),(.032,.763,.206),FRAME,.013)
    for z in [.774,.824,.874]:
        box('Grille_bar',(1.906,0,z),(.022,.721,.018),HINGE,.004)

def embossed(name,orient,x0,x1,z0,z1,outer,inside,parent=None):
    """Three folded recesses stamped into a closed panel with a flat reverse."""
    verts=[]
    faces=[]
    def add(u,v,d):
        verts.append(orient(u,v,d))
        return len(verts)-1
    def recess(a,b,c,d,h,rad):
        return [add(u,v,h) for u,v in (
            (a+rad,c),(b-rad,c),(b,c+rad),(b,d-rad),
            (b-rad,d),(a+rad,d),(a,d-rad),(a,c+rad))]
    h=(z1-z0)/3
    front=[(add(x0,z0+i*h,outer),add(x1,z0+i*h,outer)) for i in range(4)]
    back=[(add(x0,z0+i*h,inside),add(x1,z0+i*h,inside)) for i in range(4)]
    for i in (0,3):
        faces.append((*front[i],*reversed(back[i])))
    for i in range(3):
        a=z0+i*h+.047
        b=z0+(i+1)*h-.047
        rect=[*front[i],*reversed(front[i+1])]
        lip=recess(x0+.092,x1-.092,a,b,outer,.009)
        inset=recess(x0+.12,x1-.12,a+.023,b-.023,outer-.03,.006)
        for j in range(4):
            faces.append((rect[j],rect[(j+1)%4],lip[2*j+1],lip[2*j]))
            faces.append((rect[j],lip[2*j],lip[2*j-1]))
        for j in range(8):
            faces.append((lip[j-1],lip[j],inset[j],inset[j-1]))
        faces.append(inset)
        faces.append((*back[i],*reversed(back[i+1])))
        for j in range(2):
            faces.append((front[i][j],back[i][j],back[i+1][j],front[i+1][j]))
    mesh(name,verts,faces,PAINT,parent=parent)

def deck():
    box('Sill',(CX,0,.756),(FB-RB,2*HALF,.086),PAINT,.009)
    box('Load_floor',(CX,0,.797),(FB-RB-.13,2*HALF-.115,.016),'737b89',.002)
    box('Front_wall',(FB-.023,0,1.318),(.089,1.68,1.04),LINER,.004)
    box('Front_wall_rim',(FB-.024,0,1.828),(.094,1.672,.029),PAINT,.004)
    hinge=group('Tailgate',(RB-.012,0,.803))
    embossed('Tailgate',lambda y,z,t:(-t,y,z),-.83,.83,.803,TOP,2.105,2.031,hinge)
    for s in (-1,1):
        step=(FB-RB-.098)/3
        for i in range(3):
            a=RB+.049+step*i
            embossed('Side',lambda x,z,t:(x,s*t,z),a,a+step,.798,TOP,HALF,.833)
        for i in range(4):
            x=RB+.049+i*step
            box('Rib',(x,s*.873,1.32),(.109,.084,1.046),PAINT,.005)
            hx=x+(.111 if i==0 else -.111 if i==3 else 0)
            for hd in (-1,1):
                box('Side_hinge',(hx+.034*hd,s*.932,.8),(.066,.053,.059),HINGE,.008)
            if i in (1,2):
                box('Latch_link',(x,s*.931,1.252),(.047,.046,.264),HINGE,.008)
                box('Latch',(x,s*.945,1.365),(.109,.073,.099),FENDER,.01)
                box('Latch_face',(x,s*.971,1.367),(.062,.037,.103),HINGE,.006)
        box('Rear_latch',(RB-.018,s*.794,1.494),(.049,.044,.291),HINGE,.005,parent=hinge)
        box('Rear_lock',(RB-.04,s*.805,1.614),(.065,.129,.096),FENDER,.008,parent=hinge)
        box('Rear_lock_face',(RB-.062,s*.805,1.613),(.031,.069,.104),HINGE,.006,parent=hinge)
        for dy in (-1,1):
            box('Rear_hinge',(RB-.023,.63*s+.036*dy,.799),(.057,.071,.056),HINGE,.008)
        box('Light_mount',(RB-.011,s*.595,.565),(.033,.349,.179),SEAL,.009)
        box('Brake_light',(RB-.045,s*.595,.565),(.039,.304,.125),'cc3027',.009)
    box('Rear_bumper',(RB+.077,0,.552),(.154,1.784,.314),FRAME,.042)

def chassis():
    for x in (1.18,-1.18):
        cyl('Axle',(x,0,.355),.072,1.415,FRAME,n=12)
        for s in (-1,1):
            wheel(x,s*.77,('F' if x>0 else 'R')+('L' if s>0 else 'R'))
    for s in (-1,1):
        box('Chassis',(-.112,s*.479,.508),(3.87,.134,.377),FRAME,.012)
        box('Side_rail',(0,s*.818,.407),(1.544,.115,.118),FENDER,.009)
        for x0,x1 in ((.516,.695),(.39,.159),(-.483,-.483)):
            beam('Rail_brace',(x0,s*.817,.445),(x1,s*.817,.728),.111,FENDER,.005)
    box('Chassis_tank',(-.087,0,.516),(1.30,1.43,.318),FRAME,.023)

def build():
    chassis()
    cab()
    deck()
    anchor('Bed',(CX,0,DECK))

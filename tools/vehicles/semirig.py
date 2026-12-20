"""Low-poly log hauler. +X forward, +Y left, axle pivots at hub centers."""
from kit import *
from coachwork import carve, pane, interior

camera=(24,16.5)
# The left + right frame rails are designed around the fifth-wheel pivot.
front=2.975
axles=(front,.545,-.545,-6.12,-7.21)
bedX=(-7.79,1.43)
bedZ=1.47
BED_WIDTH=2.30

rubber='30313a'
graphite='2e3745'
rail='45566a'
frame='334252'
deep='19222c'
lip='576a7e'
rim='f9d9a9'
amber='f69517'
pale='ffe8be'
red='b83f33'
red_light='ca5041'
shadow='873027'
black='232e3b'
glint='6484a1'

def running_gear(p, i):
    x=axles[i]
    rad=.550 if i==0 else .525
    half=.969
    cyl('Axle',(x,0,rad),.088,1.98,deep,n=10,parent=p)
    for s in (-1,1):
        y=s*half
        pivot=group('Wheel_'+('F','D1','D2','T1','T2')[i]+('L' if s>0 else 'R'),(x,y,rad),p)
        def part(n, d, radius, w, col, b=.0, sides=24):
            cyl(n,(x,y+s*d,rad),radius,w,col,n=sides,r=b,seg=2 if b>.018 else 1,parent=pivot)
        # Tire and rim are annular, leaving the same recessed spoke well seen in the artwork.
        ring('Tire',(x,y,rad),rad,.329,.37,rubber,n=28,r=.067,seg=2,parent=pivot)
        ring('Rolled rim',(x,y,rad),.333,.289,.382,rim,n=24,r=.008,parent=pivot)
        part('Rim back',-.018,.318,.128,'b89873',.009)
        part('Inner hub',-.115,.18,.085,graphite,.01,12)
        for k in range(7):
            a=2*pi*k/7
            box('Spoke',(x+.194*sin(a),y+s*.09,rad+.194*cos(a)),(.081,.11,.241),
                rim,r=.009,rot=(0,a,0),parent=pivot)
        part('Outer hub',.172,.137,.135,graphite,.015,16)
    if i==0:
        for s in (-1,1):
            box('Step',(3.75,1.014*s,.65),(.279,.49,.075),frame,.015,parent=p)
            box('Step',(3.75,1.014*s,.87),(.273,.49,.07),frame,.015,parent=p)

def fender(p,i):
    # Wrap the tandem arches in a single folded crown.
    common=i!=0
    x=axles[i] if not common else (axles[i]+axles[i+1])/2
    z=.582
    shape=[(.696,0),(.665,.264),(.557,.466),(.371,.589),(.246,.625),
           (-.246,.625),(-.371,.589),(-.557,.466),(-.665,.264),(-.696,0)]
    inner=[(.596,0),(.568,.235),(.469,.384),(.322,.493),(.210,.531),
           (-.210,.531),(-.322,.493),(-.469,.384),(-.568,.235),(-.596,0)]
    if common:
        outer=[(1.235,.005),(1.174,.307),(.832,.589),(.293,.589),
               (.051,.406),(-.051,.406),(-.293,.589),(-.832,.589),(-1.174,.307),(-1.235,.005)]
        inner=[(1.142,.005),(1.092,.264),(.794,.485),(.339,.485),
               (.063,.279),(-.063,.279),(-.339,.485),(-.794,.485),(-1.092,.264),(-1.142,.005)]
        shape=outer
        z=.580
    for s in (-1,1):
        pts=[(x+a,z+b) for a,b in shape+inner[::-1]]
        profile('Tandem fender' if common else 'Front fender',pts,.737*s,1.221*s,rail,r=.012,parent=p)

def chassis(p):
    for s in (-1,1):
        box('Ladder rail',(1.24,s*.526,.80),(5.12,.18,.301),frame,.025,parent=p)
        box('Tank',(1.710,.94*s,.74),(.825,.521,.583),'afafb6',.078,parent=p)
        for dx in (-.212,.212):
            box('Steel tank strap',(1.710+dx,.94*s,.74),(.08,.541,.604),graphite,.022,parent=p)
    for x in (1.96,1.015,-.88):
        box('Ladder cross rail',(x,0,.84),(.135,1.33,.162),frame,.017,parent=p)
    cyl('Kingpin housing',(0,0,1.050),.412,.19,deep,axis='Z',n=12,r=.02,parent=p)
    cyl('Fifth wheel',(0,0,1.153),.486,.12,rail,axis='Z',n=16,r=.014,parent=p)
    for i in range(3):
        running_gear(p,i)
    fender(p,0)
    fender(p,1)

def screen(p,body,glazing):
    # Windshield overlays use a shared inclined coordinate system.
    angle=-.273
    def surface(uv,d):
        return [(4.035+v*sin(angle)+d*cos(angle),u,
                 2.149+v*cos(angle)-d*sin(angle)) for u,v in uv]
    def shield(n,uv,d1,d2,r=0):
        m=len(uv)
        faces=[tuple(reversed(range(m))),tuple(range(m,2*m))]
        faces +=[(i,(i+1)%m,m+(i+1)%m,m+i) for i in range(m)]
        return mesh(n,surface(uv,d1)+surface(uv,d2),faces,black,r=r,parent=p)
    seal=shield('Screen rubber',[(-.958,0),(.958,0),(1.04,.072),(1.04,1.216),(-1.04,1.216),(-1.04,.072)],-.046,.015,.009)
    glass=[(-.927,.048),(.927,.048),(.997,.112),(.997,1.201),(-.997,1.201),(-.997,.112)]
    carve(shield('Opening',glass,-.24,.08),body,seal)
    pane(glazing,surface(glass,.012))
    pane(glazing,surface([(-.78,.057),(-.569,.057),(.46,1.16),(.25,1.16)],.014),True)
    pane(glazing,surface([(-.34,.057),(.107,.057),(.99,1.002),(.99,1.160),(.685,1.16)],.014),True)
    for s in (-1,1):
        box('Wiper arm',(4.074,.479*s,2.181),(.044,.61,.067),graphite,.012,rot=(s*-.095,angle,0),parent=p)
        box('Wiper joint',(4.082,.757*s,2.139),(.062,.071,.144),graphite,.012,rot=(s*.31,angle,0),parent=p)
    # Warm ivory brow with a shallow angled lip
    profile('Visor',[(3.654,3.441),(3.824,3.441),(4.034,3.271),(4.034,3.200),(3.733,3.200)],
            -1.166,1.166,pale,r=.028,parent=p)

def cab_side(p,s,body,glazing):
    def block(n,profile2d,lo,hi,col,r):
        return profile(n,profile2d,lo*s,hi*s,col,r=r,parent=p)
    door=[(2.396,1.533),(2.396,3.169),(2.459,3.246),(3.586,3.246),
          (3.922,2.104),(3.922,1.216),(3.506,1.216),(3.297,1.417),(3.082,1.509)]
    seam=block('Door gasket',door,1.137,1.152,shadow,.006)
    skin=block('Door',[(2.42,1.547),(2.42,3.168),(2.475,3.227),(3.578,3.227),
          (3.89,2.108),(3.89,1.240),(3.521,1.240),(3.308,1.438),(3.09,1.527)],1.145,1.164,red,.007)
    gasket=[(2.516,2.164),(2.516,3.069),(2.585,3.139),(3.502,3.139),(3.589,3.097),
            (3.82,2.184),(3.771,2.104),(3.36,2.104),(3.15,2.108),(2.57,2.115)]
    seal=block('Window trim',gasket,1.155,1.18,shadow,.009)
    glass=[(2.55,2.20),(2.55,3.058),(2.603,3.102),(3.475,3.102),
           (3.555,3.066),(3.775,2.203),(3.744,2.145),(3.377,2.145),(3.16,2.147),(2.592,2.155)]
    carve(block('Opening',glass,.97,1.23,red,0),body,seam,skin,seal)
    pane(glazing,[(x,1.174*s,z) for x,z in glass])
    box('Door handle',(2.616,1.18*s,1.786),(.283,.069,.166),graphite,.032,seg=2,parent=p)
    box('Handle inset',(2.616,1.216*s,1.788),(.171,.022,.069),deep,.01,parent=p)
    for z in (2.035,3.110):
        box('Mirror socket',(3.71,1.183*s,z),(.143,.103,.113),graphite,.022,parent=p)
        bar('Mirror arm',(3.71,1.206*s,z),(3.71,1.493*s,z),.036,graphite,parent=p)
    line=[(3.71,1.493*s,2.035),(3.69,1.555*s,2.104),(3.69,1.555*s,3.035),(3.71,1.493*s,3.110)]
    for a,b in zip(line,line[1:]): bar('Mirror arm',a,b,.036,graphite,parent=p)
    box('Mirror housing',(3.739,1.554*s,2.55),(.219,.354,.658),graphite,.048,parent=p)
    box('Mirror glass',(3.629,1.554*s,2.55),(.018,.293,.589),glint,.008,parent=p)

def cabin(p):
    lower=box('Cab lower',(3.108,0,1.674),(1.866,2.294,.913),red,.075,parent=p)
    profile('Cab arch',[(2.161,.874),(2.161,1.312),(4.03,1.312),(4.03,.866),(3.58,.866),(3.323,1.159),(2.66,1.159),(2.451,.874)],
        -1.145,1.145,red_light,r=.031,parent=p)
    body=profile('Cab upper',[(2.184,2.04),(2.184,3.371),(3.684,3.371),(4.061,2.04)],
            -1.143,1.143,red,r=.034,parent=p)
    carve(profile('Cabin space',[(2.271,1.431),(2.271,3.245),(3.639,3.245),
                  (3.95,2.098),(3.95,1.431)],-1.072,1.072,red,parent=p),body,lower)
    glazing=group('CabGlass',parent=p)
    interior(p,(2.98,.49,1.918),(3.48,.49,2.26),.205)
    box('Dashboard',(3.825,0,2.013),(.348,2.16,.308),graphite,.039,parent=p)
    box('Dashboard trim',(3.829,0,2.083),(.376,2.16,.037),pale,.009,parent=p)
    profile('Cab roof band',[(2.175,3.24),(2.175,3.435),(3.693,3.435),(3.735,3.24)],
            -1.169,1.169,red,r=.02,parent=p)
    # Raised sleeper roof with two chamfered ridges and a recessed center strip.
    prof=[(2.18,3.40),(2.292,3.694),(2.503,3.749),(2.947,3.765),(3.356,3.724),(3.666,3.40)]
    profile('Roof crown',prof,-1.123,1.123,red,r=.043,parent=p)
    for s in (-1,1):
        profile('Roof rib',[(x,z+.044) for x,z in prof],.431*s,1.134*s,red_light,r=.041,parent=p)
        cab_side(p,s,body,glazing)
    screen(p,body,glazing)
    box('Bumper',(3.987,0,.607),(.368,2.425,.514),graphite,.073,parent=p)
    box('Bumper well',(4.177,0,.616),(.028,.983,.232),deep,.013,parent=p)
    # Stacked recessed horizontal intake.
    box('Upper grille',(4.083,0,1.614),(.127,1.384,.633),graphite,.049,parent=p)
    box('Lower grille',(4.065,0,1.086),(.141,1.220,.415),graphite,.033,parent=p)
    for z,w in [(1.744,1.180),(1.515,1.180),(1.080,.945)]:
        box('Grille recess',(4.153 if z>1.3 else 4.142,0,z),(.029,w,.132),deep,.013,parent=p)
    for s in (-1,1):
        box('Amber bumper',(4.124,.965*s,.629),(.162,.370,.219),amber,.021,parent=p)
        box('Headlight housing',(4.072,.879*s,1.054),(.187,.57,.329),'c8b394',.03,parent=p)
        box('Headlight',(4.159,.879*s,1.054),(.062,.442,.239),'ffefd6',.015,parent=p)
        box('Side indicator',(4.086,1.166*s,1.082),(.068,.016,.081),amber,.006,parent=p)

def trailer():
    p=group('Trailer',(0,0,1.184))
    mid=-3.18
    anchor('Bed',(mid,0,bedZ+.0015),p)
    box('Carrier frame',(mid,0,1.214),(9.32,1.41,.166),graphite,.016,parent=p)
    for s in (-1,1):
        box('Longitudinal',(mid-1.42,s*.731,1.116),(5.722,.148,.348),frame,.011,parent=p)
        box('Support',(-1.373,.732*s,.981),(.246,.232,.558),frame,.014,parent=p)
    box('Deck',(mid,0,1.361),(9.48,2.468,.218),lip,.013,parent=p)
    box('Deck floor',(mid,0,bedZ-.015),(9.294,2.305,.033),'8ba0b9',.011,parent=p)
    for i in (3,4):
        running_gear(p,i)
    fender(p,3)
    gate=group('Tailgate',(-7.872,0,bedZ),p)
    # Seven pillars per side, four full-length rails, and four amber corner markers.
    for s in (-1,1):
        for i,x in enumerate([1.51,.015,-1.58,-3.17,-4.76,-6.36,-7.87]):
            corner=i in (0,6)
            top=3.036 if corner else 2.909
            zbase=1.259 if corner else 1.465
            box('Fence post',(x,s*1.231,(top+zbase)*.5),(.175,.166,top-zbase),rail,.012,parent=p)
            if corner:
                box('Amber cap',(x,s*1.231,3.079),(.181,.177,.103),amber,.011,parent=p)
        for z in (1.70,2.067,2.431,2.795):
            box('Side rail',(mid,s*1.200,z),(9.343,.086,.177),rail,.008,parent=p)
        # These two stiles carry all four rails when the rear gate swings down.
        box('Gate stile',(-7.868,s*1.103,2.175),(.119,.089,1.421),rail,.008,parent=gate)
        bar('Gate hinge',(-7.872,s*1.026,bedZ),(-7.872,s*1.193,bedZ),.056,frame,n=10,parent=gate)
        box('Gate latch',(-7.935,s*1.166,2.75),(.066,.165,.187),frame,.012,parent=gate)
    box('Cab guard',(1.502,0,2.244),(.118,2.381,1.552),frame,.013,parent=p)
    for z in (1.519,2.955):
        box('Guard beam',(1.512,0,z),(.168,2.372,.125),rail,.011,parent=p)
    for z in (1.70,2.067,2.431,2.795):
        box('Gate rail',(-7.868,0,z),(.101,2.172,.177),rail,.009,parent=gate)
    for s in (-1,1):
        box('Rear lamp',(-7.920,.936*s,1.364),(.048,.24,.119),'b52e22',.009,parent=p)

def build():
    tractor=group('Tractor')
    chassis(tractor)
    cabin(tractor)
    trailer()

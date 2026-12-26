"""Compact continuous mountain road profile. Match packages/gameplay/mountain.js exactly."""
from math import sin, cos, hypot, pi


def clamp(v, low=0., high=1.):
    return max(low, min(high, v))


def smooth(t):
    t=clamp(t)
    return t*t*(3.-2.*t)


SPINE=(
    (220.,72.,0.),(228.,72.,.35),(232.6,72.8,.72),(236.5,75.5,1.36),(239.2,79.4,1.86),(240.,84.,2.1),
    (240.,96.,3.05),(240.,108.,4.06),(240.,114.,4.55),(240.2,116.4,4.63),(242.4,123.,4.9),(249.,129.6,5.18),(258.,132.,5.45),
    (267.,129.6,5.72),(273.6,123.,6.),(275.8,116.4,6.22),(276.,114.,6.3),
    (276.,102.,7.42),(276.,90.,8.55),(276.,82.,9.3),(276.,68.,10.25),(276.,52.,11.28),(276.,38.,12.2),
    (276.2,35.7,12.28),(278.4,29.,12.52),(285.,22.4,12.8),(294.,20.,13.08),(303.,22.4,13.37),(309.6,29.,13.72),(311.8,35.7,14.),(312.,38.,14.1),
    (312.,60.,15.2),(312.,82.,16.08),(312.,102.,16.9),(312.,119.,17.55),(312.2,121.35,17.62),(314.4,128.,17.82),
    (321.,134.6,18.18),(330.,137.,18.55),(339.,134.6,18.85),(345.6,128.,19.18),(347.8,121.35,19.48),(348.,119.,19.55),
    (348.,102.,19.7),(348.,78.,20.28),(348.,54.,20.8),(348.,44.,21.18),
    (348.,42.,21.27),(350.,39.,21.38),(354.,36.,21.5),(358.,34.,21.57),(362.,34.,21.6),
)
SEG=tuple((a[0],a[1],a[2],b[0]-a[0],b[1]-a[1],b[2]-a[2],(b[0]-a[0])**2+(b[1]-a[1])**2) for a,b in zip(SPINE,SPINE[1:]))
EDGE,FADE=4.5,18.
PADS=(
    (276.,82.,12.,14.,9.3),(323.,60.,14.,12.,15.2),
    (326.,102.,15.,14.,16.9),(330.,149.,12.,16.,18.55),(360.,102.,14.,12.,19.7),(360.,54.,14.,12.,20.8),(362.,34.,14.,11.,21.6),
)


def _road_data(x,y):
    nearest=float('inf')
    road=0.
    for ax,ay,az,dx,dy,dz,q in SEG:
        t=clamp(((x-ax)*dx+(y-ay)*dy)/(q or 1.))
        px,py=ax+dx*t,ay+dy*t
        d=hypot(x-px,y-py)
        if d<nearest:
            nearest=d
            road=az+dz*t
    return nearest,road,1.-smooth((nearest-EDGE)/(FADE-EDGE))


def road_bump(x,y):
    along=smooth((y-84.)/4.)*(1.-smooth((y-107.)/4.))
    left=smooth((x-238.5)/5.9)
    centre=smooth((x-236.5)/2.2)*(1.-smooth((x-244.4)/2.2))
    return along*centre*left*(.28*sin((y-85.)*pi/3.1)+.075*sin((y-85.)*pi*.82))


def elevation(x,y):
    if x<=218.: return 0.
    distance,road,blend=_road_data(x,y)
    grain=1.05*sin(x*.105+y*.077)+.58*cos(y*.151-x*.041)+.34*sin((x+y)*.19)
    blanket=1.35+.019*(x-218.)+.018*(y-72.)+grain
    bowl=(1.-blend)*(1.-smooth((distance-11.)/27.))*(1.7+.6*sin(y*.11-x*.06))
    h=blanket*(1.-blend)+road*blend+bowl+road_bump(x,y)*blend
    for px,py,rx,ry,z in PADS:
        d=max(abs(x-px)/rx,abs(y-py)/ry)
        hold=1.-smooth((d-1.)/.55)
        h+=(z-h)*hold
    return h*smooth((x-218.)/12.)

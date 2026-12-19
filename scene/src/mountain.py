"""Terraced mountain in metres. Match play/mountain.js and its bend tests."""
from math import sin, cos


def smooth(a, b, x):
    t=max(0.,min(1.,(x-a)/(b-a)))
    return t*t*(3-2*t)


def flatten(y, centers):
    for c in centers:
        y=c+(y-c)*smooth(8,24,abs(y-c))
    return y


def elevation(x,y):
    if x<=220:
        return 0.
    # Three switchbacks climb a single continuous slope. Near the apex the
    # full gap between shelves becomes a ramp; on straights the verges are level.
    a=4+0.128*(max(76,min(y,184))-96)
    b=35+0.12*(96-flatten(max(54,min(y,180)),(96,)))
    c=48+0.085*(flatten(max(54,min(y,180)),(68,148))-68)
    d=66+0.09*(144-flatten(max(61,min(y,180)),(61,144)))
    h=a*smooth(220,256,x)
    for left, low, high, bend in [(260,a,b,smooth(137,169,y)),(320,b,c,1-smooth(27,60,y)),(380,c,d,smooth(173,205,y))]:
        u=x-left
        t=smooth(12,48,u)*(1-bend)+smooth(-8,68,u)*bend
        h+=(high-low)*t
    # Pullouts have flat foundations, flush with the adjacent road.
    for px,py,radius,z in [(320,96,13,35),(397,68,14,48),(397,148,14,54.8),(410,221,11,60.2),(457,144,14,66),(457,61,14,73.47)]:
        dist=max(abs(x-px),abs(y-py))
        if dist<radius+10:
            h+=(z-h)*(1-smooth(radius,radius+10,dist))
    ridge=17+7*sin(y*.084+x*.07)+4*cos(y*.17)
    return h+ridge*smooth(470,512,x)+smooth(211,238,y)*(1-smooth(325,364,x))*10*smooth(220,260,x)

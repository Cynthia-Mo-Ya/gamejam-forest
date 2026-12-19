"""Rural three-wheeler. The cargo well is completely hollow, with a hinged rear panel."""
from kit import *
from scooter import front, wheel

camera=(-33,17.4)
G='50705b'
LIGHT='547a64'
DARK='355340'
RUBBER='30313b'
XF=.925
XR=-.899
A=-.126
B=-1.617
W=.585
F=.536
H=1.162
X=(A+B)/2

def press(name,position,length,parent=None):
    # Recessed stiffener ribs. The opposite face remains completely flat.
    u=length/2
    sec=[(F-.038,0)]
    for i in range(3):
        a=F+.018+.202*i
        sec.extend([(a,0),(a+.022,-.022),(a+.143,-.022),(a+.167,0)])
    sec.extend([(H-.008,0),(H,-.008),(H,-.050),(F-.038,-.050)])
    verts=[position(i,h,d) for i in (-u,u) for h,d in sec]
    n=len(sec)
    faces=[tuple(range(n)),tuple(range(n,n*2))]
    for i in range(n):
        j=(i+1)%n
        faces.append((i,j,j+n,i+n))
    mesh(name,verts,faces,G,parent=parent)

def well():
    anchor('Bed',(X,0,F))
    box('Well base',(X,0,F-.035),(A-B-.012,2*W-.021,.065),G,.007)
    box('Cargo floor',(X,0,F-.009),(A-B-.075,2*W-.075,.018),'64816b',.004)
    box('Headboard',(A-.023,0,(F+H)/2),(.047,W*2-.088,H-F+.007),G,.009)
    gate=group('Tailgate',(B-.007,0,F))
    press('Pressed rear panel',lambda u,h,d:(B-d,u,h),2*W-.099,gate)
    for s in (-1,1):
        press('Pressed side panel',lambda u,h,d:(X+u,s*(W+d),h),A-B)
        for x in (A-.024,B+.025):
            box('Corner post',(x,s*(W-.022),(H+F-.038)/2),(.069,.065,H-F+.038),G,.009)
        box('Upper rim',(X,s*(W-.024),H-.011),(A-B-.02,.055,.026),LIGHT,.004)
        box('Gate upright',(B+.018,s*(W-.074),(H+F-.036)*.5),(.059,.048,H-F+.037),G,.006,parent=gate)
        box('Drop latch',(B-.031,s*.452,H-.137),(.041,.034,.163),LIGHT,.005,parent=gate)
        box('Latch',(B-.050,s*.452,H-.089),(.033,.121,.038),LIGHT,.006,parent=gate)
        box('Hinge block',(B-.008,s*.321,F+.011),(.045,.105,.088),G,.009,parent=gate)
        cyl('Hinge knuckle',(B-.026,s*.321,F),.024,.107,LIGHT,n=10,parent=gate)
        box('Lamp socket',(B+.042,s*.483,F-.12),(.127,.148,.108),DARK,.01)
        box('Brake lens',(B-.031,s*.483,F-.12),(.03,.132,.09),'d7372a',.007)

def build():
    front(XF,paint=G,lower=DARK,trike=True)
    box('Underframe',(-.595,0,.323),(1.614,.357,.131),'303a37',.026)
    box('Diff housing',(XR,0,.315),(.32,.39,.185),DARK,.03)
    cyl('Axle',(XR,0,.277),.046,1.31,RUBBER,n=12)
    box('Battery',(.154,0,.448),(.430,.449,.477),DARK,.031)
    box('Seat pedestal',(.133,0,.471),(.505,.469,.39),G,.015)
    box('Bench cushion',(.117,0,.713),(.497,.604,.126),'a65932',.050,2)
    anchor('Seat',(.127,0,.776))
    for s in [-1,1]:
        box('Lower rim',(X,s*.555,F-.051),(A-B,.064,.042),G,.007)
        box('Bed bearer',(X,s*.405,.453),(A-B-.052,.089,.099),DARK,.008)
        box('Cross member',(XR+.341*s,0,.443),(.083,.956,.103),DARK,.005)
        y0,y1=sorted((.53*s,.755*s))
        outline=[(-.378,.344),(-.253,.586),(-.182,.629),(.167,.629),(.225,.604),(.38,.365),(.34,.344),(.194,.558),(.153,.577),(-.157,.577),(-.218,.548),(-.334,.324)]
        profile('Rear mudguard',[(XR+a,b) for a,b in outline],y0,y1,G,r=.008)
        wheel('RL' if s>0 else 'RR',XR,s*.665,.275,.058)
        box('Side sill',(.089,s*.174,.229),(.45,.073,.094),G,.012)
    # Deep tapered seat plinth ties the footwell into the load-bearing frame.
    profile('Seat sill',[(-.31,.232),(-.12,.163),(.348,.163),(.362,.298),(.310,.359),(-.125,.397),(-.31,.383)],-.205,.205,G,r=.015)
    well()

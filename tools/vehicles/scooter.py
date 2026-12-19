"""Model of the two-up village scooter and the tricycle's common front end."""
from kit import *

camera = (-17, 14.5)
TIRE, DARK, RUBBER = '2b2d36','364052','282d37'
STEEL, RIM, SADDLE = '586175','f8d9b0','9f512c'
BLUE, LAMP = '5794a9','ffe6bf'

def _loft(name, sections, color, parent=None, wrap=False):
    """Close equal-vertex cross sections, optionally as a continuous hollow tube."""
    n = len(sections[0])
    k = len(sections)
    pts=[p for s in sections for p in s]
    fs=[]
    for i in range(k if wrap else k-1):
        a,b=i*n,((i+1)%k)*n
        for j in range(n):
            t=(j+1)%n
            fs.append((a+j,a+t,b+t,b+j))
    if not wrap:
        fs.append(tuple(range(n-1,-1,-1)))
        fs.append(tuple(range((k-1)*n,k*n)))
    return mesh(name,pts,fs,color,parent=parent)

def _wband(name, center, sections, color, parent, n=32):
    x,y,z=center
    return _loft(name, [[(x+rad*sin(2*pi*i/n),y+d,z+rad*cos(2*pi*i/n)) for i in range(n)] for d,rad in sections], color,parent,True)

def wheel(name, x, y=0, radius=.25, hub=.049, parent=None):
    p=(x,y,radius)
    g=group('Wheel_'+name, p, parent=parent)
    k=radius/.25
    _wband('Rubber',p,[(d*k,r*k) for d,r in [(-.04,.180),(-.049,.193),(-.05,.217),(-.041,.237),(-.023,.249),(0,.25),(.023,.249),(.041,.237),(.05,.217),(.049,.193),(.04,.180)]], TIRE,g)
    _wband('Rim',p,[(d*k,r*k) for d,r in [(-.047,.179),(-.040,.186),(.04,.186),(.047,.179),(.047,.165),(.041,.158),(.019,.153),(-.019,.153),(-.041,.158),(-.047,.165)]], RIM,g)
    for i in range(5):
        angle=(i+.34)*2*pi/5
        shape=[(x+k*(r*sin(angle)+t*cos(angle)),radius+k*(r*cos(angle)-t*sin(angle))) for r,t in [(.034,-.025),(.161,-.016),(.161,.016),(.034,.025)]]
        profile('Spoke',shape,y-.028*k,y+.028*k,RIM,r=.004*k,parent=g)
    cyl('AxleHub',p,hub,.126*k,DARK,n=20,r=.005*k,parent=g)
    if hub>.074:
        for t in (-1,1):
            cyl('HubMotor',(x,y+t*.051*k,radius),hub*1.12,.023*k,RUBBER,n=24,r=.005*k,parent=g)
            cyl('HubCover',(x,y+t*.064*k,radius),hub*.97,.01*k,DARK,n=24,r=.003*k,parent=g)
    return g

def _sweep(name, rows, color, parent=None, rounded=False):
    # Each row traces one upper and lower edge of the side silhouette.
    # Contact faces are slightly inset along the centreline.
    sections=[]
    for data in rows:
        x,z,b,h,w=data[:5]
        v=data[5] if len(data)>5 else w
        steps = ((.0,.59),(.045,.82),(.19,.95),(.53,1),(.82,.953),(.99,.78)) if rounded else ((0,.67),(.07,.86),(.19,1),(.72,1),(.975,.80),(1,.58))
        side=[(x*(1-r)+b*r,(w*(1-r)+v*r)*s,z*(1-r)+h*r) for r,s in steps]
        sections.append(side+[(u,-a,c) for u,a,c in reversed(side)])
    return _loft(name,sections,color,parent)

def _headset(dx, paint, trike):
    x = dx+.365
    z=1.104
    pivot=group('Handlebar',(x,0,.96))
    cyl('Joint',(x,0,.961),.069,.037,RUBBER,axis='Z',r=.006,n=12)
    _sweep('HeadStock',[(x+.084,1.058,x+.044,.965,.070,.057),(x-.083,1.058,x-.045,.965,.070,.057)],paint,pivot)
    box('LampHousing',(x,0,z),(.178,.203,.154),paint,.030,1,parent=pivot)
    for side in [-1,1]:
        # A square lens at the front and an inset display facing the driver.
        def pane(xx, width, height, inset):
            return [(x+side*xx,v,z+w) for v,w in ((width-inset,height), (width,height-inset), (width,-height+inset), (width-inset,-height),(-width+inset,-height),(-width,-height+inset),(-width,height-inset),(-width+inset,height))]
        _loft('LensRim',[pane(.082,.083,.063,.01),pane(.098,.083,.063,.01),pane(.099,.076,.056,.01),pane(.085,.076,.056,.01)],paint,pivot,True)
        _loft('Headlight' if side>0 else 'Gauge',[pane(.083,.076,.056,.011),pane(.09,.075,.055,.011),pane(.105,.044,.028,.004)],LAMP,pivot)
        box('LightInset',(x+side*.105,0,z),(.004,.087,.056),'fff6dc',.001,1,parent=pivot)
    for sign in [-1,1]:
        def pt(u,v,w):
            return (x+u,v*sign,z+w)
        bar('BarInner',pt(0,.074,0),pt(-.006,.155,0),.044,paint,n=10,parent=pivot)
        bar('Controls',pt(-.006,.130,0),pt(-.012,.212,0),.042,DARK,n=10,parent=pivot)
        bar('Handgrip',pt(-.012,.20,0),pt(-.032,.33,-.004),.022,RUBBER,n=10,parent=pivot)
        box('TurnSignal',pt(-.051,.167,-.008),(.045,.066,.052),'fa8a16',.010,1,parent=pivot)
        cyl('MirrorNut',pt(-.01,.166,.047),.02,.045,DARK,axis='Z',n=8,r=.003,parent=pivot)
        path=[pt(-.01,.166,.054),pt(-.01,.17,.095),pt(-.003,.24,.168),pt(.002,.253,.182)]
        for a,b in zip(path,path[1:]):
            bar('MirrorArm',a,b,.010,DARK,n=8,parent=pivot)
        bar('MirrorFoot',pt(-.005,.225,.151),pt(0,.254,.183),.018,RUBBER,n=8,parent=pivot)
        cx=x+.002
        for scale,c,thick in [(1,RUBBER,.021),(.838,'98b1c7',.023)]:
            shape=[(sign*(.29+scale*u),z+.215+scale*v) for u,v in [(-.071,.007),(-.016,.074),(.069,.074),(.091,.038),(.055,-.038),(-.041,-.057)]]
            profile('Mirror' if scale==1 else 'Glass',shape,cx-thick,cx+thick,c,axis='X',r=.003,parent=pivot)
    # The wheel is centred. Handlebars are swept back in a three-quarter parked pose.
    pivot.rotation_euler.z=radians(-34 if not trike else -24)

def front(x, paint=BLUE, lower=DARK, trike=False):
    """Common fork, shield and step, positioned relative to the front contact patch."""
    dx=x-.623
    wheel('F',x)
    for y in (-.070,.070):
        bar('ForkLeg',(x,y,.245),(x-.081,y,.44),.026,DARK,n=9)
        bar('ForkSocket',(x-.070,y,.411),(x-.15,y,.607),.030,lower,n=9)
    # Arched skirt with flared nose, following the tyre rather than a solid block.
    hood=[]
    for theta,width in [(-1.14,.078),(-.80,.089),(-.55,.097),(-.25,.098),(0,.098),(.24,.100),(.5,.102),(.735,.096),(.884,.079)]:
        pts=[]
        for t,d in [(-1,-.018),(-1,.015),(-.68,.033),(-.275,.040),(.275,.040),(.68,.033),(1,.015),(1,-.018),(.66,-.005),(.35,.005),(-.35,.005),(-.66,-.005)]:
            rad=.272+d*(.33 if theta>.80 else 1)
            pts.append((x+sin(theta)*rad,width*t,.25+cos(theta)*rad))
        hood.append(pts)
    _loft('Mudguard',hood,paint)
    start=.246 if trike else .313
    base=.15 if trike else .207
    end=.013 if trike else -.071
    steps=[(.435,.965,.277,.951,.102,.102),(.484,.928,.304,.899,.115,.121),(.630,.732,.390,.724,.141,.154),(.571,.640,.379,.65,.150,.159),(.506,.563,.359,.542,.155,.163),(.368,base+.078,.278,start+.035,.17,.17),(.33,base+.015,.260,start+.005,.17,.17),(.291,base,.227,start,.17,.17),(end,base,end,start,.17,.17)]
    # Outer skirt and dark inner lining follow the same folded profile.
    rr=[(dx+a,z,dx+b,t,r,w) for a,z,b,t,r,w in steps]
    _sweep('LegShield',rr,paint)
    rr2=[]
    for k,(a,z,b,t,r,w) in enumerate(rr):
        if k<5: rr2.append((b-.023,t+.004, .55*b+.45*a,.55*t+.45*z,w*.82,r*.84))
        else: rr2.append((b,t+.010, b,t-.026,w*.84,r*.89))
    _sweep('Footwell',rr2,lower)
    _sweep('NoseInsert',[(dx+.450,.960,dx+.428,.945,.061),(dx+.505,.928,dx+.469,.914,.094),(dx+.642,.766,dx+.571,.757,.11),(dx+.646,.736,dx+.601,.73,.091)],LAMP)
    for i in range(3):
        box('GripStrip',(dx+.053+i*.070,0,start+.011),(.023,.211,.012),RUBBER if not trike else lower,.004)
    _headset(dx,paint,trike)

def build():
    front(.623)
    wheel('R',-.623,hub=.108)
    # Battery and low undertray.
    profile('BatteryHousing',[(.026,.682),(.001,.582),(.001,.343),(-.009,.22),(-.324,.226),(-.463,.688)],-.133,.133,DARK,r=.017)
    profile('Belly',[(-.012,.204),(.261,.216),(.209,.174),(-.221,.169),(-.312,.285),(-.225,.365)],-.143,.143,RUBBER,r=.011)
    # One folded continuous side cover with an arched clearance around the hub wheel.
    contour=[
        (-.071,.313,-.071,.207,.17),
        (-.084,.321,-.086,.207,.174),
        (-.121,.345,-.124,.207,.18),
        (-.158,.413,-.175,.219,.183),
        (-.196,.497,-.214,.244,.189),
        (-.245,.568,-.260,.305,.194),
        (-.291,.621,-.297,.348,.196),
        (-.348,.664,-.357,.365,.199),
        (-.398,.689,-.396,.396,.197),
        (-.452,.714,-.448,.448,.194),
        (-.531,.738,-.501,.484,.191),
        (-.618,.752,-.576,.504,.19),
        (-.701,.763,-.637,.513,.183),
        (-.766,.771,-.740,.513,.171),
        (-.82,.775,-.814,.510,.143),
        (-.858,.77,-.866,.525,.101),
        (-.88,.748,-.893,.565,.042)
    ]
    _sweep('BodyCowl',contour,BLUE)
    profile('MotorMount',[(-.30,.318),(-.361,.29),(-.395,.38),(-.445,.442),(-.546,.501),(-.437,.521)],-.040,.040,RUBBER,r=.014)
    _sweep('TailLamp',[(-.811,.704,-.805,.634,.163),(-.839,.718,-.837,.621,.154),(-.885,.704,-.881,.611,.132),(-.905,.687,-.905,.619,.089),(-.914,.677,-.914,.631,.060)],'cf3333')
    # A small rear mudflap follows the circumference of the wheel.
    pts=[]
    for ang in [.43,.62,.81,1.04,1.25,1.42,1.59]:
        pts.append([(-.623-sin(ang)*rad,y,.25+cos(ang)*rad) for y,rad in [(-.063,.26),(-.065,.277),(-.04,.292),(.04,.292),(.065,.277),(.063,.26)]])
    _loft('RearMudguard',pts,DARK)
    for s in [-1,1]:
        y=s*.109
        box('Swingarm',(-.442,y,.265),(.408,.058,.082),DARK,r=.011,rot=(0,-.082,0))
        cyl('FootpegMount',(-.292,s*.166,.316),.033,.091,DARK,n=16,r=.004)
        cyl('FootpegPin',(-.292,s*.214,.316),.015,.008,'c7b8ab',n=16,r=.002)
        box('FoldedPeg',(-.385,s*.196,.313),(.125,.048,.032),'decdbf',r=.006)
    # Split contoured leather saddle, including a slightly raised pillion.
    _sweep('DriversCushion',[
        (.106,.711,.089,.668,.056),
        (.083,.767,.062,.644,.111),
        (.047,.793,.023,.636,.146),
        (-.030,.800,-.046,.630,.164),
        (-.158,.81,-.158,.626,.173),
        (-.213,.826,-.213,.622,.18),
        (-.278,.856,-.278,.635,.187),
        (-.350,.883,-.333,.671,.188),
        (-.407,.897,-.381,.697,.165),
        (-.437,.894,-.393,.710,.142)
    ],SADDLE,rounded=True)
    _sweep('PassengersCushion',[
        (-.443,.895,-.395,.706,.143),
        (-.465,.907,-.409,.709,.170),
        (-.50,.914,-.448,.716,.185),
        (-.691,.928,-.676,.744,.183),
        (-.775,.929,-.764,.754,.17),
        (-.817,.920,-.81,.759,.15),
        (-.852,.896,-.848,.765,.104),
        (-.877,.852,-.872,.788,.051)
    ],SADDLE,rounded=True)
    anchor('Seat',(-.129,0,.812))
    anchor('Pillion',(-.646,0,.926))

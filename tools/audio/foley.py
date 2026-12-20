"""Original timber, footsteps, creatures and interaction foley. No recordings."""
import numpy as np
from scipy.signal import butter, sosfilt

def make(rate):
    rng = np.random.default_rng(192128)
    u = rng.uniform
    tau = 2*np.pi
    bank = {}
    def time(n):
        return np.arange(round(n*rate))/rate
    def norm(x):
        return x / (1e-9+np.max(np.abs(x)))
    def put(name,x):
        x=sosfilt(butter(2,43,btype='high',fs=rate,output='sos'),x)
        x[-160:]*=np.linspace(1,0,160)
        x[:10]*=np.linspace(0,1,10)
        bank[name]=norm(x)
    def layer(x,start,y):
        k=round(start*rate)
        if k<len(x):
            x[k:k+len(y)]+=y[:len(x)-k]
    def band(x,a,b):
        return sosfilt(butter(2,[a,b],btype='bandpass',fs=rate,output='sos'),x)
    def noise(t,a,b):
        x=band(rng.standard_normal(len(t)),a,b)
        return x/(np.std(x)+1e-8)
    def env(t,a,d):
        return -np.expm1(-t/a)*np.exp(-t/d)
    # Impulse-driven, inharmonic bending modes of a solid beam.
    def knock(f,decay=1,brightness=1):
        t=time(.34*decay)
        body=0
        for k,g,life in [(1,1,.049),(1.76,.54,.038),(2.85,.52,.026),(4.34,.32,.019),(7.03,.21,.018),(10.9,.24,.012),(17.2,.18,.011)]:
            body+=g*np.sin(tau*t*f*k*u(.955,1.04)+u(-1,1))*env(t,.0007,life*decay)
        body+=noise(t,1040,7200)*brightness*.53*env(t,.0004,.008)
        body+=noise(t,78,470)*.43*env(t,.001,.03*decay)
        return norm(body)
    def grain(x,at,length,amount,amp,hard=False):
        # Separate grains, snaps and leaf crackles, with a dense attack.
        for _ in range(amount):
            p=rng.beta(1.3,2.6)
            t=time(u(.007,.026))
            f=u(650,3900) if hard else u(600,2350)
            y=(noise(t,f*.7,f*2.3)+np.sin(t*tau*f)*(.83 if hard else .34))*env(t,.00024,u(.0012,.0047))
            layer(x,at+length*p,y*amp*u(.12,1)*(1-.62*p))
    def cloth(n):
        t=time(n)
        return norm((noise(t,225,1530)+.32*noise(t,2700,6400))*np.sin(np.pi*t/n)**2)
    # A boot landing combines sole compression, heel / toe and a scuff.
    for material in ['wood','dirt','grass','stone']:
        for i in range(1,5):
            t=time(.34)
            b=u(.84,1.12)
            x=(noise(t,69,210)*.39+np.sin(tau*(78*t+.95*(1-np.exp(-72*t)))*b)) * env(t,.003,.045)
            x+=.29*noise(t,200,690)*env(t,.007,.039)
            layer(x,u(.055,.085),knock(106*b,.63,.23)*.32)
            if material=='wood':
                layer(x,.004,knock(164*b,1.1,.57)*1.24)
                layer(x,.062,knock(225*b,.87,.5)*.43)
                x+=noise(t,345,1580)*env(t,.022,.059)*.18
            elif material=='stone':
                layer(x,.003,knock(324*b,.54,1.34)*.78)
                x+=noise(t,890,5100)*env(t,.001,.017)*.31
                grain(x,.028,.168,26,.19,True)
            elif material=='dirt':
                x+=noise(t,530,2840)*env(t,.005,.047)*.31
                grain(x,.005,.22,86,.28,True)
                layer(x,.072,.42*cloth(.142))
            else:
                grain(x,.011,.275,89,.20)
                x+=noise(t,1050,5270)*env(t,.021,.066)*.21
                layer(x,.081,.43*cloth(.174))
            put(material+str(i),x)
    for i in range(1,5):
        t=time(.385)
        x=0*t
        layer(x,0,knock(u(166,215),1.15,.92)*1.1)
        layer(x,.004,knock(u(80,108),1.21,.3)*.95)
        layer(x,.008,knock(u(406,553),.62,1.91)*.63)
        grain(x,.004,.122,43,.48,True)
        grain(x,.071,.25,12,.19,True)
        # Short diffuse early reflections off the canopy.
        for d in [.039,.068,.113,.163]:
            layer(x,d,x.copy()*.09)
        put('chop'+str(i),x)
    t=time(.18)
    put('swipe',noise(t,170,1170)*np.sin(np.pi*t/.18)**2+.34*cloth(.18))
    t=time(.189)
    x=0*t
    for at,p in [(0,1330),(.026,2150),(.051,980)]:
        layer(x,at,noise(t,2100,8700)*env(t,.001,.011)*.39+
              sum(.48*np.sin(t*tau*p*h)*env(t,.0004,.022/h) for h in [1,1.67,2.94]))
    put('snip',x)
    # Long splintering fibres, trunk hitting earth, crown settling.
    t=time(1.16)
    x=noise(t,650,4100)*np.interp(t,[0,.11,.26,.51,.64,.97,1.16],[0,.05,.02,.18,.06,.02,0])
    for p,a,f in [(0,.8,313),(.066,.44,425),(.159,.48,263),(.23,.32,444),(.451,1.2,81),(.49,.72,148),(.59,.46,241),(.72,.18,317)]:
        layer(x,p,knock(f,1.68 if p==.451 else .86,.87)*a)
    grain(x,.006,.34,54,.41,True)
    grain(x,.41,.66,127,.24)
    layer(x,.425,noise(t,60,166)*.52*env(t,.012,.105))
    put('fell',x)
    # Friction of bark against clothing and individual logs knocking.
    t=time(.49)
    for k,spec in {'lift':[(.036,168,.79),(.105,236,.51)],'load':[(0,126,1),(.046,206,.82),(.126,182,.53),(.22,235,.23)],'drop':[(0,96,1),(.126,132,.68),(.208,166,.41),(.258,174,.23)]}.items():
        x=0*t
        for d,f,g in spec:
            layer(x,d,knock(f,1.25,.48)*g)
        if k=='lift':
            layer(x,0,.68*cloth(.27))
            layer(x,.115,.34*cloth(.248))
        elif k=='load':
            x+=.13*np.sin(2*np.pi*694*t)*env(t,.008,.091)
        else:
            grain(x,.005,.28,54,.24)
        put(k,x)
    put('rustle',cloth(.26))
    # Saw teeth against grain and a loaded two-stroke cutting through.
    for fast in [False,True]:
        t=time(.448)
        phase=np.cumsum(151+np.sin(t*9)*38)/rate
        if fast:
            x=sum(np.sin(tau*phase*k)/(k**.69) for k in range(1,21))
            x=x+.42*noise(t,563,2440)
            x*=np.interp(t,[0,.026,.19,.29,.44],[0,.96,.66,.86,0])
        else:
            x=noise(t,530,4120)*np.sin(t*5*np.pi)**2*(.47+.24*np.sin(phase*tau))
            grain(x,.004,.411,126,.44)
        put('chainsaw' if fast else 'saw',x)
    t=time(.45)
    put('servo',(np.sin(tau*(620*t+148*np.sin(7*t)/7))+.8*noise(t,400,3460))*env(t,.019,.106))
    put('charge',sum(np.sin(tau*(350*t+610*t*t)*k)/k for k in [1,2,3])*env(t,.011,.09))
    # Breathy growl through low, broad vocal formants with a rough subharmonic.
    t=time(1.13)
    f=np.interp(t,[0,.19,.33,.65,.84,1.13],[63,85,92,71,56,48])
    f*=1+.079*np.sin(t*86)+.054*noise(t,7,58)
    phase=np.cumsum(f)/rate
    valve=np.tanh(3*np.sin(tau*phase))*(1+.44*np.sin(np.pi*phase))
    src=valve*(.75+.41*noise(t,86,790))+.52*noise(t,120,2700)
    put('bark',band(src,380,1920)[:round(rate*.32)]*env(time(.32),.011,.067))
    t=time(2)
    x=sum((np.sin(tau*(f*t+.64*np.sin(m*tau*t)))+.4*np.sin(tau*(2*f*t+1.28*np.sin(m*tau*t))))*(.62+.3*np.sin(tau*e*t)) for f,m,e in [(227,4,6),(198,3,7),(256,5,4),(281,3,5)])
    bank['bees']=norm(x)
    # Playful spring recoil, swing, clamp and a sputtering pressure release.
    t=time(.54)
    for k in [1,2,3,4]:
        freq=([0,306,464,128,115][k])*(1+.33*np.cos(t*57)*np.exp(-t*5))
        if k==4:freq=86+38*np.sin(32*t)+10*noise(t,7,20)
        p=np.cumsum(freq)/rate
        x=np.sin(tau*p)+.36*np.sin(tau*p*2)
        if k==4:x=np.tanh(4*x)+.43*noise(t,130,610)
        if k==3:x+=noise(t,180,1200)*1.1
        x*=env(t,.006,.204 if k!=2 else .05)
        layer(x,.018,knock(121)*1.1)
        if k==2:layer(x,.07,knock(420)*1.5)
        put('repel'+str(k),x)
    for k,f in {'coin':1300,'note':520,'tick':760,'deny':230,'sting':2360}.items():
        t=time(.38 if k in ['coin','note'] else .19)
        x=sum(np.sin(tau*f*h*t)*env(t,.001,life/h)*a for h,life,a in [(1,.083,1),(2.39,.074,.39),(3.51,.04,.11)])
        if k=='sting':x+=1.1*noise(t,1600,7900)*env(t,.002,.029)
        layer(x,0,knock(370,.35,.37)*.43)
        put(k,x)
    t=time(.18)
    snap=noise(t,2280,9700)*env(t,.00016,.003)
    palm=(noise(t,670,2600)+.7*np.sin(tau*(1310*t+2.15*(1-np.exp(-360*t))))) * env(t,.00032,.013)
    layer(snap,.0035,palm*1.26)
    layer(snap,.006,noise(t,300,880)*env(t,.00045,.018)*.37)
    layer(snap,.036,palm*.1)
    put('snap',snap)
    # Thin paper flexing: short, irregular fibre crackles ride on a
    # broad midrange sweep, then the edge flaps against another sheet.
    def flap(x,at,level):
        t=time(.084)
        y=noise(t,150,530)*env(t,.0016,.014)
        y+=noise(t,710,2850)*env(t,.0005,.009)*.69
        layer(x,at,level*norm(y))
        grain(x,at,.038,18,level*.27,True)
    t=time(.235)
    x=noise(t,390,1270)*.065+noise(t,1890,6200)*.035
    x*=np.interp(t,[0,.022,.048,.097,.126,.165,.235],[0,.6,.28,1,.38,.22,0])
    grain(x,.001,.075,32,.26,True)
    grain(x,.072,.111,46,.31)
    flap(x,.126,.82)
    flap(x,.159,.39)
    put('paperTurn',x)
    # A stack scraping past cloth, with a small catch on release.
    t=time(.245)
    x=.43*cloth(.245)
    layer(x,.018,.21*cloth(.081))
    grain(x,.013,.127,38,.17)
    grain(x,.101,.116,64,.15,True)
    flap(x,.158,.29)
    put('paperDraw',x)
    # Two folds meet in quick succession, then thumbs rub the crease.
    t=time(.215)
    x=noise(t,1370,4600)*env(t,.055,.075)*.14
    flap(x,.012,.72)
    flap(x,.076,1)
    grain(x,.094,.115,54,.34,True)
    put('paperFold',x)
    return bank

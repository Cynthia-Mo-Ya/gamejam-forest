"""Four original guardian voices. Mono 24 kHz, generated locally, no recordings.
Optional: python3 tools/audio/bears.py DEST [ranger|heavy|brush|river]
"""
from pathlib import Path
import sys
import numpy as np
from scipy.signal import sosfilt, butter
from scipy.io.wavfile import write

# Vocal fold register, resonator size, air, roar length, warning length, grunt length.
PROFILES={
    'ranger': (94, 1.00, .31, 1.13, .76, .43),
    'heavy':  (71,  .78, .19, 1.47, 1.05, .55),
    'brush':  (119,1.21, .28,  .91, .67, .36),
    'river':  (87,  .94, .49, 1.23, .82, .49),
}


def voice(kind,event,rate=24000):
    base,shape,breath,*lengths=PROFILES[kind]
    rng=np.random.default_rng(2271+list(PROFILES).index(kind)*137+event*13)
    duration=lengths[event]
    n=round(rate*duration)
    t=np.arange(n)/rate
    u=t/duration
    def band(x,a,b):
        return sosfilt(butter(2,[a,b],fs=rate,btype='bandpass',output='sos'),x)
    def norm(x):
        return x/max(1e-6,x.std())
    def noise(a,b):
        return norm(band(rng.standard_normal(n),a,b))
    def curve(*points):
        xs,ys=zip(*points)
        return np.interp(u,xs,ys)
    def peaked(at,width):
        return np.exp(-((u-at)/width)**2)
    if event==0:
        # Low inhaled grunt, open throat, decaying gravelly tail.
        pressure=curve((0,0),(.052,.34),(.095,.2),(.173,.82),(.28,1),(.42,.96),
                       (.56,.7),(.64,.69),(.73,.50),(.88,.17),(1,0))
        pitch=curve((0,.53),(.10,.68),(.22,1.19),(.34,1.08),(.49,.98),(.62,1.03),
                    (.71,.77),(.91,.49),(1,.41))
        mouth=curve((0,.12),(.1,.22),(.22,.96),(.35,1),(.54,.78),(.65,.81),(.91,.03),(1,0))
        if kind=='brush':
            pressure*=1-.76*peaked(.36,.044)
            pitch+=.37*peaked(.48,.095)
        if kind=='heavy':
            pitch-=.22*peaked(.29,.17)
            pressure*=1-.37*peaked(.52,.043)
        if kind=='river':
            # Breaking, two-breath call: a snarl followed by a higher rasp.
            pitch+=.46*peaked(.61,.109)-.23*peaked(.29,.09)
            pressure*=1-.94*peaked(.412,.095)
            pressure+=.20*peaked(.645,.12)
            mouth*=1-.73*peaked(.357,.13)
    elif event==1:
        pressure=curve((0,0),(.1,.5),(.17,.21),(.27,.6),(.44,.52),(.63,.76),(.76,1),(.88,.82),(1,0))
        pitch=curve((0,.67),(.14,.78),(.18,.52),(.50,.60),(.72,.87),(.86,.92),(1,.66))
        mouth=curve((0,0),(.11,.22),(.18,.06),(.55,.15),(.78,.64),(.91,.36),(1,0))
    else:
        pressure=curve((0,0),(.035,.75),(.15,1),(.34,.84),(.47,.65),(.65,.51),(.92,.035),(1,0))
        pitch=curve((0,.88),(.09,1.39),(.21,1.55),(.43,1.02),(.68,.64),(1,.47))
        mouth=curve((0,.5),(.18,1),(.32,.77),(.49,.32),(.82,.14),(1,0))
    # Uneven fold closures, turbulent air and intermittent period doubling.
    f=base*pitch*np.clip(1+.046*noise(2,13)+.078*noise(16,64)+.105*noise(45,197),.54,1.48)
    phase=np.cumsum(f)/rate
    sub=np.sin(np.pi*phase+.32*noise(3,24))
    valve=np.remainder(phase,1)
    pulse=np.exp(-((valve-.23)/.103)**2)-.54*np.exp(-((valve-.51)/.16)**2)
    grain=np.clip(.99+.47*sub+.39*noise(9,58),.12,2.2)
    air=noise(120,4100)*(.8+.17*noise(1,15))
    folds=grain*(pulse+.19*noise(55,990)) + .24*sub
    src=folds+air*breath*(.27+.69*grain)+.13*noise(105,2590)
    def form(lo,hi):
        return norm(band(src,lo*shape,hi*shape))
    # Morph between a closed snarl and a fully opened mouth. Keep the
    # middle band strong so that small speakers preserve the warning.
    low=form(65,248)*.63
    jaw=form(178,370)*.78+form(662,875)*.43+form(1120,1550)*.21
    throat=form(322,587)*1.16+form(690,1020)*.73+form(1450,2040)*.35+form(2280,2800)*.13
    x=low+np.sqrt(1-mouth)*jaw+np.sqrt(mouth)*throat
    x=np.tanh(.84*x*(.51+.49*pressure))
    x=norm(band(x,64,3400))*pressure*(1+.058*noise(7,41))
    x+=.19*air*pressure*(.9-.47*mouth)
    x+=noise(560,3200)*(.16*peaked(.083,.046)+.08*peaked(.82,.096))
    # Short body resonance. No environmental reverb; the game adds its own.
    for seconds,level in [(.007,.105),(.017,.078),(.031,.047)]:
        d=round(rate*seconds)
        x[d:]+=level*x[:-d]
    x=band(x,58,3900)
    x*=np.minimum(1,t/.009)*np.minimum(1,(duration-t)/.025)
    x[0]=x[-1]=0
    return x/np.max(abs(x))


def make(rate):
    return {'bear'+event+'_'+kind:voice(kind,i,rate)
            for kind in PROFILES for i,event in enumerate(('Roar','Warn','Hit'))}


if __name__=='__main__':
    folder=Path(sys.argv[1])
    folder.mkdir(parents=True,exist_ok=True)
    for kind in sys.argv[2:] or PROFILES:
        for i,event in enumerate(('Roar','Warn','Hit')):
            write(folder/('bear'+event+'_'+kind+'.wav'),24000,
                  np.rint(voice(kind,i)*28500).astype('<i2'))

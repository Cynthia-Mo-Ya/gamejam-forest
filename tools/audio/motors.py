"""Deterministic mono vehicle Foley for the valley. No recorded samples."""
import numpy as np

TAU = 2 * np.pi


class _Track:
    def __init__(self, rate, seconds, seed):
        self.rate = rate
        self.t = np.arange(round(rate * seconds)) / rate
        self.length = len(self.t) / rate
        self.hz = np.fft.rfftfreq(len(self.t), 1 / rate)
        self.rng = np.random.default_rng(seed)
        self.audio = np.zeros_like(self.t)

    def noise(self, low, high):
        """Periodic noise band, with RMS of one and smooth spectral shoulders."""
        f = self.hz
        band = np.fft.rfft(self.rng.standard_normal(len(self.t)))
        band *= (1 - np.exp(-(f / low)**4)) * np.exp(-(f / high)**4)
        wave = np.fft.irfft(band, len(self.t))
        return wave / np.sqrt(np.mean(wave**2))

    def hit(self, start, level, modes, *, hiss=0., decay=.013, wrap=False):
        """A mechanical contact excites several independently decaying modes."""
        n = int(self.rate * max(decay, *(m[2] for m in modes)) * 6)
        at = round(start * self.rate)
        if not wrap:
            n = min(n, len(self.t) - at)
        if n <= 0:
            return
        t = np.arange(n) / self.rate
        a = hiss * self.rng.standard_normal(n) * np.exp(-t / decay)
        for freq, gain, lifetime in modes:
            # Transient compression sharpens the initial pitch of each impact.
            phase = freq * (t + .00045 * (1 - np.exp(-t / .004)))
            a += gain * np.sin(TAU * phase) * np.exp(-t / lifetime)
        event = a * level * (1 - np.exp(-t / .00021))
        if wrap:
            self.audio[(at + np.arange(n)) % len(self.t)] += event
        else:
            self.audio[at:at+n] += event

    def finish(self, loop=False):
        # All loop sources are periodic, including the filters and the tails
        # crossing the seam. Only one-shots receive a fade to digital silence.
        a = self.audio
        if not loop:
            a *= np.minimum(1, self.t / .003)
            a *= np.minimum(1, self.t[::-1] / .025)
        spec = np.fft.rfft(a)
        f = self.hz
        spec *= (1 - np.exp(-(f/39)**4)) * np.exp(-(f/8100)**8)
        a = np.fft.irfft(spec, len(a))
        a = np.tanh(a / (3.7 * np.sqrt(np.mean(a*a))))
        if loop:
            a -= np.mean(a)
            # Rotate, never crossfade, to a quiet sample pair for codecs
            # whose predictors restart at the beginning of each buffer.
            prev = np.roll(a, 1)
            seam = np.argmin(a*a + prev*prev + 8*(a-prev)**2)
            a = np.roll(a, -seam)
        else:
            edge = np.minimum(1., np.minimum(self.t/.002, self.t[::-1]/.015))
            a = (a - np.sum(a*edge) / np.sum(edge)) * edge
        return (a / np.max(np.abs(a))).astype(np.float32)


def _motor(rate, diesel):
    # Four-stroke crank. Unequal cylinder pressures and a small periodic
    # speed wander keep the exhaust firing order distinct at high revs.
    clip = _Track(rate, 2.4, 307 if diesel else 203)
    order = [1., .62, .82, .99, .72, .54] if diesel else [1., .77, .91, .63]
    firings = 60 if diesel else 72
    length = clip.length
    s = clip.t / length
    phase = firings*s + .109*np.sin(TAU*2*s) + .052*np.sin(TAU*5*s+.6)
    exhaust = [(56, .97, .031), (106, .84, .024), (154, .56, .017),
               (261, .57, .015), (431, .33, .012)] if diesel else [
        (91, .82, .021), (127, .84, .022), (218, .62, .014),
        (327, .42, .013), (512, .15, .008)]
    valve = [(614, .31, .006), (924, .33, .005), (1765, .29, .003),
             (2720, .22, .002)]
    for j in range(firings):
        p = j / firings
        dt = (.109*np.sin(TAU*2*p) + .052*np.sin(TAU*5*p+.6)) * length/firings
        at = p*length - dt + clip.rng.normal(0,.0005 if diesel else .00032)
        power = order[j % len(order)] * clip.rng.uniform(.91,1.09)
        clip.hit(at, power, exhaust, hiss=.03, wrap=True)
        clip.hit(at-.004, power*(1.03 if diesel else .49), valve,
                 hiss=.19, decay=.0026, wrap=True)
        clip.hit(at+.012, power*.36, [(380,.52,.009),(810,.29,.006)],
                 hiss=.12, decay=.0033, wrap=True)
    # Intake, fan, exhaust turbulence and the quieter gear train.
    pump = (1+np.cos(TAU*phase))*.5
    clip.audio += (.15+.12*pump) * clip.noise(50, 220)
    clip.audio += (.103+.134*pump**3) * clip.noise(180, 640)
    clip.audio += (.029+.071*pump**6) * clip.noise(650, 2950)
    clip.audio += .018 * clip.noise(2200, 5600)
    clip.audio += .045 * np.sin(TAU*phase*9 + .36*np.sin(TAU*phase))
    return clip.finish(True)


def _electric(rate):
    c = _Track(rate, 2.1, 610)
    s = c.t/c.length
    rotor = TAU * (42*s + .026*np.sin(TAU*3*s) + .008*np.sin(TAU*7*s))
    current = .84 + .1*np.sin(rotor) + .05*np.sin(rotor*2+.4)
    c.audio += current * (.42*np.sin(6*rotor) + .29*np.sin(12*rotor+.2)
                          + .09*np.sin(24*rotor) + .05*np.sin(48*rotor))
    c.audio += .07*np.sin(51*rotor+.31*np.sin(3*rotor))
    c.audio += .32*c.noise(62,230) + .17*c.noise(220,610)
    c.audio += current * (.085*c.noise(740,1650)+.032*c.noise(1900,5100))
    return c.finish(True)


def _chain(rate):
    c = _Track(rate, 2.4, 920)
    modes = [(620,.38,.008), (1295,.66,.006), (2120,.82,.007), (3590,.51,.003)]
    for i in range(44):
        # Pawl pair and the chain engaging the next tooth.
        at = c.length*i/44 + c.rng.normal(0,.001)
        strength = (.76+.18*np.cos(TAU*i/11))*c.rng.uniform(.76,1.09)
        c.hit(at,strength,modes,hiss=.48,decay=.0034,wrap=True)
        c.hit(at+.011,strength*.42,[(914,.57,.01),(2510,.72,.004)],
              hiss=.44,decay=.0023,wrap=True)
    c.audio += .068*c.noise(115,430) + .041*c.noise(410,3400)
    return c.finish(True)


def _road(rate, board):
    c = _Track(rate, 2.4, 706 if board else 702)
    s = c.t/c.length
    spin = TAU*(97 if board else 13)*s
    surface = 1 + .105*c.noise(.5,7) + .055*np.sin(spin)
    if board:
        # Both axles cross the same grain about a wheelbase apart. Bearing
        # rotation modulates the texture without adding a steady motor note.
        tread = (.15*c.noise(110,270) + .25*c.noise(255,410)
                 + .105*c.noise(630,950) + .048*c.noise(1350,3600))
        tread *= surface * (1 + .29*c.noise(18,94) + .16*np.sin(2*spin))
        c.audio += tread + .62*np.roll(tread,round(.067*rate)) + .072*c.noise(140,820)
        for start in c.rng.uniform(0,c.length,106):
            gain = c.rng.uniform(.18,.77)
            for d in [0.,.067]:
                c.hit(start+d,gain,[(308,.82,.009),(781,.48,.006),
                      (1490,.29,.003)],hiss=.24,decay=.003,wrap=True)
        for start in (.24, .83, 1.97):
            for d in (0., .067):
                c.hit(start+d,c.rng.uniform(.76,1.27),[(262,.79,.014),(568,.54,.01),
                      (1734,.48,.005)],hiss=.18,decay=.004,wrap=True)
    else:
        c.audio += surface * (.54*c.noise(54,215)+.29*c.noise(200,650)
                              + .12*c.noise(610,1560)+.057*c.noise(1300,5600))
        c.audio += (.05+.046*np.sin(21*spin))*c.noise(740,1840)
        for t in c.rng.uniform(0,c.length,42):
            c.hit(t,c.rng.uniform(.12,.51),[(380,.67,.012),(1190,.36,.007)],
                  hiss=.27,decay=.006,wrap=True)
    return c.finish(True)


def _skate(rate, take):
    # The unloaded tail slaps once. On landing the two trucks strike
    # separately, then the rider's weight damps the flex of the deck.
    pop = take == 0
    c = _Track(rate, .145 if pop else .225, 928+take)
    deck = [(263,.75,.024),(610,.62,.014),(1152,.51,.009),(2260,.25,.005)]
    loaded = [(125,.69,.022),(247,.58,.017),(456,.66,.014),(992,.52,.008),(2016,.35,.006)]
    contacts = [(.003,1)] if pop else [(.003,.86),(.003+(.035,.026,.041)[take-1],1)]
    for at, gain in contacts:
        modes = [(hz*c.rng.uniform(.94,1.06), amp, decay)
                 for hz,amp,decay in (deck if pop else loaded)]
        c.hit(at,gain,modes,hiss=.67 if pop else .52,decay=.003)
        c.hit(at+.0026,gain*.47,[(680,.85,.007),(1880,.54,.004)],hiss=.38,decay=.002)
        t = np.maximum(c.t-at,0)
        grain = c.noise(420,4300) if pop else c.noise(230,2600)
        c.audio += gain*.63*grain*(1-np.exp(-t/.0005))*np.exp(-t/(.012 if pop else .011))
    if not pop:
        t = np.maximum(c.t-contacts[-1][0],0)
        c.hit(contacts[-1][0]+.013,.28,[(573,.64,.011),(1760,.47,.005)],hiss=.5,decay=.005)
        c.audio += .16*c.noise(85,510)*(1-np.exp(-t/.008))*np.exp(-t/.046)
    return c.finish()


def _ignition(rate, start):
    c = _Track(rate, .60 if start else .45, 840 if start else 843)
    t = c.t
    key = [(850,.42,.013), (1840,.4,.016), (3280,.28,.007)]
    c.hit(.003,.82,key,hiss=.32,decay=.004)
    c.hit(.033,.61,key,hiss=.3,decay=.006)
    if start:
        gate = np.clip((t-.036)*45,0,1)*np.clip((.383-t)*22,0,1)
        spin = TAU*(158*t+385*t*t)+1.8*np.sin(TAU*10*t)
        c.audio += gate*(.23*np.sin(spin)+.086*np.sin(2*spin)+.035*np.sin(4*spin))
        c.audio += gate*(.09*c.noise(360,1600)+.049*c.noise(1200,4100))
        times = [.064,.168,.248,.312,.362,.397,.426,.456,.487,.52,.553]
        gains = [.34,.41,.42,.7,1.1,.97,.94,.81,.76,.64,.45]
    else:
        times = [.006,.041,.083,.134,.198,.297]
        gains = [.96,.88,.81,.67,.52,.28]
        c.hit(.333,.48,[(184,.84,.031),(884,.57,.008)],hiss=.17)
    for at,level in zip(times,gains):
        c.hit(at,level,[(86,1,.035),(137,.63,.022),(226,.38,.016),
              (417,.26,.011),(1032,.09,.004)],hiss=.087,decay=.008)
    return c.finish()


def _brake(rate):
    c = _Track(rate,.56,810)
    t = c.t
    gate = np.clip(t/.038,0,1) * np.clip((.49-t)*5,0,1)
    rubber = TAU*np.cumsum(845-520*t+46*np.sin(TAU*7*t)+22*c.noise(12,62))/rate
    c.audio += gate*(.29*np.sin(rubber)+.12*np.sin(2*rubber+.7)+.073*np.sin(3*rubber))
    c.audio += gate*(.23*c.noise(78,385)+.26*c.noise(470,1480)+.103*c.noise(1350,4900))
    c.hit(.423,.6,[(105,1,.039),(266,.34,.019),(703,.24,.013)],hiss=.11)
    return c.finish()


def _body(rate, action):
    c = _Track(rate, {'door':.48,'crash':.93,'rattle':.58}[action], 881+len(action))
    panel = [(76,1.2,.081),(121,.85,.06),(179,.55,.049),(291,.43,.039),
             (507,.27,.028),(943,.17,.017)]
    iron = [(278,.63,.037),(583,.4,.055),(926,.47,.072),(1583,.4,.043),(2560,.29,.021)]
    if action=='door':
        c.hit(.009,.34,[(918,.41,.009),(1950,.27,.006)],hiss=.38,decay=.004)
        c.audio += .117*c.noise(79,390)*np.exp(-((c.t-.071)/.049)**2)
        c.hit(.093,1.27,panel,hiss=.42,decay=.017)
        c.audio += .57*c.noise(65,360)*np.exp(-((c.t-.118)/.035)**2)
        c.hit(.111,.52,[(463,.68,.019),(1714,.36,.011)],hiss=.49,decay=.009)
        c.hit(.149,.35,[(322,.61,.024),(1477,.47,.011)],hiss=.21,decay=.005)
    elif action=='crash':
        c.hit(.004,1.02,iron,hiss=.6,decay=.025)
        c.hit(.017,1.36,panel,hiss=.28,decay=.062)
        c.hit(.039,1.15,[(56,1.04,.139),(113,.44,.102),(338,.25,.064)])
        c.audio += (.59*c.noise(43,216)+.29*c.noise(235,1410))*np.exp(-c.t/.188)
        for at in [.083,.116,.187,.249,.325,.455,.547,.612,.735]:
            modes = [(f*c.rng.uniform(.7,1.5),a,d*.82) for f,a,d in iron]
            c.hit(at,.55*np.exp(-at/.31),modes,hiss=.62,decay=.026)
    else:
        c.hit(.006,.78,panel,hiss=.18,decay=.009)
        for at,gain in [(.013,.83),(.071,.57),(.112,.91),(.152,.64),(.227,.52),
                        (.306,.47),(.352,.26),(.421,.26),(.484,.11)]:
            modes = [(f*c.rng.uniform(.92,1.07),a,d*.54) for f,a,d in iron]
            c.hit(at,gain,modes,hiss=.28,decay=.007)
            c.hit(at+.013,gain*.53,[(196,1,.022),(423,.36,.019)],hiss=.17,decay=.005)
    return c.finish()


def make(rate):
    return {
        'engine': _motor(rate,False), 'diesel': _motor(rate,True),
        'electric': _electric(rate), 'chain': _chain(rate),
        'wheels': _road(rate,False), 'roll': _road(rate,True),
        'skatePop': _skate(rate,0),
        **{f'skateLand{i}':_skate(rate,i) for i in (1,2,3)},
        'starter': _ignition(rate,True), 'stopMotor': _ignition(rate,False),
        'brake': _brake(rate),
        **{action:_body(rate,action) for action in ('door','crash','rattle')},
    }

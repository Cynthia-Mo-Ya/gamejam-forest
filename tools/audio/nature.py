"""Render the valley's original wind, water and songbird sounds offline.

All loops are synthesized on a circular timeline. Turbulent layers have
independent spectra and movement. Short events wrap across the seam, keeping
the density of leaves, droplets and bubbles the same there as elsewhere.
"""
import numpy as np
from scipy import signal


TAU = 2 * np.pi


class Field:
    def __init__(self, rate, seconds, seed):
        self.rate = rate
        self.rng = np.random.default_rng(seed)
        self.t = np.arange(round(rate * seconds)) / rate
        self.length = self.t.size / rate
        self.out = np.zeros_like(self.t)
        self.freq = np.fft.rfftfreq(len(self.t), d=1 / rate)

    def put(self, start, samples):
        i = round(start * self.rate) % len(self.out)
        split = min(len(self.out) - i, len(samples))
        self.out[i:i+split] += samples[:split]
        if len(samples) > split:
            self.out[:len(samples)-split] += samples[split:]

    def bed(self, low, high, order=3):
        """Band-limited, unit RMS noise with soft shoulders."""
        x = self.rng.standard_normal(len(self.t))
        f = np.maximum(self.freq, 1)
        filt = ((1 + (low / f)**(2*order)) * (1 + (f / high)**(2*order)))**-.5
        w = np.fft.irfft(np.fft.rfft(x) * filt, n=len(x))
        return w / w.std()

    def wave(self, speed):
        """Bounded irregular motion with random phase and periodic endpoints."""
        count = max(2, int(self.length * speed))
        phase = self.rng.uniform(0, TAU, count)
        t = TAU * self.t / self.length
        wave = sum(np.sin(t * (i + 1) + p) for i, p in enumerate(phase))
        return np.tanh(wave * (.82 / np.sqrt(count)))

    def bubbles(self, count, start, span, level, pitch=1, falloff=0):
        # Oscillations of entrained air with radius-dependent decay. Larger
        # cavities last longer. Small crowded bubbles make the bright spray.
        rand = self.rng.uniform
        for _ in range(count):
            u = rand()
            f = np.exp(rand(np.log(290), np.log(5350))) * pitch
            decay = rand(.006, .023) * (810 / f)**.45
            t = np.arange(round(5 * decay * self.rate)) / self.rate
            a = rand(.3, 1.25) * level * np.exp(-falloff * u)
            env = np.exp(-t / decay) * (1 - np.exp(-t * f * 1.42))
            sweep = rand(.015, .21)
            phase = TAU * f * (t + sweep * (t + decay * np.expm1(-t / decay)))
            self.put(start + u * span, a * env * np.sin(phase))

    def drop(self, start, freq, level):
        t = np.arange(round(.090 * self.rate)) / self.rate
        env = np.exp(-t * 76) * (1 - np.exp(-t * 1390))
        phase = TAU * freq * (t + .011 * np.expm1(-t * 62))
        self.put(start, level * env * (np.sin(phase) + .13 * np.sin(1.97 * phase)))

    def render(self, loop=False):
        x = self.out
        if loop:
            x -= x.mean()
        else:
            # Remove DC without introducing a step in the silent margins.
            fade = np.minimum(1, np.minimum(self.t / .003, self.t[::-1] / .035))
            fade = np.sin(fade * np.pi / 2)**2
            x -= np.dot(x, fade) / fade.sum()
            x *= fade
        return (x * (.985 / np.max(np.abs(x)))).astype(np.float32)


def _canopy(rate):
    f = Field(rate, 9.25, 42)
    breeze = f.wave(.48)
    gust = (.54 + .32*breeze + .15*f.wave(1.25))**2
    # Sheltered valley rumble and air around the higher branches.
    f.out += f.bed(96, 204) * (.136 + .045*breeze + .019*f.wave(1.3))
    f.out += f.bed(193, 481) * (.116 + .078*gust + .025*f.wave(1.4))
    f.out += f.bed(460, 1180) * (.076 + .079*gust + .021*f.wave(2.8))
    for lo, hi, amp in [(840, 2280, .072), (1800, 4600, .043), (4200, 8100, .026)]:
        f.out += f.bed(lo, hi) * amp * (.57 + gust) * (1 + .37*f.wave(3.5))
    # Small groups of dry leaves rub, then settle at different speeds.
    rand = f.rng.uniform
    layers = [f.bed(680, 2450), f.bed(1690, 5680), f.bed(3580, 7500)]
    for _ in range(77):
        center = rand(0, f.length)
        strength = (.027 + .079*gust[int(center*rate)]) * rand(.4, 1.12)
        for _ in range(f.rng.integers(4, 17)):
            dur = rand(.014, .101)
            n = round(dur * rate)
            i = f.rng.integers(0, len(f.t) - n)
            band = layers[f.rng.integers(0, 3)]
            grain = band[i:i+n] * np.hanning(n)**1.7
            f.put(center + rand(0, .47), grain * strength * rand(.31, .94))
    return f.render(loop=True)


def _current(rate, wash=False):
    f = Field(rate, 2 if wash else 6.5, 77 if wash else 82)
    surge = f.wave(1.12)
    froth = f.wave(3.7)
    if wash:
        # Close, low rolling bow wave. Keep the individual footfalls clear.
        layers = [(88, 243, .27), (198, 611, .36), (492, 1390, .21),
                  (1110, 3550, .128), (2340, 5760, .067)]
    else:
        layers = [(97, 280, .139), (223, 707, .24), (493, 1320, .19),
                  (1230, 3220, .126), (2800, 6390, .096), (5300, 8800, .044)]
    for lo, hi, amp in layers:
        f.out += f.bed(lo, hi) * amp * (1 + .26*surge + .17*froth + .28*f.wave(9))
    f.bubbles(520 if wash else 4820, 0, f.length, .29 if wash else .333,
              pitch=.72 if wash else 1)
    for _ in range(12 if wash else 46):
        start = f.rng.uniform(0, f.length)
        f.bubbles(46, start, .14, f.rng.uniform(.18, .52), pitch=f.rng.uniform(.64, 1.3))
    for _ in range(4 if wash else 28):
        f.drop(f.rng.uniform(0, f.length), f.rng.uniform(1320, 3750), f.rng.uniform(.28, .75))
    return f.render(loop=True)


def _impact(rate, i):
    big = i == 4
    f = Field(rate, [.447, .51, .391, .536, .846][i], 689 + i)
    rand = f.rng.uniform
    onset = .006
    scale = [.96, 1.07, .81, 1.12, 1.86][i]
    def puff(delay, attack, decay):
        t = np.maximum(0, f.t - delay*scale - onset) / scale
        return (1 - np.exp(-t / attack)) * np.exp(-t / decay)
    # The sole first presses into the water, then the displaced sheet breaks
    # into spray. A quieter second impulse is the trailing edge lifting out.
    f.out += f.bed(68 if big else 89, rand(186, 289)) * puff(0, .008, .049) * .47
    f.out += f.bed(209, rand(486, 848)) * puff(.004, .016, .068) * .49
    lift = [.074, .106, .058, .127, .091][i]
    for lo, hi, amp in [(570, 1500, .53), (1220, 3100, .43), (2400, 6970, .36)]:
        env = puff(rand(.007, .032), .017, .064)
        env += puff(lift + rand(0, .025), .009, .062) * rand(.42, .81)
        f.out += f.bed(lo, hi) * env * amp * (1 + .36*f.wave(28)) * (1 if big else .68)
    f.bubbles(163 if big else 59, .021, .124*scale, .49, pitch=.79, falloff=1.12)
    f.bubbles(220 if big else 98, lift*scale, .235*scale, .496, falloff=1.67)
    for _ in range(16 if big else 7):
        u = rand(.107, .378)
        f.drop(u*scale, rand(970, 3360), rand(.23, .57)*np.exp(-u*2.2))
    return f.render()


def _song(rate, i):
    # (onset, length, successive pitch control points in Hz, strength)
    phrases = [
        [(.018,.102,[3740,4280,4360,4040,3780],.88),
         (.167,.128,[3340,3180,2940,2780,2490],1),
         (.405,.090,[3860,4350,4220,3840],.76),
         (.55,.13,[3260,3160,2880,2790,2430],.84)],
        [(.012,.095,[2370,3460,4230,3920,2550],1),
         (.173,.057,[3810,4850,3620],.70),(.252,.061,[3520,4690,3250],.81),
         (.346,.082,[3440,4350,3150,2640],.65)],
        [(.018,.138,[2850,2980,3480,3400,2900],.94),
         (.246,.039,[4310,3660,3250],.66),(.31,.039,[4400,3890,3210],.63),
         (.374,.044,[4320,3880,3440],.54),(.487,.127,[3980,4440,3840,2940,2620],.86)]
    ]
    notes = phrases[i]
    f = Field(rate, notes[-1][0] + notes[-1][1] + .237, 97+i)
    for start, duration, pitch, strength in notes:
        n = round(duration*rate)
        t = np.arange(n) / rate
        u = t / duration
        hz = np.interp(u, np.linspace(0,1,len(pitch)), pitch)
        hz += 51*np.sin(TAU*t*f.rng.uniform(27,41)) + 17*np.sin(TAU*t*83)
        angle = TAU * np.cumsum(hz) / rate
        env = np.sin(np.pi*u)**.81 * (1 + .105*np.sin(TAU*t*37))
        chirp = np.sin(angle) + .091*np.sin(2*angle+.6) + .032*f.rng.normal(size=n)
        f.put(start, strength * env * chirp)
    # A few early echoes and a diffuse, filtered forest tail.
    impulse = f.rng.standard_normal(len(f.t)) * np.exp(-f.t*24)
    impulse[:round(.014*rate)] = 0
    impulse *= .25 / np.linalg.norm(impulse)
    impulse[0] = 1
    impulse[round(.036*rate)] += .1
    impulse[round(.081*rate)] -= .074
    f.out = signal.fftconvolve(f.out, impulse)[:len(f.t)]
    return f.render()


def make(rate):
    sounds = {'forest':_canopy(rate), 'river':_current(rate)}
    sounds.update({f'bird{i+1}':_song(rate, i) for i in range(3)})
    sounds.update({f'wet{i+1}':_impact(rate, i) for i in range(4)})
    sounds['splash'] = _impact(rate, 4)
    sounds['swash'] = _current(rate, wash=True)
    return sounds

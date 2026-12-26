"""Short, original instrument samples for the two arrangements in play/audio/music.ts."""
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve


def make(rate):
    rng = np.random.default_rng(819)
    tau = 2 * np.pi
    bank = {}

    def time(seconds):
        return np.arange(round(seconds * rate)) / rate

    def air(t, low, high):
        band = butter(2, [low, high], fs=rate, btype='bandpass', output='sos')
        x = sosfilt(band, rng.standard_normal(len(t)))
        return x / np.std(x)

    # Bake a small diffuse room into the notes. No live reverb / delay nodes
    # to ring over the menu or to feed into the cave's gameplay echoes.
    t = time(.36)
    room = air(t, 240, 4600) * np.exp(-t * 16) * (t > .024)
    room /= np.linalg.norm(room)

    def put(name, x, wet=.11):
        x = x + wet * fftconvolve(x, room)[:len(x)]
        x[:12] *= np.linspace(0, 1, 12)
        x[-960:] *= np.linspace(1, 0, 960)
        bank[name] = x

    # Each pluck starts a touch sharp, then settles as the upper partials die.
    for bass, name, midi in [(True, 'pizz', 43), (False, 'uke', 62)]:
        t = time(1.05 if bass else .83)
        hz = 440 * 2**((midi - 69) / 12)
        phase = tau * hz * (t - .00038 * np.exp(-t * 38))
        x = np.zeros_like(t)
        for k in range(1, 18):
            strength = np.sin(k * np.pi * (.26 if bass else .18)) / k**1.32
            decay = (3.6 if bass else 4.6) + k**1.36 * .68
            x += strength * np.sin(phase * k * (1 + .000038*k*k)) * np.exp(-t * decay)
        x *= 1 - np.exp(-t * 490)
        x += .17 * air(t, 170, 550 if bass else 1480) * np.exp(-t * 49)
        x += .074 * air(t, 950, 5200) * np.exp(-t * 155)
        put(name, x)

    # Tuned wood (A4), and a brighter metal tine (D6) for phrase endings.
    for name, hz, modes in [
        ('marimba', 440, [(1, 1, 5.7), (3.98, .31, 21), (9.89, .11, 52), (2, .12, 14)]),
        ('chime', 1174.66, [(1, 1, 3.3), (2.006, .23, 8), (3.51, .18, 6), (5.08, .13, 19)])
    ]:
        t = time(1.24 if name == 'chime' else .94)
        x = sum(a * np.sin(tau * hz * k * t) * np.exp(-d * t) for k, a, d in modes)
        x += .22 * air(t, 460, 4100) * np.exp(-t * 185)
        put(name, x * (1 - np.exp(-t * 830)), .19)

    # A breathy recorder in C5, with a small scoop and delayed vibrato.
    t = time(1.18)
    vibrato = np.clip((t-.09)*6, 0, 1) * np.sin(tau * 5.35*t)
    phase = tau * 523.251 * np.cumsum(1 - .043*np.exp(-t*78) + .005*vibrato) / rate
    x = np.sin(phase) + .18*np.sin(phase*2) + .12*np.sin(phase*3)
    x += .05 * air(t, 490, 1740) + .026 * air(t, 2000, 5600)
    x *= (1 - np.exp(-t * 57)) * np.exp(-t * 1.5) * (1 + .045*vibrato)
    put('recorder', x, .15)

    t = time(.16)
    x = air(t, 3600, 8800) * (1 - np.exp(-t * 145)) * np.exp(-t * 48)
    put('shaker', x, .05)
    t = time(.22)
    x = np.sin(tau*735*t) + .57*np.sin(tau*1110*t) + .55*air(t, 840, 3200)
    put('block', x * np.exp(-t*58))
    t = time(.41)
    x = np.sin(tau * (94*t - .54*np.exp(-t*61))) + .32*np.sin(tau*172*t)
    put('tom', x*np.exp(-t*15) + .21*air(t, 230, 2100)*np.exp(-t*94))
    return bank

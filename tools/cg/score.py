"""Score the 46 s Doudou Valley short. Run python3 tools/cg/score.py.

Needs NumPy, SciPy and soundfile. The game sound bank, procedural foley and
original notes below are mixed locally. On a Mac with GarageBand instruments
installed these play the orchestral parts. No standalone samples are exported.
Override the local sampler directory with DOUDOU_SAMPLER_DIR or set it to
an empty directory for the portable synthesized timbres.
"""
import base64
import json
import os
import re
from functools import lru_cache
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import maximum_filter1d, uniform_filter1d

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / '.work/cg/mix46.wav'
LIB = Path(os.getenv('DOUDOU_SAMPLER_DIR',
           '/Library/Application Support/GarageBand/Instrument Library/Sampler/Sampler Files'))
RATE = 48000
# Cue times are relative to the first cut inside the den, as in takes.js.
# The exterior is a pickup. After the impact the bear needs time to recover.
INTRO, IMPACT_CUT, RECOVERY = 3, 31.75, 3
LENGTH = 40 + INTRO + RECOVERY
FRAMES = RATE * LENGTH
rng = np.random.default_rng(237046)
pi2 = 2 * np.pi
music, fx, bed = [np.zeros((FRAMES, 2), 'f') for _ in range(3)]
bank = json.loads((ROOT / 'play/sound-bank.js').read_text('utf8')
                  .split('export const clips=')[1].strip().rstrip(';'))


def grid(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def level(db):
    return 10 ** (db / 20)


def norm(y):
    return y / max(1e-8, np.max(np.abs(y)))


def fade(x, seconds=.005, release=.06):
    a, b = (min(len(x), max(2, round(sec * RATE))) for sec in (seconds, release))
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.linspace(1, 0, b)
    return x


def filt(x, hz, mode='lowpass', order=2):
    return signal.sosfilt(signal.butter(order, hz, mode, fs=RATE, output='sos'), x, axis=0)


def noise(t, lo, hi):
    return norm(filt(rng.standard_normal(len(t)), [lo, hi], 'bandpass'))


def add(bus, at, x, db, pan=0):
    # Pan with constant power, preserving a mono-compatible centre.
    i = round((at + INTRO) * RATE)
    if i < 0:
        x = x[-i:]
        i = 0
    if i >= FRAMES or not len(x):
        return
    y = norm(x[:FRAMES-i]) * level(db)
    theta = (pan+1)*np.pi/4
    bus[i:i+len(y), 0] += y*np.cos(theta)
    bus[i:i+len(y), 1] += y*np.sin(theta)


@lru_cache(None)
def clip(name):
    y = (np.frombuffer(base64.b64decode(bank[name]), 'u1').astype(float) - 128) / 127
    return signal.resample_poly(y*np.abs(y), RATE, 24000)


def sfx(at, name, db=-16, pan=0, speed=1, lp=None, bus=fx, loop=1, start=0, dur=None):
    y = np.tile(clip(name), loop)
    ix = np.arange(int(start*RATE), len(y)-1, speed)
    if dur is not None:
        ix = ix[:round(dur*RATE)]
    y = np.interp(ix, np.arange(len(y)), y)
    if lp:
        y = filt(y, lp)
    add(bus, at, fade(y, .001, .04), db, pan)


def midi(note):
    if not isinstance(note, str):
        return note
    return (int(note[-1])+1)*12 + 'C D EF G A B'.index(note[0]) + note.count('#') - note.count('b')


def freq(note):
    return 440 * 2**((midi(note)-69)/12)


# Database paths and the typical stage positions of each orchestra section.
presets = {
    'fl': ('Flute Solo', 'sus_mf', -.32),
    'fl.': ('Flute Solo', 'stac_mp1', -.35),
    'cl': ('Clarinet Solo', 'sus_mf', -.11),
    'cl.': ('Clarinet Solo', 'stac_mp1', -.10),
    'cl!': ('Clarinet Solo', 'stac_f1', -.14),
    'tu': ('Tuba Solo', 'sus_mf', .18),
    'tu.': ('Tuba Solo', 'stac_mf1', .12),
    'tb': ('Trombones', 'sus_mf', .27),
    'tb.': ('Trombones', 'stac_mf1', .29),
    'tp': ('Trumpets', 'sus_mf', -.23),
    'tp.': ('Trumpets', 'stac_mf1', -.25),
    'tp!': ('Trumpets', 'stac_f1', -.23),
    'hr': ('French Horns', 'sus_mf', .12),
    'hr.': ('French Horns', 'stac_mf1', .17),
    'str': ('String Ensemble', '', -.44),
    'bs': ('Upright Jazz Bass', 'YTKBLONS1', 0),
}


@lru_cache(None)
def sources(inst):
    name, pattern, _ = presets[inst]
    samples = {}
    for path in sorted((LIB / name).rglob('*')):
        if not path.is_file() or pattern not in path.name:
            continue
        if inst == 'str' and not re.search(r'^\d\d[fm]', path.name):
            continue
        key = re.search(r'([A-G]#?\d)(?:X\d\d|(?: M)?\.wav)$', path.name)
        if key:
            samples.setdefault(midi(key[1]), path)
    return samples


@lru_cache(120)
def read(path):
    x, sr = sf.read(str(path), dtype='float32')
    if x.ndim > 1:
        x = x.mean(1)
    if sr != RATE:
        x = signal.resample_poly(x, RATE, sr)
    x = filt(x, 32, 'highpass')
    onset = max(0, np.argmax(abs(norm(x[:12000])) > .035)-120)
    return x[onset:]


def strike(inst, f, span):
    # Short tuned wood, a twinkling bell and a plucked resonator fill the gaps
    # between longer bowed or blown notes. These also form the portable kit.
    t = grid(span+.055)
    if inst == 'wood':
        y = sum(g*np.sin(pi2*t*f*r)*np.exp(-t*d)
                for r, g, d in [(1, 1, 12), (3.96, .32, 54), (9.87, .09, 77)])
        y += noise(t, 500, 5000)*.32*np.exp(-130*t)
    elif inst == 'bell':
        y = sum(g*np.sin(pi2*t*f*r)*np.exp(-t*d)
                for r, g, d in [(1, .85, 3.5), (1.004, .33, 5), (2.76, .26, 8), (5.44, .05, 13)])
    elif inst == 'pizz' or inst == 'bs':
        y = sum((1.35/k)*np.sin(pi2*t*f*k*(1+.00004*k*k)+k*.28)
                * np.exp(-t*(3+3*k)) for k in range(1, 11))
        y += .35*noise(t, f*.8, min(8300, f*9))*np.exp(-95*t)
    else:
        phase = t*f + .04*np.sin(pi2*5*t)
        y = sum(np.sin(pi2*phase*k)/k**1.35 for k in range(1, 9))
        if inst.startswith('cl'):
            y = np.sin(pi2*phase)+.36*np.sin(pi2*3*phase)+.12*np.sin(pi2*5*phase)
        return fade(y, .024, .085)
    return fade(y, .001, .055)


def play(at, inst, note, length, db, pan=None, bend=0, rubato=True):
    note = midi(note)
    pan = presets.get(inst, ('', '', -.2))[2] if pan is None else pan
    if rubato:
        at += rng.uniform(-.009, .009)
        db += rng.uniform(-.8, .8)
    pool = sources(inst) if inst in presets else {}
    if pool:
        root = min(pool, key=lambda k: abs(k-note))
        wave = read(pool[root])
        short = inst[-1] in '.!'
        tail = .058 if short else .12
        t = grid(length+tail)
        pitch = note-root + rng.uniform(-.027, .027)
        ix = np.cumsum(2**((pitch+bend*(t/t[-1])**1.85)/12))
        y = np.interp(ix, np.arange(len(wave)), wave, right=0)
        y = fade(y, .002 if inst != 'str' else .05, tail)
        if inst != 'bs':
            at -= min(.04, length*.125)
    else:
        y = strike(inst, freq(note), length)
    add(music, at, y, db, pan)


def chord(at, inst, notes, dur, db, spread=.5, strum=.009):
    notes = notes.split()
    for i, n in enumerate(notes):
        play(at+i*strum, inst, n, dur, db, spread*(2*i/(len(notes)-1)-1))


def line(start, beat, inst, pitches, db, gate=.58, swing=0, pan=None):
    """Whitespace marks pulses, underscores extend a note, '-' rests."""
    seq = pitches.split()
    for i, key in enumerate(seq):
        if key in ('-', '_'):
            continue
        span = 1
        while i+span < len(seq) and seq[i+span] == '_':
            span += 1
        loud = db + (1.5 if key[0] == '>' else 0) - (1.3 if i%2 else 0)
        play(start+beat*(i+swing*(i%2)), inst, key.strip('>'),
             beat*(span-1+gate), loud, pan)


def drum(at, kind, db, pan=0):
    t = grid(.32 if kind != 'brush' else .72)
    if kind == 'kick':
        z = np.sin(pi2*(59*t-1.18*np.exp(-90*t)))*np.exp(-16*t)
        z += noise(t, 800, 2700)*.14*np.exp(-200*t)
    elif kind == 'snare':
        z = .33*np.sin(pi2*176*t)*np.exp(-25*t)+noise(t, 880, 9500)*np.exp(-19*t)
    elif kind == 'brush':
        z = noise(t, 3400, 12800)*np.exp(-6*t)
    else:
        z = noise(t, 5000, 13000)*np.exp(-39*t)
    add(music, at, fade(z, .001, .01), db, pan)


def rhythm(at, dt, count, db):
    for i in range(count):
        off = i%2
        drum(at+dt*i, 'snare' if off else 'kick', db-1.5*off, -.1)
        drum(at+dt*(i+.57), 'hat', db-9+rng.random()*2, .39)


def score():
    # The bear window-shops in bed. B-D-G is the tune on his phone, too.
    basses = ['G2','D2','E2','B2','C2','D2']
    chords = ['B3 D4 G4','A3 D4 F#4','B3 E4 G4','A3 D4 F4','C4 E4 G4','C4 D4 F#4']
    for i, (bass, triad) in enumerate(zip(basses, chords)):
        at = .035+i*.81
        play(at, 'bs', bass, .48, -18)
        play(at+.38, 'wood', midi(bass)+12, .25, -25, .25)
        chord(at+.23, 'pizz', triad, .19, -25)
        chord(at+.64, 'pizz', triad, .12, -28)
    line(.04, .2025, 'cl.', '>B4 - D5 - G5 _ - A4 B4 D5 E5 - - G4 E4 - C4 - E4 G4 F#4 D4 A3 -', -18, .83, .13)
    line(.04, .405, 'tu.', 'G2 - D3 - E2 - B2 - C3 - D3 -', -23, .62)
    line(2.28, .2025, 'fl.', 'G5 - E5 D5 - C5 A4 - D5 -', -23, .55)
    chord(4.92, 'pizz', 'G2 D3 B3 G4 B4', .4, -22)
    play(5.01, 'cl.', 'G4', .34, -19)
    # No credit, no dinner. Leave room for the growl after the hinge squeak.
    play(5.93, 'tu.', 'G2', .26, -16)
    play(6.24, 'wood', 'G3', .29, -19, .3)
    play(7.13, 'tb', 'Eb3', .56, -21, bend=-3.5)
    play(8.42, 'cl.', 'D3', .21, -21)
    # The job ad blossoms into a fanfare, cut short by the incoming order.
    line(8.79, .145, 'wood', 'G3 B3 D4 G4 B4 D5 G5', -23, .84)
    line(8.85, .29, 'cl.', 'B3 D4 G4 B4 D5', -19, .66)
    chord(9.64, 'str', 'D3 A3 C4 F#4', .53, -23)
    for i, k in enumerate('D4 F#4 A4 C5 D5 F#5 A5 C6'.split()):
        play(9.66+.066*i, 'pizz', k, .37, -25, -.45+.125*i)
    chord(10.2, 'str', 'D4 G4 B4 D5', .62, -24)
    play(10.2, 'hr', 'G3', .55, -20)
    play(10.21, 'fl', 'D5', .46, -21)
    drum(10.20, 'brush', -25, -.5)
    line(11.38, .21, 'pizz', 'B3 D4 G4 E4 D4 A3', -20, .83, .14)
    line(11.38, .42, 'bs', 'G2 C3 D3 G2', -19, .87)
    chord(12.73, 'pizz', 'G3 B3 G4', .39, -24)
    # One hand. The other hand. An idea!
    play(13.58, 'cl.', 'A4', .2, -17)
    play(14.10, 'cl.', 'G4', .29, -18, bend=-1.8)
    play(14.51, 'tu.', 'F#2', .3, -21)
    line(14.89,.092,'pizz','F#3 A3 C4 D4 F#4',-22,.96)
    chord(15.36, 'pizz', 'G3 B3 D4 G4', .51, -23)
    play(15.36, 'bell', 'G5', .62, -19, .28)
    # The fists are three big downbeats. Clarinet answers the tree.
    for i,(at,n) in enumerate([(16.42,'G2'),(17.32,'A2'),(18.18,'B2')]):
        play(at, 'bs', n, .28, -16)
        play(at+.24, 'cl.', midi(n)+13, .14, -19)
        if i < 2:
            play(at+.435, 'wood', midi(n)+26, .19, -20, .3)
            play(at+.61, 'cl.', midi(n)+19, .14, -21)
    play(18.66,'tb','C4',.65,-19,bend=-9.4)
    # Cup rattles. A little dissonance, then a much larger bear.
    chord(19.8, 'str', 'A2 E3 B3 C4', .49, -25)
    line(19.98,.18,'tb.', 'A2 - Bb2 - - B2', -21, 1.2)
    chord(20.32, 'str', 'A2 Eb3 C4 F#4', .94, -21)
    for i in range(10):
        drum(20.42+.088*i, 'snare', -40+2*i, .2)
    play(20.49, 'hr', 'A3', .72, -21, bend=.8)
    chord(21.30, 'tb', 'A2 E3 A3', .74, -22)
    drum(21.32, 'brush', -20)
    # Three bars of chase. The offbeat brass makes room for the passing swarm.
    run = 22.65
    beat = (26.92-run)/12
    line(run-.38, .094, 'cl!', 'C4 D4 E4 G#4', -19, .97)
    rhythm(run, beat, 12, -19)
    for bar,(bass,triad) in enumerate([('A2','C4 E4 A4'),('F2','C4 F4 A4'),('E2','D4 E4 G#4')]):
        at=run+bar*beat*4
        for i in range(4):
            n=midi(bass)+(7 if i%2 else 0)
            play(at+i*beat, 'tu.', n, .17, -17)
            play(at+i*beat, 'bs', n-12 if n>45 else n, .23, -21)
            chord(at+(i+.5)*beat, 'pizz', triad, .16, -23)
        for j,n in enumerate(triad.split()):
            play(at+.5*beat, 'hr.', midi(n)-12, .15, -25, j*.35-.35)
            play(at+2.5*beat, 'tb.', midi(n)-12, .17, -24, j*.35-.35)
    line(run, beat/2, 'cl!',
         '>A4 C5 E5 - C5 B4 A4 E4 >A4 C5 F5 E5 C5 - A4 F4 '
         '>B4 G#4 E4 B4 C5 B4 A4 G#4', -16, .83)
    line(run, beat/2, 'fl.', '- - - E6 - D6 C6 - - - - - - F6 E6 C6 - - - - D6 C6 A5 F5', -22, .8)
    line(run+4*beat, beat, 'tp.', 'A4 - C5 A4 B4 G#4 B4 E5', -23, .52)
    line(27.02, .139, 'tp!', 'A5 E5 C5 A4', -18, .77)
    # Two menacing steps; a crescendo prepares a very undignified launch.
    line(27.99, .36, 'tu.', 'D3 C#3 C3', -18, .82)
    chord(28.72, 'str', 'D3 A3 C4', .62, -23)
    chord(29.34, 'str', 'D3 A3 C4 F#4', 1.27, -22)
    for i in range(20):
        drum(29.08+i*.079, 'snare', -39+i, rng.uniform(-.19,.19))
    for i in range(7):
        play(29.35+i*.18, 'hr.', 50+i, .145, -28+1.3*i)
    # A question from the same bear, now an impatient customer.
    play(31.96+RECOVERY,'wood','B3',.26,-21)
    play(32.21+RECOVERY,'wood','F#3',.29,-22)
    play(32.59+RECOVERY,'cl.','G3',.27,-19)
    line(34.13+RECOVERY,.25,'pizz','B3 - D4 - G4 - - -',-25,.67)
    play(35.96+RECOVERY,'cl.','B4',.20,-20,bend=2)
    # The opening tune comes back as a compact tutti tag.
    end = 37.5+RECOVERY
    beat = .277
    rhythm(end,beat,6,-20)
    drum(end,'brush',-20,-.55)
    line(end,beat/2,'cl!', '>B4 - D5 - G5 _ E5 D5 B4 A4 - - G4',-16,.89)
    line(end,beat,'tp.', 'B4 D5 G5 E5 D5 A4 G4',-18,.75)
    line(end,beat,'tu.', 'G2 D3 G2 C3 B2 D3 G2',-17,.81)
    for i,h in enumerate(['G3 D4 B4','C4 E4 G4','D4 F#4 C5','G3 B3 D4']):
        chord(end+beat*2*i,'hr.',h,.29,-24)
        if i < 3:
            chord(end+beat*(2*i+1),'pizz',h,.2,-23)
    chord(end+6*beat,'tb.', 'G2 D3 B3', .34, -20)
    chord(end+6*beat,'str','G3 D4 B4 G5',.44,-23)
    play(end+6*beat,'bell','G5',.75,-19,.2)


def sweep(at, duration, low, high, db=-17, pan=0, hard=1.):
    t = grid(duration)
    x = (t/duration)**hard
    centre = np.exp(np.interp(x, [0,1], np.log([low,high])))
    z = np.cumsum(centre) * (pi2/RATE)
    y = (np.sin(z)+.09*np.sin(2*z)+.055*noise(t,2000,5500))*np.sin(np.pi*t/duration)**.62
    add(fx, at, y, db, pan)


def wind(at, duration, db, low=140, high=2700, pan=0, rise=1):
    t = grid(duration)
    env = np.sin(np.pi*(t/duration)**rise)**1.6
    add(fx, at, noise(t,low,high)*env, db, pan)


def thump(at, db, f=73, pan=0):
    t = grid(.54)
    p = pi2*f*(t-.022*np.exp(-68*t))
    y = (.93*np.sin(p)+.45*np.sin(2*p))*np.exp(-17*t)
    y += .6*noise(t,210,1810)*np.exp(-85*t)
    add(fx, at, fade(y,.001,.08), db, pan)


def chink(at, base, db, pan=0):
    t = grid(.66)
    ring = sum(w*np.sin(pi2*f*base*t)*np.exp(-d*t)
               for f,w,d in [(1,1,11), (1.018,.51,14), (1.67,.34,17), (2.76,.19,29), (3.5,.18,29)])
    ring += noise(t,1100,6100)*np.exp(-45*t)
    add(fx,at,fade(ring,.001),db,pan)


def saucer(at):
    # The cup and its saucer have distinct, fixed resonances. The plate settles
    # in progressively shorter, drier rebounds, unlike the melodic phone chime.
    t = grid(.24)
    body = [(557,1,48),(1037,.35,32),(1677,.46,27),(2144,.5,24),(3713,.22,37)]
    for i,offset in enumerate((0,.052,.127,.162,.244,.273,.307)):
        y = sum(np.sin(pi2*t*hz)*gain*np.exp(-(decay+i*2)*t)
                for hz,gain,decay in body)
        y += 3.1*noise(t,550,7400)*np.exp(-162*t)
        add(fx,at+offset,fade(y,.0005,.03),-12.1-1.4*i,.2)
    sfx(at,'wood1',-21,.14,1.32,2200)


def buzz(at, length, f0, db, pan):
    t = grid(length)
    f = f0 * (1+.065*np.sin(49*t)+.076*np.sin(20*t)+.22*(t/length))
    z = pi2*np.cumsum(f)/RATE
    y = np.sin(2*z)+.58*np.sin(3*z)+.36*np.sin(4*z)+.33*noise(t,330,8600)
    y *= (.77+.23*np.sin(65*t))
    add(fx,at,fade(y,.09,.085),db,pan)


def stomach(at):
    # Two uneven, hollow gulps, then one last little bubble.
    t = grid(.55)
    grain = noise(t,55,1200)
    rumble = norm(filt(grain,180))
    f = np.interp(t,[0,.022,.065,.148,.21,.243,.296,.34,.389,.47,.55],
                    [102,224,157,82,69,104,198,144,164,91,65])
    z = pi2*np.cumsum(f*(1+.35*rumble+.084*np.sin(89*t)))/RATE
    y = np.sin(z)+.64*np.sin(2*z)+.34*np.sin(3*z)+.14*np.sin(5*z)
    y = y*(.78+.22*np.sin(157*t+1.6*np.sin(41*t)))+.95*rumble+.62*grain
    y *= .9*np.exp(-((t-.075)/.056)**2)+np.exp(-((t-.345)/.115)**2)
    for onset, hz, gain in [(0,248,1.21),(.058,306,.84),(.209,202,1.11),(.286,235,1),(.442,312,1.05)]:
        u = np.maximum(0,t-onset)
        y += gain*np.sin(pi2*hz*(u+8*u*u))*np.exp(-31*u)*(1-np.exp(-430*u))
    add(fx,at,fade(y,.006,.044),-10.6,-.06)


def phone(at, pan, paid=False):
    # Reprise the same interval on the two phones: we discover who ordered.
    for i,n in enumerate(('B5','D6','G6') if paid else ('B5','G5')):
        t = grid(.79)
        z = pi2*freq(n)*t
        y = (np.sin(z)+.29*np.sin(2*z)+.15*np.sin(3.03*z)*np.exp(-25*t))*np.exp(-6*t)
        add(fx, at+i*.103, fade(y, .004), -15.7+.45*i, pan)
    t=grid(.35)
    z=pi2*126*t
    vib=(np.sin(z)+.65*np.sin(2*z)+noise(t,320,600)*.42)
    vib*=np.sin(pi2*3*t)**2
    add(fx,at-.07,fade(vib,.008,.02),-21,pan)


def tap(at, pan):
    t = grid(.081)
    n = (noise(t,350,1200)+.32*noise(t,5000,9300))*np.exp(-55*t)
    add(fx,at,fade(n,.0006,.022),-13,pan)
    sweep(at+.008,.076,960,490,-23,pan)


def strain(at):
    # A rattling rubber stretch and an increasingly rapid wind-up.
    t = grid(1.52)
    p = t/t[-1]
    rate=7+30*p**2
    z = np.cumsum(rate)*pi2/RATE
    buzz = .5+.5*np.sin(z)
    wave = np.sin(np.cumsum(137+388*p+33*buzz)*pi2/RATE)
    y = (.42*wave+.66*noise(t,720,1800))*buzz**3*(.38+.62*p)
    add(fx,at,fade(y,.045,.09),-19,.06)
    wind(at+.08,1.48,-16,125,950,rise=2.55)
    sweep(at+.32,1.22,149,1203,-19,-.1,2.55)


def rocket(at):
    # Pulse-to-pulse aperiodicity plus two formants, with a separate low kick.
    t = grid(.76)
    p = t/t[-1]
    warp = np.interp(p,[0,.04,.16,.35,.52,.75,.81,1],[45,124,93,51,86,41,46,31])
    f = warp*(1+.17*noise(t,5,39)+.05*np.sin(pi2*t*28))
    z = np.cumsum(f)/RATE
    y = signal.sawtooth(pi2*z,.21)
    y *= 1+.35*np.sin(np.pi*z)+.22*noise(t,12,90)
    y += .31*noise(t,220,4000)
    y = (filt(y,[90,540],'bandpass')+norm(filt(y,[740,1050],'bandpass'))*.7+
         norm(filt(y,[1450,1900],'bandpass'))*.32)
    y *= np.interp(p,[0,.05,.28,.46,.52,.73,1],[0,1,.9,.4,.81,.53,0])
    add(fx,at,fade(y,.004,.052),-8)
    thump(at+.03,-6,62)
    sfx(at+.01,'repel1',-11,.05,.88)
    sfx(at+.23,'bearHit_heavy',-13,.33,1.21)
    wind(at+.07,.6,-14,90,970,.3)
    sweep(at+.28,.35,288,1530,-20,.38,.7)
    sweep(at+.61,.32,1420,266,-21,-.25,1.7)


def stereo_field():
    # Wind in the pines continues through cuts. The cave and cabin muffle it.
    for pan,start,rate in [(-.8,0,.972),(.72,3.17,1.036)]:
        sfx(-INTRO,'forest',-22,pan,rate,bus=bed,loop=6,start=start,dur=LENGTH)
    sfx(-INTRO,'river',-25,.18,1.01,2800,bus=bed,loop=8,dur=LENGTH)
    t=grid(LENGTH)-INTRO
    points=[(-INTRO,1),(-.32,.85),(0,.31),(5.7,.25),(6,.13),(12.8,.14),(13.65,.7),(15.65,.38),
            (15.99,.97),(19.28,.75),(19.64,.18),(21.9,.26),(22.65,.86),
            (28.6,.91),(30.59,.15),(31.31,.94),(32.8+RECOVERY,.52),(36+RECOVERY,.36),(37.65+RECOVERY,0)]
    x,y=zip(*points)
    bed[:] *= np.interp(t,x,y)[:,None]
    for at,k,db,p in [(.23,2,-30,-.5),(2.35,1,-32,.34),(13.52,1,-29,.45),
                       (16.06,2,-28,.3),(32.12+RECOVERY,1,-32,-.57),(35.30+RECOVERY,3,-33,.56)]:
        sfx(at,'bird'+str(k),db,p,rng.uniform(.88,1.06),6300,bus=bed)


def foley():
    stereo_field()
    sfx(.08,'rustle',-21,.29,.66)
    sfx(.64,'bearWarn_ranger',-25,-.09,.92,920)
    for i,at in enumerate([1.23,2.12,2.89]):
        wind(at,.23,-22,1000,5600,(-1)**i*.28)
        sweep(at+.01,.132,317,645,-27,.18)
    tap(3.28,.15)
    sfx(3.39,'note',-21,.3,1.08)
    tap(4.92,.13)
    phone(5.01,.06,True)
    # Wooden icebox, creaking hinge, fish bones on a plate and a hungry belly.
    sfx(5.97,'wood3',-19,-.35,.94)
    sfx(6.26,'wood1',-18,-.27,.98)
    sfx(6.55,'door',-14,.23,.91,2300)
    t=grid(.71)
    f=np.interp(t,[0,.16,.39,.58,.71],[316,614,470,620,408])*(1+.033*np.sin(72*t)+noise(t,6,35)*.04)
    z=np.cumsum(f)*pi2/RATE
    hinge=sum(np.sin(k*z)/k**.67 for k in range(1,7))
    add(fx,6.62,fade(hinge*(.65+.35*np.sin(t*47)),.085,.16),-22,.18)
    wind(6.77,1.63,-20,180,2550,.16)
    sweep(6.92,1.04,988,498,-30,.18)
    chink(7.72,1740,-25,.3)
    stomach(7.84)
    # Flyer, promised pay, then the same notification as the customer's phone.
    sfx(8.74,'paperDraw',-13,-.35,.8)
    sfx(9.13,'paperTurn',-17,.13,1.15)
    sfx(9.46,'paperFold',-18,-.17,1.14)
    for i,hz in enumerate([819,1088,1360,1630,2150]):
        chink(10.05+i*.062,hz,-19-.85*i,-.32+.14*i)
    sfx(10.13,'coin',-15,.11,1.18)
    wind(10.70,.30,-19,730,5200,.29)
    phone(10.96,-.17)
    tap(12.65,.15)
    phone(12.73,.04,True)
    # Empty hands, then the idea strikes.
    for at,p in [(13.54,-.39),(14.06,.38)]:
        sfx(at,'rustle',-19,p,1.13)
        wind(at-.06,.17,-21,600,1900,p)
    sfx(14.55,'tick',-22,-.11,.73)
    chink(15.35,1320,-17,.25)
    sfx(15.87,'grass1',-17,-.29,.92)
    for i,at in enumerate([16.42,17.32,18.18]):
        gain = [-9,-8,-6][i]
        p=.16 if i%2 else -.13
        sfx(at-.18,'swipe',gain-5,p,[.94,.97,.87][i])
        sfx(at,'chop'+str(i+1),gain,p,[1.11,.95,.78][i],5800)
        thump(at+.004,gain-3,120-13*i,p)
        if i<2:
            sfx(at+.27,'grass'+str(i+2),-20,-p,.9)
    sfx(18.54,'snap',-13,.21,.84)
    sfx(18.68,'fell',-9,.09,1.26)
    wind(18.67,.74,-17,150,1600,-.27)
    sfx(19.24,'rustle',-16,.32,.78)
    thump(19.38,-11,65)
    # Vibrations through the floor, a porcelain cup rattles on its saucer.
    thump(19.57,-18,98,.11)
    saucer(19.6)
    sfx(20,'bearWarn_heavy',-12,-.03,.95)
    sfx(20.52,'rustle',-17,.25,.68)
    wind(20.54,.79,-15,84,1430,-.27,1.57)
    sfx(21.27,'bearRoar_heavy',-7,0,1.04)
    sfx(21.34,'bearRoar_brush',-15,.18,1.08)
    thump(21.36,-12,54)
    # Wheels and heavy footsteps; the bees overtake Doudou from left to right.
    sfx(22.63,'skateLand1',-10,.15,1.08)
    sfx(22.65,'roll',-20,.26,1.24,loop=3,dur=4.28)
    sfx(22.71,'wheels',-26,-.21,1.32,loop=3,dur=4.18)
    for i in range(12):
        at=22.72+.337*i
        sfx(at,'grass'+str(1+i%4),-17+i*.14,-.37+.035*i,.72 if i%2 else .66,1500)
        thump(at,-19+i*.27,82 if i%2 else 73)
    sfx(23.23,'bearWarn_ranger',-17,-.35,1.1)
    sfx(24.11,'rustle',-12,.29,1.15)
    sfx(24.17,'swipe',-15,-.26,.73)
    sfx(24.3,'bees',-16,.4,1.1,loop=2,dur=2.52)
    for i in range(6):
        buzz(24.3+i*.29,.99,166+i*9,-18.5+i%3,-.72+i*.28)
    sfx(25.6,'bearRoar_ranger',-15,.12,1.14)
    sfx(26.59,'brake',-15,.32,1.48)
    sfx(26.9,'skatePop',-9,-.1,.89)
    sfx(26.92,'crash',-12,.14,1.38)
    sfx(26.94,'stone2',-14,.18,.86)
    sweep(26.96,.63,838,142,-19,-.3,1.6)
    sfx(27.65,'drop',-12,-.34,.79)
    thump(27.66,-9,74)
    sfx(27.75,'skateLand2',-15,.44,.81)
    sfx(27.98,'skateLand3',-21,.65,1.15)
    for i in range(2):
        at=27.99+.36*i
        thump(at,-16+i*2,74)
        sfx(at,'dirt'+str(i+1),-13,-.25,.75)
    sfx(28.55,'bearWarn_heavy',-15,.04,1.12)
    sfx(28.78,'rustle',-14,.21,.78)
    sfx(29.02,'grass2',-16,.25,.86)
    strain(29.13)
    rocket(30.74)
    # Soft ground, leaves and a wounded grunt. No wood on impact.
    thump(31.7,-7,64)
    sfx(31.7,'dirt3',-9,-.12,.65)
    sfx(31.73,'bearHit_ranger',-12,.22,.93)
    sfx(31.79+RECOVERY,'rustle',-13,-.42,.76)
    sfx(31.95+RECOVERY,'grass1',-16,.41,.73)
    # Record the bear's short warning, then play the same syllables through
    # the delivery worker's phone as the transcription comes into focus.
    memo=signal.resample_poly(clip('bearWarn_heavy'),4,5)
    t=np.arange(len(memo))/RATE
    memo=fade(memo*np.interp(t,[0,.14,.22,.36,.46,.64,.84],[.4,1,.09,1,.07,.81,0]))
    add(fx,32.23+RECOVERY,memo,-14,.06)
    add(fx,33.83+RECOVERY,filt(memo,[380,3200],'bandpass'),-18,-.12)
    sfx(32.50+RECOVERY,'paperDraw',-21,-.25,.88)
    wind(32.89+RECOVERY,.29,-17,400,4100,.04)
    thump(33.18+RECOVERY,-10,108)
    tap(33.18+RECOVERY,.08)
    phone(33.46+RECOVERY,-.18)
    # An awkward wait, a blink, a second reminder. Punch the logo right after it.
    sfx(35.88+RECOVERY,'rustle',-21,-.16,.79)
    sfx(35.99+RECOVERY,'tick',-20,-.12,.86)
    tap(36.65+RECOVERY,.22)
    phone(36.80+RECOVERY,.14)
    thump(37.5+RECOVERY,-10,65)
    sfx(37.5+RECOVERY,'chop2',-14,.02,.74)
    chink(39.18+RECOVERY,1190,-22,.25)


def approach():
    # A little horn call out in the woods. The flute hands the B-D-G
    # motif to the clarinet on the cut through the door.
    start = -INTRO
    sfx(start+.09,'bird3',-23,-.62,.95,bus=bed)
    sfx(start+.68,'bird1',-26,.49,1.12,bus=bed)
    wind(start+.24,1.81,-24,310,2400,-.3)
    sfx(start+1.15,'rustle',-25,.52,.59,3600)
    chord(start+.13,'str','G3 B3 D4',1.32,-29)
    line(start+.15,.235,'hr','B3 _ D4 _ G4 _ _',-21,.85)
    line(start+.54,.24,'pizz','G3 B3 D4 G4 B4',-24,.83)
    play(start+1.57,'bs','D2',.62,-21)
    chord(start+1.6,'str','D3 A3 C4 F#4',1.18,-28)
    line(start+1.64,.223,'fl','A5 _ F#5 _ D5 _',-21,.93)
    for i,n in enumerate(('D5','F#5','A5')):
        play(start+1.86+i*.085,'bell',n,.60,-27,.24-i*.20)
    # A wooden creak as the view settles on the hanging plaque.
    sfx(start+2.02,'wood3',-23,-.16,.8,2300)
    sfx(start+2.12,'door',-27,.06,.78,1200)
    line(start+2.49,.2025,'pizz','A3 D4',-23)


def seeing_stars():
    start = IMPACT_CUT
    sfx(start+.04,'rustle',-16,-.27,.64)
    sfx(start+.18,'grass2',-19,.20,.71)
    # Pitch and pan sway together as the gold stars pass by. Each
    # successive orbit takes a little longer and rings more quietly.
    for i,n in enumerate(('B5','D6','G6','D6','B5','D6','G6','D6','B5')):
        onset = .17+.149*i+.008*i*i
        phase = pi2*i/4
        t = grid(.43)
        drift = .045*np.sin(phase+pi2*1.27*t)-.118*t
        z = pi2*freq(n)*np.cumsum(1+drift)/RATE
        bell = np.sin(z)+.29*np.sin(2.01*z)+.12*np.sin(3.78*z)*np.exp(-13*t)
        add(fx,start+onset,fade(bell*np.exp(-9*t),.003),-20-.58*i,.65*np.cos(phase))
    play(start+.28,'tu','G2',1.32,-21,bend=-5.8)
    play(start+1.65,'cl.','D4',.21,-24,bend=-2.1)
    # Two quick ears flapping, a blink and a grunt as he gets his feet back.
    for i,offset in enumerate((1.95,2.08,2.21,2.32)):
        pan = .32 if i%2 else -.34
        sfx(start+offset,'rustle',-17-i,pan,1.28+.13*i)
        wind(start+offset,.15,-22-i,220,1600,pan)
    play(start+2.45,'wood','G4',.17,-19,.08)
    chink(start+2.46,1568,-23,.08)
    sfx(start+2.54,'grass3',-17,-.28,.89)
    sfx(start+2.57,'bearHit_heavy',-23,.16,1.32,1080)
    sfx(start+2.76,'grass1',-18,.25,.78)


def space(x, seconds):
    # Decorrelated, dark early reflections followed by a stereo diffuse tail.
    t = grid(seconds)
    wet = np.zeros_like(x)
    pad=round(RATE*.027)
    for channel in range(2):
        impulse=noise(t,175,5800)*np.exp(-7.2*t/seconds)
        impulse[:pad]=0
        impulse/=np.linalg.norm(impulse)
        for tap_at, gain in [(.023,.3),(.042,.31),(.061,-.21)]:
            impulse[round((tap_at+.006*channel)*RATE)] += gain
        y=.69*x[:,channel]+.31*x[:,1-channel]
        wet[:,channel]=signal.oaconvolve(y,impulse.astype('f'))[:FRAMES]
    return wet


def render():
    score()
    foley()
    approach()
    seeing_stars()
    # Clear room for order notifications, the tree, the roar and the launch.
    points=[(0,1.17),(4.59,1.16),(4.92,.81),(5.74,1),(8.72,1.11),(10.46,1.02),
            (10.87,.8),(11.27,1.06),(12.5,1.12),(12.66,.87),(13.44,1.11),
            (15.88,1),(18.18,.96),(19.68,.93),(20.92,1.04),(21.29,.61),
            (22.39,1.03),(24.1,.96),(24.4,.63),(25.33,.77),(26.1,1.01),
            (26.99,1.03),(29.86,1.06),(30.74,.62),
            (31.93,1.16),(33.03+RECOVERY,1.1),(35.9+RECOVERY,1.21),(37.5+RECOVERY,1),(39.31+RECOVERY,1.03)]
    q,vol=zip(*points)
    music[:]*=np.interp(grid(LENGTH)-INTRO,q,vol)[:,None]
    scene = music+.22*space(music,1.24)+fx+.13*space(fx,.85)+.57*bed
    scene = filt(scene,34,'highpass')
    # Link both sides, smooth over the transient, then use 4 ms of lookahead.
    mono = np.max(abs(scene),axis=1)
    env = uniform_filter1d(maximum_filter1d(mono, round(.115*RATE)), round(.071*RATE))
    scene *= np.maximum(1,env[:,None]/.21)**(-.56)
    scene = np.tanh(scene*3.34)
    peaks = maximum_filter1d(np.max(abs(scene),axis=1),round(.023*RATE))
    follower = uniform_filter1d(peaks,round(.008*RATE))
    scene *= np.minimum(1,.83/np.maximum(follower[:,None],1e-6))
    scene[:4800]*=np.linspace(0,1,4800)[:,None]
    scene[-12000:]*=np.linspace(1,0,12000)[:,None]
    assert scene.shape == (FRAMES, 2) and np.isfinite(scene).all()
    OUT.parent.mkdir(exist_ok=True,parents=True)
    sf.write(str(OUT), scene, RATE, subtype='PCM_24')
    print(f'{OUT}  {len(scene)/RATE:.3f} s • {RATE} Hz stereo • peak {20*np.log10(abs(scene).max()):.2f} dBFS')


if __name__ == '__main__':
    render()

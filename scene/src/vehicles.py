"""Low-poly vehicles and timber-yard props for the Resounding Timber Valley map.

Coordinate inputs use the design map convention: +x east, +y south, +z up.
Every movable vehicle part and every log has its own builder group so gameplay can
hide, detach, or replace it without having to split a combined mesh.
"""

from math import cos, pi, sin


def _ground(m, x, y):
    return m.ground(x, y)


def _log_end(m, name, x, y, z, radius, east_facing):
    """A readable cut face with two annual-ring discs, perpendicular to x."""

    side = 1 if east_facing else -1

    def disc(rad, color, bump):
        # The vertex order is outward-facing for each end cap.
        pts = []
        for i in range(10):
            a = (2 * pi * i / 10) * side
            pts.append((x + side * bump, y + cos(a) * rad, z + sin(a) * rad))
        m.face(pts, color)

    disc(radius * 0.93, "#E9B96F", 0.004)
    disc(radius * 0.56, "#B8753F", 0.007)
    disc(radius * 0.18, "#E8C77A", 0.010)


def _cargo_log(m, label, x1, x2, y, z, radius=0.26):
    """Independent, horizontal timber with bark and clearly visible cut ends."""
    m.group("Cargo_" + label,((x1+x2)/2,y,z),integrity=100)
    m.rod((x1, y, z), (x2, y, z), radius, "#77502E", n=8)
    # A lighter strip makes the log legible at phone-camera distance.
    m.beam((x1 + 0.10, y - radius * 0.62, z + radius * 0.38),
           (x2 - 0.10, y - radius * 0.62, z + radius * 0.38),
           radius * 0.14, "#9B6837")
    _log_end(m, label + "_west", x1, y, z, radius, False)
    _log_end(m, label + "_east", x2, y, z, radius, True)


def _wheel(m, group, x, y, base_z):
    m.group(group)
    # Wheels turn on the y axis, represented as a short rod.
    m.rod((x, y - 0.18, base_z + 0.39), (x, y + 0.18, base_z + 0.39),
          0.39, "#242A2B", n=10)
    m.rod((x, y - 0.195, base_z + 0.39), (x, y + 0.195, base_z + 0.39),
          0.15, "#C7D3CF", n=8)


def _pickup(m, name, cx, cy, color, loaded=0):
    """East-facing toy pickup, roughly 6.0 m by 2.6 m, with a detachable load."""
    road = _ground(m, cx, cy)
    # Chassis and cab remain separate from the cargo bed for simple upgrades.
    m.group("Vehicle_" + name + "_body")
    m.box((cx, cy, road + 0.66), (5.85, 2.48, 0.66), color)
    m.group("Vehicle_" + name + "_cab")
    m.box((cx + 1.25, cy, road + 1.34), (2.15, 2.30, 0.82), color)
    m.group("Vehicle_" + name + "_windshield")
    m.box((cx + 2.345, cy, road + 1.43), (0.07, 1.82, 0.54), "#9ED7DF")
    xx = cx + (-1.25 if name=="WestPark" else 1.25)
    for sign in (-1,1):
        m.box((xx,cy+1.154*sign,_ground(m,cx,cy)+1.454),(1.81,.045,.449),"#4D868E")
    m.box((xx,cy,_ground(m,cx,cy)+1.81),(2.32,2.48,.14),"#FAE9CD")
    m.group("Vehicle_" + name + "_bed")
    m.box((cx - 1.45, cy, road + 1.01), (2.35, 2.25, 0.12), "#4C3830")
    for side in (-1, 1):
        m.group("Vehicle_" + name + "_bedrail_" + ("south" if side > 0 else "north"))
        m.box((cx - 1.45, cy + side * 1.02, road + 1.36), (2.36, 0.11, 0.68), color)
    m.group("Vehicle_" + name + "_tailgate")
    m.box((cx - 2.59, cy, road + 1.28), (0.12, 2.23, 0.58), color)
    for dx, side in ((1.98, -1), (1.98, 1)):
        _wheel(m, "Vehicle_" + name + "_wheel_" + ("front_n" if side < 0 else "front_s"),
               cx + dx, cy + side * 1.15, road)
    for dx, side in ((-1.78, -1), (-1.78, 1)):
        _wheel(m, "Vehicle_" + name + "_wheel_" + ("rear_n" if side < 0 else "rear_s"),
               cx + dx, cy + side * 1.15, road)
    for side in (-0.66, 0.66):
        m.group("Vehicle_" + name + "_headlight_" + str(side))
        m.ball((cx + 2.98, cy + side, road + 0.76), (0.10, 0.22, 0.22), "#FFF1A6", n=8, rings=4)
    # Loaded logs remain separate groups. Their centres are offset in y so that
    # a future drop mechanic can remove a single log without affecting a strap.
    for i in range(loaded):
        y = cy + (i - (loaded - 1) / 2) * 0.62
        z = road + 1.43 + (0.12 if i == 2 else 0.0)
        _cargo_log(m, name + "_log" + str(i + 1), cx - 2.38, cx - 0.48, y, z)
        m.group("Cargo_" + name + "_strap" + str(i + 1))
        m.box((cx-1.48,y,z+.26),(.14,.57,.1),"#F9B931")
        for side in (-1,1):
            m.box((cx-1.48,y+side*.27,z+.014),(.13,.07,.56),"#F9B931")


def _empty_west_pickup(m, dx=0):
    """A parked empty pickup facing west. Build east-facing, then mirror x."""
    # Explicit construction keeps wheel and headlight groups meaningful after mirroring.
    cx, cy, name, color = 150.0 + dx, 101.0, "WestPark", "#E0A84D"
    z = _ground(m, cx, cy)
    m.group("Vehicle_" + name + "_body")
    m.box((cx, cy, z + 0.66), (5.85, 2.48, 0.66), color, rot=180)
    m.group("Vehicle_" + name + "_cab")
    m.box((cx - 1.25, cy, z + 1.34), (2.15, 2.30, 0.82), color, rot=180)
    m.group("Vehicle_" + name + "_windshield")
    m.box((cx - 2.345, cy, z + 1.43), (0.07, 1.82, 0.54), "#9ED7DF", rot=180)
    xx = cx + (-1.25 if name=="WestPark" else 1.25)
    for sign in (-1,1):
        m.box((xx,cy+1.154*sign,_ground(m,cx,cy)+1.454),(1.81,.045,.449),"#4D868E")
    m.box((xx,cy,_ground(m,cx,cy)+1.81),(2.32,2.48,.14),"#FAE9CD")
    m.group("Vehicle_" + name + "_bed")
    m.box((cx + 1.45, cy, z + 1.01), (2.35, 2.25, 0.12), "#4C3830", rot=180)
    for side in (-1, 1):
        m.group("Vehicle_" + name + "_bedrail_" + ("south" if side > 0 else "north"))
        m.box((cx + 1.45, cy + side * 1.02, z + 1.36), (2.36, 0.11, 0.68), color, rot=180)
    m.group("Vehicle_" + name + "_tailgate")
    m.box((cx + 2.59, cy, z + 1.28), (0.12, 2.23, 0.58), color, rot=180)
    for dx, side, row in ((-1.98, -1, "front_n"), (-1.98, 1, "front_s"),
                          (1.78, -1, "rear_n"), (1.78, 1, "rear_s")):
        _wheel(m, "Vehicle_" + name + "_wheel_" + row, cx + dx, cy + side * 1.15, z)
    for side in (-0.66, 0.66):
        m.group("Vehicle_" + name + "_headlight_" + str(side))
        m.ball((cx - 2.98, cy + side, z + 0.76), (0.10, 0.22, 0.22), "#FFF1A6", n=8, rings=4)


def _hand_cart(m):
    cx, cy, name = 35.0, 104.0, "HandCart"
    z = _ground(m, cx, cy)
    m.group("Vehicle_" + name + "_body")
    m.box((cx, cy, z + 0.53), (2.5, 1.28, 0.22), "#875738")
    for side in (-1, 1):
        m.group("Vehicle_" + name + "_rail_" + str(side))
        m.box((cx, cy + side * 0.54, z + 0.82), (2.35, 0.10, 0.55), "#B97B46")
    _wheel(m, "Vehicle_" + name + "_wheel_n", cx - 0.75, cy - 0.67, z)
    _wheel(m, "Vehicle_" + name + "_wheel_s", cx - 0.75, cy + 0.67, z)
    for side in (-1, 1):
        m.group("Vehicle_" + name + "_handle_" + str(side))
        m.rod((cx + 1.15, cy + side * 0.43, z + 0.70),
              (cx + 2.45, cy + side * 0.67, z + 1.05), 0.07, "#BA814D", n=8)
    _cargo_log(m, name + "_log1", cx - 0.98, cx + 0.92, cy - 0.27, z + 1.03, 0.22)
    _cargo_log(m, name + "_log2", cx - 0.98, cx + 0.92, cy + 0.27, z + 1.03, 0.22)


def _timber_yard(m, dx=0):
    # Props stay outside T's 6 m clear radius. Rack centre distance is 10.6 m.
    cx, cy = 146.0 + dx, 79.0
    z = _ground(m, cx, cy)
    for x, y, suffix in ((143.4 + dx, 78.1, "nw"), (148.6 + dx, 78.1, "ne"),
                         (143.4 + dx, 79.9, "sw"), (148.6 + dx, 79.9, "se")):
        m.group("Cargo_Yard_RackPost_" + suffix)
        m.cyl((x, y, _ground(m, x, y) + 1.25), 0.13, 2.5, "#5D412B", n=8)
    for y, suffix in ((78.1, "north"), (79.9, "south")):
        m.group("Cargo_Yard_RackRail_" + suffix)
        m.beam((143.3 + dx, y, z + 1.86), (148.7 + dx, y, z + 1.86), 0.15, "#704B30")
    for i, (y, height) in enumerate(((78.42, 0.55), (79.0, 0.84), (79.58, 0.55))):
        _cargo_log(m, "Rack_log" + str(i + 1), 143.65 + dx, 148.35 + dx, y, z + height, 0.24)
    # A sign faces the incoming south road. Three bars avoid text/font dependence.
    sx, sy = 146.0 + dx, 84.2
    sz = _ground(m, sx, sy)
    m.group("Cargo_Yard_SellWoodSign_post")
    m.rod((sx, sy, sz), (sx, sy, sz + 2.5), 0.12, "#754829", n=8)
    m.group("Cargo_Yard_SellWoodSign_board")
    m.box((sx, sy, sz + 2.10), (2.9, 0.16, 1.05), "#F3C45B")
    for i, length in enumerate((1.9, 1.35, 1.9)):
        m.group("Cargo_Yard_SellWoodSign_mark_" + str(i + 1))
        m.box((sx, sy - 0.095, sz + 2.38 - i * 0.27), (length, 0.035, 0.08), "#743B23")
    m.group("Cargo_Yard_SellWoodSign_logmark")
    m.rod((sx - 1.0, sy - 0.12, sz + 1.80), (sx - 0.46, sy - 0.12, sz + 1.80), 0.16, "#70452A", n=8)
    _log_end(m, "Yard_SellWoodSign", sx - 0.45, sy - 0.12, sz + 1.80, 0.16, True)


def build(m, data):
    """Create vehicles and sales-yard props. ``data`` is reserved for map variants."""
    if data.get('width',192) >= 512:
        # Keep the home handcart only. Legacy parked trucks and yard props were
        # lowland plaza dressing and would obstruct the switchback travel lane.
        _hand_cart(m)
        return
    _pickup(m, "RedLoaded", 120.0, 51.0, "#C94A3F", loaded=3)
    _pickup(m, "TealHalf", 108.0, 101.0, "#2A9B92", loaded=2)
    _hand_cart(m)
    dx=data.get('nodes',{}).get('T',{}).get('x',154)-154
    _empty_west_pickup(m, dx)
    _timber_yard(m, dx)

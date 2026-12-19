"""响木谷镇建筑。坐标与 design/layout.json 相同，+x 向东，+y 向南。"""
from math import cos, pi, sin
from mountain import elevation


WOOD = "#A7653D"
DARK_WOOD = "#6A3E2A"
LIGHT_WOOD = "#D99652"
CREAM = "#FFF1C4"
WINDOW = "#86D5DF"
ROOF = "#365D55"
RED = "#D9593D"
TEAL = "#21756D"
GOLD = "#F4C657"
INK = "#243C35"


def _rect(b):
    x0, y0, x1, y1 = b
    return x0, y0, x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2


def _gable(m, cx, cy, w, d, eave, ridge, color):
    """山墙屋顶，脊线沿 x 方向。"""
    m.face([(cx - w / 2, cy - d / 2, eave), (cx + w / 2, cy - d / 2, eave),
            (cx + w / 2, cy, ridge), (cx - w / 2, cy, ridge)], color)
    m.face([(cx + w / 2, cy - d / 2, eave), (cx + w / 2, cy + d / 2, eave),
            (cx + w / 2, cy, ridge)], color)
    m.face([(cx + w / 2, cy + d / 2, eave), (cx - w / 2, cy + d / 2, eave),
            (cx - w / 2, cy, ridge), (cx + w / 2, cy, ridge)], color)
    m.face([(cx - w / 2, cy + d / 2, eave), (cx - w / 2, cy - d / 2, eave),
            (cx - w / 2, cy, ridge)], color)
    m.beam((cx - w / 2 - .35, cy, ridge), (cx + w / 2 + .35, cy, ridge), .22, DARK_WOOD)
    # 屋脊与两侧压条会在斜俯视时打散大片纯色屋顶。
    for side in (-1, 1):
        for fraction in (.26, .53, .79):
            y = cy + side * d * fraction / 2
            z = ridge - (ridge - eave) * fraction
            m.beam((cx - w / 2, y, z), (cx + w / 2, y, z), .075, LIGHT_WOOD)


def _awning(m, cx, front_y, width, z, stripes):
    for i in range(6):
        color = stripes[i % len(stripes)]
        m.box((cx - width / 2 + width * (i + .5) / 6, front_y, z),
              (width / 6 + .05, 1.45, .14), color, rot=0)
    m.rod((cx - width / 2, front_y, z), (cx + width / 2, front_y, z), .10, DARK_WOOD, n=6)
    m.rod((cx - width / 2, front_y + 1.35, z), (cx + width / 2, front_y + 1.35, z), .10, DARK_WOOD, n=6)
    for x in (cx - width / 2, cx + width / 2):
        m.rod((x, front_y, .25), (x, front_y, z), .075, DARK_WOOD, n=6)


def _side_awning(m, front_x, cy, depth, z, stripes):
    for i in range(6):
        color = stripes[i % len(stripes)]
        m.box((front_x, cy - depth / 2 + depth * (i + .5) / 6, z),
              (1.45, depth / 6 + .05, .14), color, rot=0)
    m.rod((front_x, cy - depth / 2, z), (front_x, cy + depth / 2, z), .10, DARK_WOOD, n=6)
    for y in (cy - depth / 2, cy + depth / 2):
        m.rod((front_x, y, .25), (front_x, y, z), .075, DARK_WOOD, n=6)


def _window(m, x, y, z, width=1.5, rot=0):
    m.box((x, y, z), (width, .13, 1.35), WINDOW, rot=rot)
    m.box((x, y - .075, z), (.11, .07, 1.46), CREAM, rot=rot)
    m.box((x, y - .075, z), (width + .12, .07, .10), CREAM, rot=rot)


def _sign_post(m, x, y, z, color=WOOD):
    m.rod((x - .75, y, .15), (x - .75, y, z), .12, color, n=6)
    m.rod((x + .75, y, .15), (x + .75, y, z), .12, color, n=6)


def _shop_shell(m, bounds, door, wall, trim, awning, sign_z=5.3):
    x0, y0, w, d, cx, cy = _rect(bounds)
    x1, y1 = x0 + w, y0 + d
    door_x, door_y = door
    m.box((cx, cy, .16), (w + .7, d + .7, .32), DARK_WOOD)
    # Four thin walls leave the chosen map-node doorway genuinely open.
    wall_z, wall_h, gap = 1.7, 3.2, 2.1
    if door_y in (y0, y1):
        fixed_y = y1 if door_y == y0 else y0
        m.box((cx, fixed_y, wall_z), (w, .30, wall_h), wall)
        for a, b in ((x0, door_x - gap / 2), (door_x + gap / 2, x1)):
            if b > a:
                m.box(((a + b) / 2, door_y, wall_z), (b - a, .30, wall_h), wall)
        m.box((x0, cy, wall_z), (.30, d, wall_h), wall)
        m.box((x1, cy, wall_z), (.30, d, wall_h), wall)
        m.box((door_x, door_y + (.16 if door_y == y0 else -.16), 2.75), (2.36, .18, .16), trim)
        for x in (door_x - 1.05, door_x + 1.05):
            m.rod((x, door_y, .25), (x, door_y, 2.78), .11, trim, n=6)
    else:
        fixed_x = x1 if door_x == x0 else x0
        m.box((fixed_x, cy, wall_z), (.30, d, wall_h), wall)
        for a, b in ((y0, door_y - gap / 2), (door_y + gap / 2, y1)):
            if b > a:
                m.box((door_x, (a + b) / 2, wall_z), (.30, b - a, wall_h), wall)
        m.box((cx, y0, wall_z), (w, .30, wall_h), wall)
        m.box((cx, y1, wall_z), (w, .30, wall_h), wall)
        m.box((door_x + (.16 if door_x == x0 else -.16), door_y, 2.75), (.18, 2.36, .16), trim)
        for y in (door_y - 1.05, door_y + 1.05):
            m.rod((door_x, y, .25), (door_x, y, 2.78), .11, trim, n=6)

    if door_y == y1:  # L/Y 的南向门，雨棚和招牌都朝南
        _awning(m, cx, y1 + .76, w - .55, 3.55, awning)
        sign = (cx + w * .30, y1 + 1.12)
    elif door_y == y0:
        _awning(m, cx, y0 - .76, w - .55, 3.55, awning)
        sign = (cx + w * .30, y0 - 1.12)
    elif door_x == x0:  # I 的西向门
        _side_awning(m, x0 - .76, cy, d - .55, 3.55, awning)
        sign = (x0 - 1.12, cy + d * .28)
    else:
        _side_awning(m, x1 + .76, cy, d - .55, 3.55, awning)
        sign = (x1 + 1.12, cy + d * .28)
    for x in (cx - w * .28, cx + w * .28):
        _window(m, x, y0 - .08, 2.05, 1.2)
    _gable(m, cx, cy, w + .55, d + .6, 3.25, 5.05, trim)
    _sign_post(m, sign[0], sign[1], sign_z)
    return sign


def _cabin(m, b, door):
    x0, y0, w, d, cx, cy = _rect(b)
    m.group("Building_Cabin")
    m.box((cx, cy, .12), (w + .8, d + .8, .24), DARK_WOOD)
    # Wood plank walls. The east-facing H doorway is intentionally open.
    for y in (y0 + .18, y0 + d - .18):
        m.box((cx, y, 1.7), (w, .36, 3.25), WOOD)
    m.box((x0 + .28, cy, 1.7), (.55, d, 3.25), WOOD)
    m.box((x0 + w - .28, y0 + 2.4, 1.7), (.55, 4.8, 3.25), WOOD)
    m.box((x0 + w - .28, y0 + d - 2.4, 1.7), (.55, 4.8, 3.25), WOOD)
    # A permanently open, outward-swinging front door at H.
    m.box((door[0] + .68, door[1] + 1.15, 1.45), (.16, 2.05, 2.7), RED, rot=90)
    m.rod((door[0] + .62, door[1] - 1.15, .2), (door[0] + .62, door[1] - 1.15, 2.85), .12, CREAM, n=6)
    _gable(m, cx, cy, w + .95, d + .95, 3.35, 5.7, "#A84D3C")
    for x in (x0 + 2.8, x0 + 6.2):
        _window(m, x, y0 - .2, 2.1, 1.35)
    # Interior wardrobe, mirror and a clearly marked four-slot spawn carpet.
    m.box((x0 + 2.15, y0 + d - 1.2, 1.3), (1.7, .65, 2.45), "#794A34")
    m.box((x0 + 4.2, y0 + d - .5, 1.93), (1.38, .12, 1.85), WINDOW)
    m.box((x0 + 4.2, y0 + d - .60, 1.2), (1.65, .24, .36), GOLD)
    for ix in (18,22):
        for iy in (93,97):
            m.box((ix,iy,.284), (1.5,1.5,.038), TEAL if ix==18 else CREAM)
    m.box((20,95,.25), (7.2,6.9,.029), "#C25F34")
    for y in (90.6, 93, 97, 99.4):
        m.box((27.11,y,1.8),(.28,.31,3.21), DARK_WOOD)
    for y in (91.75,98.25):
        m.box((27.055,y,1.72),(.12,1.58,1.35), WINDOW)
        for zz in (1.02,1.72,2.4):
            m.box((27.18,y,zz),(.14,1.79,.114),CREAM)
        for yy in (y-.82,y,y+.82):
            m.box((27.18,yy,1.72),(.14,.11,1.46),CREAM)
    m.box((27.27,95,3.17),(.96,3.23,.26),DARK_WOOD)
    m.box((25.1,97.8,5.63),(.98,1.1,3.0),DARK_WOOD)
    m.box((25.1,97.8,7.11),(1.13,1.19,.3),CREAM)
    for xx in (18,21,24):
        _window(m,xx,101.01,1.77,1.85)

def _tool_shop(m, b, door):
    m.group("Building_ToolShop")
    x0, y0, w, d, cx, cy = _rect(b)
    sx, sy = _shop_shell(m, b, door, "#E7A949", DARK_WOOD, (CREAM, "#E56D3D"))
    m.beam((sx - 1.25, sy, 5.25), (sx + 1.15, sy, 6.55), .23, INK)
    m.beam((sx - .3, sy, 6.23), (sx + 1.35, sy, 5.0), .17, LIGHT_WOOD)
    m.box((sx - 1.72, sy, 5.2), (.28, .18, .9), INK, rot=0)
    for i in range(4):
        m.box((x0 + 2.0 + i * 2.4, y0 + 1.3, 1.18), (1.65, .7, 1.7), "#C47B36")


def _denim_shop(m, b, door):
    m.group("Building_DenimShop")
    x0, y0, w, d, cx, cy = _rect(b)
    sx, sy = _shop_shell(m, b, door, "#5A94BB", "#285270", (CREAM, "#4394C7"))
    # Raised jeans silhouette, leg gap visible from above.
    m.box((sx, sy - .78, 5.45), (.22, 1.1, 1.8), "#244E91")
    m.box((sx, sy + .78, 5.45), (.22, 1.1, 1.8), "#244E91")
    m.box((sx, sy, 6.1), (.22, 2.85, .85), "#315DA1")
    m.box((sx - .14, sy, 6.1), (.08, 2.45, .12), GOLD)
    for i in range(3):
        m.box((x0 + w - 1.1, y0 + 1.8 + i * 2.9, 1.1), (1.15, .62, 1.45), "#4478A8")


def _garage(m, b, door):
    m.group("Building_Garage")
    x0, y0, w, d, cx, cy = _rect(b)
    sx, sy = _shop_shell(m, b, door, "#548C75", "#264F47", (CREAM, "#4A9E7C"))
    # 竖直车轮由多根辐条和环构成，避免把圆柱横放在地上。
    for a in range(12):
        angle1, angle2 = 2 * pi * a / 12, 2 * pi * (a + 1) / 12
        m.rod((sx + cos(angle1) * 1.45, sy, 5.85 + sin(angle1) * 1.45),
              (sx + cos(angle2) * 1.45, sy, 5.85 + sin(angle2) * 1.45), .17, INK, n=6)
    for a in range(6):
        angle = 2 * pi * a / 6
        m.rod((sx, sy, 5.85), (sx + cos(angle) * 1.32, sy, 5.85 + sin(angle) * 1.32), .11, CREAM, n=6)
    m.ball((sx, sy, 5.85), (.29, .29, .29), GOLD, n=8, rings=4)
    m.box((cx, y0 + 3.5, .65), (4.4, 3.1, 1.1), "#D9743D")
    for x in (cx - 1.5, cx + 1.5):
        m.cyl((x, y0 + 3.55, .45), .48, .35, INK, n=8)


def _pet_shop(m, b, door):
    m.group("Building_PetShop")
    x0, y0, w, d, cx, cy = _rect(b)
    sx, sy = _shop_shell(m, b, door, "#C77494", "#7B3D62", (CREAM, "#E17EAA"))
    m.ball((sx, sy, 5.7), (1.35, .25, 1.15), "#FFCCA4", n=10, rings=5)
    for x, z in ((-1.08, 6.35), (-.36, 6.75), (.36, 6.75), (1.08, 6.35)):
        m.ball((sx + x, sy, z), (.36, .16, .43), "#FFCCA4", n=8, rings=4)
    for i in range(3):
        m.ball((x0 + 2.1 + i * 3.2, y0 + 2.0, 1.0), (.72, .72, .72), ["#F5C061", "#EFE5C7", "#6CA58A"][i], n=8, rings=4)


def _prize_shop(m, b, door):
    m.group("Building_PrizeShop")
    x0, y0, w, d, cx, cy = _rect(b)
    sx, sy = _shop_shell(m, b, door, "#8C72B7", "#513D78", (CREAM, "#AE87D1"))
    # Gift box and ticket plaque. Avoid gambling imagery and wording.
    m.box((sx, sy, 5.65), (2.55, .35, 1.75), RED)
    m.box((sx, sy - .21, 5.65), (.45, .14, 1.88), GOLD)
    m.box((sx, sy - .22, 6.57), (2.8, .15, .36), GOLD)
    m.ball((sx - .72, sy - .24, 6.83), (.48, .17, .3), GOLD, n=8, rings=4)
    m.ball((sx + .72, sy - .24, 6.83), (.48, .17, .3), GOLD, n=8, rings=4)
    for i in range(4):
        m.box((x0 + 1.8 + i * 2.25, y0 + 2.3, 1.1), (1.55, .55, 1.4), [RED, GOLD, TEAL, CREAM][i])


def _water_tower(m, dx=0):
    m.group("Building_WaterTower")
    cx, cy = 159 + dx, 30
    for angle in (45, 135, 225, 315):
        dx, dy = cos(angle * pi / 180) * 2.6, sin(angle * pi / 180) * 2.6
        m.rod((cx + dx, cy + dy, .1), (cx + dx * .52, cy + dy * .52, 8.5), .22, INK, n=6)
    m.rod((cx - 2.6, cy - 2.6, 3.0), (cx + 2.6, cy + 2.6, 3.0), .13, CREAM, n=6)
    m.rod((cx + 2.6, cy - 2.6, 3.0), (cx - 2.6, cy + 2.6, 3.0), .13, CREAM, n=6)
    m.cyl((cx, cy, 9.25), 3.15, 2.4, CREAM, n=12, top=2.75)
    for z in (8.45, 9.15, 9.85):
        m.cyl((cx, cy, z), 3.17 - (z - 8.45) * .08, .30, RED, n=12)
    m.cyl((cx, cy, 10.7), 2.1, .55, RED, n=12, top=.45)
    m.rod((cx, cy, 11.0), (cx, cy, 12.25), .09, INK, n=6)
    m.face([(cx, cy, 12.25), (cx + 1.8, cy, 11.78), (cx, cy, 11.45)], GOLD)


def _lift_group(m, name, z):
    """Flush a self-contained building and place its local zero on its pullout."""
    m.flush()
    m.groups[name].location.z += z


def build(m, data):
    """把全部建筑写入 m。每个建筑通过独立 group 输出。"""
    b = data["buildings_minxy_maxxy"]
    n = {key: (value["x"], value["y"]) for key, value in data["nodes"].items()}
    _cabin(m, b["cabin"], n["H"])
    if data.get('width',192) >= 512:
        # Each mountain shop is authored at local zero then moved to the exact
        # elevation of its designated doorway/pullout; no floating foundations.
        for name, fn, bounds, node in (
            ('Building_ToolShop', _tool_shop, b['tools'], 'L'),
            ('Building_Garage', _garage, b['garage'], 'V'),
            ('Building_PetShop', _pet_shop, b['pets'], 'Y'),
            ('Building_DenimShop', _denim_shop, b['denim'], 'I'),
            ('Building_PrizeShop', _prize_shop, b['prize'], 'Z'),
        ):
            fn(m, bounds, n[node])
            _lift_group(m, name, elevation(*n[node]))
        # The former lowland water tower is intentionally omitted on the pass.
    else:
        _tool_shop(m, b["tools"], n["L"])
        _denim_shop(m, b["denim"], n["I"])
        _garage(m, b["garage"], n["V"])
        _pet_shop(m, b["pets"], n["Y"])
        _prize_shop(m, b["prize"], n["Z"])
        _water_tower(m, n['T'][0] - 154)

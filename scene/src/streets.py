"""秋日乡镇的静态街景细节。只补充街道，不占用商店门洞。"""

from math import sin


INK = '#26463F'
WOOD = '#70462E'
PALE_WOOD = '#B77A46'
GLASS = '#71C9C3'
GLASS_LIGHT = '#A9E1D2'
GOLD = '#FFD16A'
FLOWER = ('#E55C49', '#F1B650', '#D7658C')


def _lamp(m, x, y, z, outward=1):
    """贴墙暖灯，灯罩微微前探但不占据门洞。"""
    m.rod((x, y, z - .34), (x, y, z + .26), .045, INK, n=6)
    m.rod((x, y, z + .2), (x, y + outward * .16, z + .2), .04, INK, n=6)
    m.ball((x, y + outward * .2, z + .15), (.16, .13, .18), GOLD, n=7, rings=4)
    m.cyl((x, y + outward * .19, z + .34), .18, .09, '#D77937', n=7, top=.13)


def _front_window(m, x, y, z, width=1.5, outward=1):
    """南北向橱窗。柜台在墙内，花箱一律放在街道一侧。"""
    m.box((x, y, z), (width, .1, 1.35), GLASS)
    for xx in (x - width / 2, x, x + width / 2):
        m.box((xx, y + .01, z), (.1, .16, 1.53), '#286B68')
    for zz in (z - .67, z + .67):
        m.box((x, y + .01, zz), (width + .1, .16, .1), '#286B68')
    # 玻璃内侧的浅色柜台、布卷与小罐使立面在近景中有深度。
    m.box((x, y - outward * .38, .9), (width - .18, .5, .48), '#F3D9A2')
    for dx, color in ((-.34, '#DB9152'), (0, '#F4B95E'), (.34, '#72A794')):
        m.cyl((x + dx, y - outward * .62, 1.25), .11, .25, color, n=6)
    m.box((x, y + outward * .33, .47), (width * .82, .42, .34), '#805039')
    for dx, color in ((-.38, FLOWER[0]), (0, FLOWER[1]), (.38, FLOWER[2])):
        m.rod((x + dx, y + outward * .27, .63), (x + dx, y + outward * .27, .9), .035, '#397046', n=5)
        m.ball((x + dx, y + outward * .27, .92), (.11, .08, .12), color, n=6, rings=3)


def _side_window(m, x, y, z, width=1.5):
    """西向橱窗，布局与南向窗一致。"""
    m.box((x, y, z), (.1, width, 1.35), GLASS)
    for yy in (y - width / 2, y, y + width / 2):
        m.box((x - .01, yy, z), (.16, .1, 1.53), '#286B68')
    for zz in (z - .67, z + .67):
        m.box((x - .01, y, zz), (.16, width + .1, .1), '#286B68')
    m.box((x + .38, y, .9), (.5, width - .18, .48), '#F3D9A2')
    for dy, color in ((-.34, '#DB9152'), (0, '#F4B95E'), (.34, '#72A794')):
        m.cyl((x + .62, y + dy, 1.25), .11, .25, color, n=6)
    m.box((x - .33, y, .47), (.42, width * .82, .34), '#805039')
    for dy, color in ((-.38, FLOWER[0]), (0, FLOWER[1]), (.38, FLOWER[2])):
        m.rod((x - .27, y + dy, .63), (x - .27, y + dy, .9), .035, '#397046', n=5)
        m.ball((x - .27, y + dy, .92), (.08, .11, .12), color, n=6, rings=3)


def _wall_detail(m, x0, x1, y, door_x, z=2.2):
    """浅木横条和立柱。门洞中央前后 1.6m 始终不放任何部件。"""
    for zz in (1.05, 2.18, 3.12):
        for a, b in ((x0 + .22, door_x - 1.6), (door_x + 1.6, x1 - .22)):
            if b > a:
                m.box(((a + b) / 2, y, zz), (b - a, .07, .08), '#D69757')
    for x in (x0 + .52, x1 - .52):
        m.box((x, y, z), (.13, .11, 2.9), '#A35E3B')


def _shop_front(m, label, bounds, door, orientation, windows):
    """每家店一个独立细节组。door 永远空出，花箱只贴橱窗。"""
    x0, y0, x1, y1 = bounds
    m.group('Detail_' + label)
    if orientation == 'south':
        y = y1 + .17
        _wall_detail(m, x0, x1, y, door[0])
        for x in windows:
            _front_window(m, x, y, 2.05)
        _lamp(m, door[0] - 1.45, y + .05, 3.1)
        _lamp(m, door[0] + 1.45, y + .05, 3.1)
    elif orientation == 'north':
        y = y0 - .17
        _wall_detail(m, x0, x1, y, door[0])
        for x in windows:
            _front_window(m, x, y, 2.05, outward=-1)
        _lamp(m, door[0] - 1.7, y - .05, 3.1, outward=-1)
        _lamp(m, door[0] + 1.7, y - .05, 3.1, outward=-1)
    else:  # denim shop has a west-side door and windows on the same side.
        x = x0 - .17
        for yy in (y0 + .55, y1 - .55):
            m.box((x, yy, 2.2), (.07, .13, 2.95), '#A35E3B')
        for y in windows:
            _side_window(m, x, y, 2.05)
        _lamp(m, x - .05, door[1] - 1.55, 3.1)
        _lamp(m, x - .05, door[1] + 1.55, 3.1)


def _flag_string(m, name, a, b, z):
    """短旗串悬在商店上方，不跨过收木场的主路线。"""
    m.group('Detail_' + name)
    ax, ay = a
    bx, by = b
    m.rod((ax, ay, z), (bx, by, z), .028, '#613F2D', n=5)
    for i, color in enumerate(('#E35E43', '#F2BE55', '#5A9E86', '#E77D5B', '#7AB0A0')):
        t = (i + 1) / 6
        x, y = ax + (bx - ax) * t, ay + (by - ay) * t
        low = z - .48 - .12 * sin(t * 3.14159)
        m.face([(x - .22, y, z - .02), (x + .22, y, z - .02), (x, y, low)], color)


def _home_life(m, data):
    """木屋南侧晾衣绳与低矮电杆，保持屋门视线通畅。"""
    b = data['buildings_minxy_maxxy']['cabin']
    x0, y0, x1, y1 = b
    m.group('Detail_HomeLife')
    base_a = m.ground(x0 + 1.6, y1 + 3.15)
    base_b = m.ground(x1 - 1.6, y1 + 3.15)
    a, bpt = (x0 + 1.6, y1 + 3.15, base_a + 2.85), (x1 - 1.6, y1 + 3.15, base_b + 2.85)
    for p, gz in (((a[0], a[1]), base_a), ((bpt[0], bpt[1]), base_b)):
        m.rod((p[0], p[1], gz), (p[0], p[1], gz + 3.12), .08, WOOD, n=6)
    # 三段略下垂的线和少量衣物，体积很薄，第一人称可从下方穿行观看。
    mid = ((a[0] + bpt[0]) / 2, (a[1] + bpt[1]) / 2, min(a[2], bpt[2]) - .35)
    m.rod(a, mid, .024, '#65514B', n=5)
    m.rod(mid, bpt, .024, '#65514B', n=5)
    for x, color in ((16.8, '#E2B654'), (19.7, '#619B9B'), (22.7, '#CB6951')):
        m.box((x, y1 + 3.15, mid[2] - .43), (.9, .045, .8), color)
    # 小水桶与南门木柴，位置都在门外通道的侧边。
    gz = m.ground(x1 + 1.75, y1 - 1.15)
    m.cyl((x1 + 1.75, y1 - 1.15, gz + .32), .3, .55, '#6A9F9B', n=8, top=.24)
    m.rod((x1 + 1.45, y1 - 1.15, gz + .6), (x1 + 2.05, y1 - 1.15, gz + .6), .035, INK, n=5)


def _wires(m, dx=0):
    """镇边电线杆，电线位于屋脊附近，镜头下不会横切店门。"""
    m.group('Detail_UtilityWires')
    poles = tuple((x + dx, y) for x, y in ((146.4, 44.5), (165.6, 44.5), (186.2, 44.5)))
    tops = []
    for x, y in poles:
        z = m.ground(x, y)
        m.rod((x, y, z), (x, y, z + 6.15), .11, WOOD, n=6)
        m.beam((x - .55, y, z + 5.65), (x + .55, y, z + 5.65), .08, INK)
        for dx in (-.38, .38):
            m.cyl((x + dx, y, z + 5.5), .08, .22, '#D9E4D8', n=6)
        tops.append((x, y, z + 5.63))
    for a, b in zip(tops, tops[1:]):
        mid = ((a[0] + b[0]) / 2, a[1], min(a[2], b[2]) - .56)
        # 两段直杆形成清楚的下垂电线轮廓，避开收木场上空。
        m.rod(a, mid, .024, '#35413D', n=5)
        m.rod(mid, b, .024, '#35413D', n=5)


def build(m, data):
    """添加五间店、木屋与镇边的生活化静态装饰。"""
    # These lowland facades/flags were authored around the old east plaza.
    # Mountain stores carry their own raised shells; retain only cabin life.
    if data.get('width',192) >= 512:
        _home_life(m, data)
        return
    b = data['buildings_minxy_maxxy']
    n = {key: (value['x'], value['y']) for key, value in data['nodes'].items()}
    dx = n['T'][0] - 154
    _shop_front(m, 'ToolShop', b['tools'], n['L'], 'south', (172.7 + dx, 181.4 + dx))
    _shop_front(m, 'PetShop', b['pets'], n['Y'], 'south', (153.0 + dx, 161.0 + dx))
    _shop_front(m, 'DenimShop', b['denim'], n['I'], 'west', (68.6 + dx, 75.4 + dx))
    _shop_front(m, 'Garage', b['garage'], n['V'], 'north', (158.4 + dx, 167.6 + dx))
    _shop_front(m, 'PrizeShop', b['prize'], n['Z'], 'north', (176.1 + dx, 184.0 + dx))
    _flag_string(m, 'Flags_North', (164.5 + dx, 62.5), (186.2 + dx, 62.5), 5.4)
    _flag_string(m, 'Flags_South', (154.5 + dx, 84.3), (185.6 + dx, 84.3), 5.35)
    _home_life(m, data)
    _wires(m, dx)

"""原创护林熊服饰。所有熊面朝 +Y，脸部正面始终留空。"""

from math import cos, pi, sin


def _ring(m, x, y, z, radius, color, width=.08, n=10):
    """用细杆构成水平饰带，避免用实心圆片遮住头部。"""
    pts = [(x + radius * cos(2 * pi * i / n), y + radius * sin(2 * pi * i / n), z)
           for i in range(n)]
    for a, b in zip(pts, pts[1:] + pts[:1]):
        m.rod(a, b, width, color, n=5)


def _light_dims(z):
    return {'head': z + 1.98, 'top': z + 2.72, 'shoulder': z + 1.55, 'body': z + 1.15}


def _heavy_dims(z):
    return {'head': z + 2.58, 'top': z + 3.63, 'shoulder': z + 2.0, 'body': z + 1.52}


def _ranger(m, x, y, z, variant):
    d = _light_dims(z)
    hat, band = ('#55623F', '#DCAE47') if variant == 0 else ('#3D7056', '#E87A42')
    # 阔檐帽放在耳朵上方，帽檐向后略大，正面仍可看见眼鼻。
    m.cyl((x, y - .04, d['top'] + .05), .95, .12, hat, n=10, top=.84)
    m.cyl((x, y - .12, d['top'] + .32), .52, .48, hat, n=9, top=.42)
    _ring(m, x, y - .12, d['top'] + .22, .54, band, .05, 9)
    m.ball((x + (-.37 if variant == 0 else .37), y + .39, d['top'] + .27),
           (.13, .05, .15), band, n=6, rings=3)
    # 背后的地图筒和指南针留下“巡林”剪影。
    m.rod((x + .72, y - .58, d['shoulder']), (x + .72, y - .58, z + .86), .13, '#D8C28C', n=7)
    m.ball((x - .58, y + .59, d['shoulder']), (.17, .08, .17), '#F2D26F', n=7, rings=4)


def _heavy(m, x, y, z, variant):
    d = _heavy_dims(z)
    armor = '#7A8175' if variant == 0 else '#916C4B'
    accent = '#D6B46A' if variant == 0 else '#6CA58A'
    # 大肩甲和背架拉宽轮廓，正面只停在肩线后方，不压眼鼻。
    for sx in (-1, 1):
        m.ball((x + sx * 1.55, y - .17, d['shoulder'] + .36),
               (.72, .68, .5), armor, n=8, rings=4)
        m.rod((x + sx * 1.65, y - .66, d['shoulder'] + .52),
              (x + sx * 1.16, y - .87, d['shoulder'] - .45), .09, accent, n=6)
    m.box((x, y - .94, d['shoulder'] + .36), (1.88, .3, 1.85), '#47534B')
    m.box((x, y - 1.11, d['shoulder'] + .74), (1.42, .16, .16), accent)
    # 两个挂钩或松果包让两个重熊版本一眼区分。
    if variant == 0:
        for sx in (-.54, .54):
            m.cyl((x + sx, y - 1.18, d['shoulder'] - .13), .16, .4, '#C77840', n=7, top=.11)
    else:
        for sx in (-.48, .48):
            m.ball((x + sx, y - 1.16, d['shoulder'] - .14), (.23, .14, .31), '#B88643', n=7, rings=4)


def _brush(m, x, y, z, variant):
    d = _light_dims(z)
    trunk, leaf = ('#6B4A30', '#4B8646') if variant == 0 else ('#775135', '#F27333')
    # 伪装枝从后脑和肩背伸出，前侧不跨越眼鼻平面。
    roots = ((-.43, -.37), (0, -.57), (.43, -.37))
    for i, (dx, dy) in enumerate(roots):
        tip = (x + dx * 1.65, y + dy * 1.8, d['top'] + .25 + .16 * (i == 1))
        m.rod((x + dx, y + dy, d['head'] + .24), tip, .06, trunk, n=5)
        m.ball(tip, (.31, .21, .19), leaf, n=6, rings=3)
    # 肩上的蕨叶用斜杆 + 叶球构成，远景看成一簇灌木。
    for sx in (-1, 1):
        a = (x + sx * .93, y - .34, d['shoulder'] + .15)
        b = (x + sx * 1.16, y - .69, d['shoulder'] + .7)
        m.rod(a, b, .055, trunk, n=5)
        m.ball(b, (.31, .18, .23), leaf, n=6, rings=3)
    if variant:
        m.ball((x, y - .72, d['shoulder'] + .05), (.32, .16, .42), '#8A6137', n=7, rings=4)


def _river(m, x, y, z, variant):
    d = _heavy_dims(z)
    orange = '#F28A36' if variant == 0 else '#DF5E36'
    # 救生衣的正面板停在眼睛下方，侧面浮力块形成橙色大轮廓。
    m.box((x, y + .92, d['body'] + .14), (1.92, .24, 1.04), orange)
    for sx in (-1, 1):
        m.ball((x + sx * 1.22, y + .03, d['body'] + .14), (.35, .64, .83), orange, n=7, rings=4)
    for zz in (d['body'] - .14, d['body'] + .39):
        m.box((x, y + 1.06, zz), (1.86, .08, .1), '#F8D16C')
    # 蛙镜搁在眼睛上方，镜片为青绿，带子绕到后脑。
    for sx in (-1, 1):
        m.ball((x + sx * .37, y + .9, d['head'] + .53), (.27, .08, .2), '#4AAFB1', n=8, rings=4)
    m.rod((x - .63, y + .81, d['head'] + .53), (x + .63, y + .81, d['head'] + .53), .045, '#243F4B', n=5)
    m.rod((x - .61, y + .65, d['head'] + .55), (x - .84, y - .36, d['head'] + .55), .045, '#243F4B', n=5)
    m.rod((x + .61, y + .65, d['head'] + .55), (x + .84, y - .36, d['head'] + .55), .045, '#243F4B', n=5)
    if variant:
        m.rod((x - .91, y - .8, d['body'] + .3), (x - .91, y - 1.45, d['body'] -.1), .06, '#A76A35', n=6)


def _honey(m, x, y, z, variant):
    d = _heavy_dims(z)
    cloth = '#F5D360' if variant == 0 else '#EFE4B6'
    # 养蜂帽为高顶帽和大檐，细网只落在两侧与背后，正面脸部不遮挡。
    m.cyl((x, y - .03, d['top'] + .05), 1.07, .1, cloth, n=10, top=.93)
    m.cyl((x, y - .08, d['top'] + .33), .58, .55, cloth, n=9, top=.48)
    for sx in (-1, 1):
        m.rod((x + sx * .86, y + .15, d['top']), (x + sx * .92, y - .56, d['head'] - .09), .026, '#6D7F6E', n=5)
        m.rod((x + sx * .92, y - .56, d['head'] - .09), (x + sx * .46, y - .75, d['head'] - .22), .026, '#6D7F6E', n=5)
    # 一只蜜桶或刷子垂在侧后方，作为“蜂窝势力”的清楚道具。
    sx = -1 if variant == 0 else 1
    m.cyl((x + sx * 1.45, y + .51, d['body'] -.15), .31, .55, '#C77C2B', n=8, top=.25)
    m.rod((x + sx * 1.21, y + .51, d['body'] + .15), (x + sx * 1.7, y + .51, d['body'] + .15), .045, '#663F2A', n=5)
    m.ball((x + sx * 1.44, y + .51, d['body'] + .13), (.17, .14, .12), '#F4C44D', n=7, rings=3)


def _runner(m, x, y, z, variant):
    d = _light_dims(z)
    red = '#E34D3E' if variant == 0 else '#C83F4A'
    # 红头带仅绕额头上沿，眼睛、鼻子和嘴均露出。
    _ring(m, x, y + .03, d['head'] + .42, .71, red, .07, 10)
    knot_x = -.67 if variant == 0 else .67
    m.ball((x + knot_x, y - .34, d['head'] + .42), (.12, .12, .12), red, n=6, rings=3)
    # 围巾从后颈高速飘起，长度和分叉方向区分两个版本。
    start = (x, y - .56, d['shoulder'] + .36)
    end = (x + (-.76 if variant == 0 else .76), y - 1.72, d['shoulder'] + (.8 if variant == 0 else .48))
    m.rod(start, end, .12, red, n=6)
    m.face([(end[0], end[1], end[2]), (end[0] + .28, end[1] + .08, end[2] - .32),
            (end[0] - .21, end[1] - .18, end[2] - .29)], red)
    # 跑鞋颜色只露在脚踝附近，保持长腿的追逐剪影。
    for sx in (-1, 1):
        m.box((x + sx * .48, y + .18, z + .135), (.66, 1., .26), '#EFCB62', rot=0)


def dress(m, x, y, z, kind, variant):
    """在调用者当前分组中追加服饰。kind 每种都有两版 variant。"""
    if variant not in (0, 1):
        raise ValueError('variant must be 0 or 1')
    choices = {
        'ranger': _ranger,
        'heavy': _heavy,
        'brush': _brush,
        'river': _river,
        'honey': _honey,
        'runner': _runner,
    }
    try:
        choices[kind](m, x, y, z, variant)
    except KeyError as exc:
        raise ValueError('unknown bear kind: ' + str(kind)) from exc

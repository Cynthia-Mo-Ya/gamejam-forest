"""可被攻击触发的原创蜂巢与中立蜜蜂。地图坐标为东、南、上。"""

from math import cos, sin, pi


# 每片可采伐林地挑两棵较粗的树。索引来自 design/layout.json 的 trees 数组。
# side 是蜂巢从树干伸出的方向，全部朝东南或南，避开玩家入林的一侧。
HOSTS = (
    (19, 0.707, 0.707),    # A 白桦林
    (244, 0.0, 1.0),
    (88, 0.707, 0.707),    # B 云杉林
    (201, 0.0, 1.0),
    (15, 0.707, 0.707),    # C 红枫坡
    (92, 0.0, 1.0),
)


def _branch(m, trunk, hive, color):
    """分叉承重枝。蜂巢用绳从外枝下悬挂，而不是穿进树冠。"""
    tx, ty, tz = trunk
    hx, hy, hz = hive
    fork = (tx + (hx - tx) * .42, ty + (hy - ty) * .42, tz + .76)
    outer = (hx, hy, hz + .83)
    m.rod((tx, ty, tz), fork, .115, color, n=6)
    m.rod(fork, outer, .09, color, n=6)
    m.rod((fork[0] - .22, fork[1] + .13, fork[2] + .06), outer, .065, color, n=6)
    m.rod(outer, (hx, hy, hz + .32), .034, '#C7A46A', n=5)


def _hive(m, x, y, z, dx, dy):
    """半米多半径的纹理蜂巢，正面开口朝分叉树枝的外侧。"""
    gold, shade, rim = '#D99A32', '#B96D22', '#F3C85B'
    # 三段不同半径的低模椭球形成水滴外轮廓。
    m.ball((x, y, z + .33), (.43, .36, .38), shade, n=9, rings=4)
    m.ball((x, y, z + .05), (.57, .46, .45), gold, n=9, rings=4)
    m.ball((x, y, z - .35), (.42, .35, .38), gold, n=9, rings=4)
    # 横向黄深纹与一个向外的巢口，远近都能辨认。
    for zz, radius in ((z + .29, .42), (z - .05, .55), (z - .36, .4)):
        m.cyl((x, y, zz), radius, .07, rim, n=9, top=radius)
    m.ball((x + dx * .46, y + dy * .51, z - .03), (.15, .11, .14), '#493322', n=8, rings=4)
    # 小木牌给预览和交互系统用，蜂巢被砍倒前处于安静状态。
    m.box((x - dx * .55, y - dy * .55, z - .1), (.42, .08, .28), '#755037', rot=0)


def _bee(m, x, y, z, phase):
    """黄黑条纹的低多边形蜜蜂，沿面朝方向呈轻微悬停。"""
    for j in range(5):
        radius=[.086,.132,.146,.132,.086][j]
        m.rod((x-.228+j*.09,y,z),(x-.138+j*.09,y,z),radius,'#392C23' if j%2 else '#FFBC16',8)
    m.ball((x-.238,y,z+.04),(.133,.134,.134),'#332820',7,4)
    m.ball((x-.29,y+.113,z+.062),(.035,.023,.034),'#FFF7CD',6,3)
    for dy in (-.104,.104):
        m.ball((x+.03,y+dy,z+.164),(.15,.082,.099),'#EBFCF5',6,3)
    m.rod((x-.26,y+.04,z+.11),(x-.355,y+.06,z+.196),.012,'#362522',5)

def _bees(m, x, y, z, dx, dy):
    """静息时仍可见的三只蜜蜂，攻击蜂巢后可把本组切换为追踪。"""
    positions = (
        (x-.96, y+.46, z+.02),
        (x+.97,y+.34,z-.18),
        (x+.79,y-.04,z+.58),
    )
    for phase, pos in enumerate(positions):
        _bee(m, *pos, phase / 3)


def build(m, data):
    """建造六个蜂巢与对应蜂群，返回近景优先的蜂巢坐标列表。"""
    result = []
    for index, dx, dy in HOSTS:
        tree = data['trees'][index]
        x, y = tree['x'], tree['y']
        ground = m.ground(x, y)
        # 巢中心距地约 2.15 米，离树干 1.5 米。由树枝从约 3.2 米处承托。
        hx, hy, hz = x + dx * 1.5, y + dy * 1.5, ground + 2.15
        branch_z = ground + 3.25
        tag = f'{index:03d}'

        m.group(
            f'Hive_{tag}', (hx, hy, hz), host_index=index, neutral=True,
            state='resting', trigger='hive_hit', release_group=f'Bees_{tag}'
        )
        _branch(m, (x, y, branch_z), (hx, hy, hz), '#754A2D')
        _hive(m, hx, hy, hz, dx, dy)

        m.group(
            f'Bees_{tag}', (hx, hy, hz), neutral=True, state='resting',
            trigger='hive_hit', target_policy='player_or_bear'
        )
        _bees(m, hx, hy, hz, dx, dy)
        result.append({'tree_index': index, 'x': hx, 'y': hy, 'z': hz})
    return result

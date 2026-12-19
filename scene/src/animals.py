"""原创低多边形护林动物。坐标遵循地图 x 向东、y 向南、z 向上。"""


import beargear


def _bear(m, x, y, z, heavy, colors, kind, variant):
    """面朝 +Y 的两种护林熊，重熊的轮廓和服装均不同。"""
    if heavy:
        fur, belly, cloth, trim = colors
        scale, head_z, body_z = 1.16, z + 2.58, z + 1.52
        # 重熊更阔、下盘更稳，是封锁桥头的大家伙。
        m.ball((x, y - .05, body_z), (1.48, .92, 1.48), fur, n=9, rings=6)
        m.ball((x, y + .34, z + 1.55), (1.08, .65, 1.18), belly, n=8, rings=5)
        m.ball((x, y + .18, head_z), (1.21, .82, 1.05), fur, n=9, rings=6)
        m.box((x, y - .58, z + 1.93), (2.95, .34, .56), cloth, rot=0)
        m.box((x, y + .55, z + 1.88), (2.7, .24, .18), trim, rot=0)
        # 斜挎的护林望远镜与橡果徽章让它在远处也能读出身份。
        m.rod((x - 1.12, y + .52, z + 2.34), (x + .95, y - .52, z + 1.61), .09, trim, n=6)
        m.cyl((x + .92, y - .47, z + 1.58), .2, .5, '#30433C', n=8, top=.2)
        m.ball((x + .4, y + .84, z + 2.2), (.15, .08, .15), trim, n=7, rings=4)
    else:
        fur, belly, cloth, trim = colors
        scale, head_z, body_z = .92, z + 1.98, z + 1.16
        # 轻熊窄肩、较长腿，适合作为林间的第一位追兵。
        m.ball((x, y, body_z), (.92, .64, 1.1), fur, n=8, rings=5)
        m.ball((x, y + .24, z + 1.12), (.67, .48, .77), belly, n=8, rings=5)
        m.ball((x, y + .08, head_z), (.82, .62, .72), fur, n=8, rings=5)
        m.box((x, y - .42, z + 1.45), (1.78, .26, .37), cloth, rot=0)
        m.box((x, y + .46, z + 1.43), (1.58, .16, .12), trim, rot=0)
        m.rod((x, y + .59, z + 1.36), (x, y + .76, z + .92), .055, trim, n=6)
        m.ball((x, y + .77, z + .9), (.12, .08, .12), trim, n=7, rings=4)

    m.ball((x,y+scale*.78,head_z-.217*scale),(.54*scale,.255*scale,.373*scale),belly,n=9,rings=5)
    # 共用五官。+Y 是脸的前方，因此鼻口、眼白在 y 正侧。
    for sx in (-1, 1):
        m.ball((x + sx * .55 * scale, y + .05, head_z + .57 * scale),
               (.32 * scale, .22 * scale, .32 * scale), fur, n=8, rings=5)
        m.ball((x+sx*.55*scale,y+.225*scale,head_z+.56*scale),
               (.19*scale,.074*scale,.185*scale),belly,n=7,rings=4)
        if kind == 'heavy' or kind == 'runner' and variant:
            m.ball((x+sx*.34*scale,y+.77*scale,head_z+.123*scale),
                   (.226*scale,.082*scale,.193*scale),'#2B2928',n=8,rings=4)
        if kind in ('heavy','runner','brush'):
            rise=.11 if not variant else -.046
            m.rod((x+sx*.16*scale,y+.88*scale,head_z+.234*scale),
                  (x+sx*.46*scale,y+.823*scale,head_z+(.234+rise)*scale),.044*scale,trim if variant else '#3D2B27',n=6)
        m.ball((x + sx * .32 * scale, y + (.865 if heavy else .754) * scale, head_z + .12 * scale),
               (.1 * scale, .07 * scale, .105 * scale), '#FFF4D6', n=7, rings=4)
        m.ball((x + sx * .32 * scale, y + (.917 if heavy else .806) * scale, head_z + .13 * scale),
               (.052 * scale, .035 * scale, .052 * scale), '#182A27', n=7, rings=4)
        # 手臂在身体两侧，略前伸，读成准备抓人的姿势。
        m.ball((x + sx * 1.0 * scale, y + .27 * scale, z + (1.44 if variant and sx==1 else 1.18) * scale),
               (.28 * scale, .34 * scale, .64 * scale), fur, n=7, rings=4)
        m.ball((x + sx * .52 * scale, y - .11 * scale, z + .39 * scale),
               (.4 * scale, .46 * scale, .42 * scale), fur, n=7, rings=4)
    m.ball((x, y + .938 * scale, head_z - .15 * scale),
           (.31 * scale, .17 * scale, .22 * scale), '#362A27', n=8, rings=5)
    m.rod((x - .19 * scale, y + .997 * scale, head_z - .42 * scale),
          (x + .19 * scale, y + .997 * scale, head_z - .42 * scale), .035 * scale, '#362A27', n=6)


def _beaver(m, x, y, z):
    """面朝南方的河狸。方形尾和门牙让它可从远处辨认。"""
    fur, belly = '#714832', '#CE9D69'
    m.ball((x, y, z + .75), (.54, .75, .66), fur, n=8, rings=5)
    m.ball((x, y - .39, z + 1.18), (.5, .48, .47), fur, n=8, rings=5)
    for sx in (-1, 1):
        m.ball((x + sx * .32, y - .43, z + 1.53), (.18, .18, .18), fur, n=7, rings=4)
        m.ball((x + sx * .18, y - .82, z + 1.28), (.08, .045, .085), '#1C2927', n=7, rings=4)
        m.ball((x + sx * .49, y - .04, z + .61), (.14, .2, .31), fur, n=7, rings=4)
    m.ball((x, y - .86, z + 1.1), (.18, .1, .13), '#302522', n=8, rings=5)
    m.box((x - .16, y - .84, z + .93), (.14, .07, .2), '#FFF6D7')
    m.box((x + .16, y - .84, z + .93), (.14, .07, .2), '#FFF6D7')
    for side in (-1,1):
        m.ball((x+side*.28,y-.24,z+.16),(.19,.26,.17), '#422917',n=7,rings=4)
    # 尾巴贴地伸向身后，采用扁方体而不是熊的圆尾，轮廓差别明确。
    m.box((x, y + .82, z + .27), (.58, 1.1, .14), '#573927', rot=0)
    for off in (-.28, 0, .28):
        m.rod((x + off, y + .36, z + .37), (x + off, y + 1.24, z + .37), .025, '#A87550', n=5)
    # 小工具腰包，表达“帮忙砍树”的功能，但不引用既有角色。
    m.box((x, y + .31, z + .92), (.67, .2, .28), '#D78435', rot=0)
    m.rod((x - .18, y - .18, z + .73), (x - .57, y - .37, z + .39), .06, '#7B9A4E', n=6)


def _dog(m, x, y, z):
    """面朝南方的牧羊犬。竖耳、双色被毛、卷尾方便与河狸区分。"""
    fur, dark, cream = '#D9C28D', '#344D43', '#FFF0C6'
    m.ball((x, y, z + .73), (.48, .75, .59), fur, n=8, rings=5)
    m.ball((x, y - .52, z + 1.16), (.42, .48, .45), fur, n=8, rings=5)
    m.ball((x, y - .88, z + 1.03), (.31, .31, .25), cream, n=8, rings=5)
    for sx in (-1, 1):
        m.face([(x + sx * .26, y - .61, z + 1.44), (x + sx * .53, y - .44, z + 1.9),
                (x + sx * .08, y - .55, z + 1.7)], dark)
        m.ball((x + sx * .19, y - .88, z + 1.28), (.075, .045, .08), '#1A2927', n=7, rings=4)
        # 前后腿采用深色袜子，移动时的腿部节奏清楚。
        for yy in (-.31, .42):
            m.ball((x + sx * .31, y + yy, z + .35), (.16, .18, .43), dark, n=7, rings=4)
            m.ball((x + sx * .31, y + yy - .06, z + .08), (.19, .24, .12), cream, n=7, rings=4)
    m.ball((x, y - 1.12, z + 1.03), (.13, .09, .11), '#1D2726', n=8, rings=5)
    m.box((x, y - .18, z + 1.13), (.82, .15, .16), '#D94D35', rot=0)
    m.cyl((x, y - .27, z + 1.02), .09, .05, '#F2CA57', n=7)
    # 卷尾竖起，巡逻时作为很醒目的方向提示。
    m.rod((x, y + .61, z + .9), (x, y + .92, z + 1.38), .11, dark, n=7)
    m.rod((x, y + .92, z + 1.38), (x + .23, y + .8, z + 1.57), .1, dark, n=7)


# 毛皮、口鼻和腹部、服装、金属件、体宽、身高、朝向。
BEARS = {
    "Ranger1": ("#A45A38","#F4C77E","#267553","#F9CA56",.98,1.02,14),
    "Ranger2": ("#5C3830","#E0A26C","#2D6754","#ECA24E",1.11,.92,-46),
    "Heavy1": ("#3D4046","#B8A485","#2F5155","#E3AE53",1.07,.99,30),
    "Heavy2": ("#86432D","#F0C081","#315059","#8BCCC3",.96,1.1,8),
    "Brush1": ("#63583B","#D6BA7D","#407652","#CCC751",1.03,.88,20),
    "Brush2": ("#C4562F","#FFE0AF","#6C3033","#FFB34A",.90,1.04,-14),
    "River1": ("#374C58","#EDD6AE","#336472","#F4A549",.94,.91,-26),
    "River2": ("#DCD5BD","#FFEDD0","#367684","#EB694D",.86,1.03,43),
    "Honey1": ("#C67A28","#FFE199","#7C4F37","#F3C43B",.92,.82,24),
    "Honey2": ("#713725","#E9AF67","#7A5039","#F1D159",1.02,.89,-62),
    "Runner1": ("#BD6130","#FFD998","#B34037","#DB3935",.79,1.07,-120),
    "Runner2": ("#303134","#F3E9CB","#B44544","#FDD75A",.91,.97,-20),
}


def build_bears(m, data):
    """每只熊单独设脚底枢轴，名字和类型随 GLB 传给运行端。"""
    for entry in data['bears']:
        key, x, y = entry['id'], entry['x'], entry['y']
        kind, variant = entry['kind'], entry['variant']
        name, z = 'Animal_' + key, m.ground(x,y)
        m.group(name, (x,y,z), role=kind, nickname=entry["name"], variant=variant, actor="bear")
        colors, width, height, yaw = BEARS[key][:4], *BEARS[key][4:]
        heavy = kind in ('heavy', 'river', 'honey')
        _bear(m, x, y, z, heavy, colors, kind, variant)
        beargear.dress(m,x,y,z,kind,variant)
        m.flush()
        m.groups[name].scale=(width, width, height)
        m.groups[name].rotation_euler.z=yaw*0.01745329252

def build(m, data):
    """Legacy full wildlife build; authoring map now calls build_bears only."""
    build_bears(m,data)
    x, y = 153, 62.8
    m.group('Animal_Beaver',(x,y,m.ground(x,y)))
    _beaver(m, x, y, m.ground(x, y))

    x, y = 161, 62.8
    m.group('Animal_Dog',(x,y,m.ground(x,y)))
    _dog(m, x, y, m.ground(x, y))

def build_pets(m):
    """The shop's two static animal mascots; no wildlife encounters."""
    x,y=153,62.8
    m.group('Animal_Beaver',(x,y,m.ground(x,y)));_beaver(m,x,y,m.ground(x,y))
    x,y=161,62.8
    m.group('Animal_Dog',(x,y,m.ground(x,y)));_dog(m,x,y,m.ground(x,y))

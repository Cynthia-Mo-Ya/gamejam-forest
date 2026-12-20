"""Render the presentation map from the current layout.json, north-up."""
import html
import json
import sys
from pathlib import Path

import contourpy
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / 'scene' / 'src'))
from mountain import elevation

DATA = json.loads((ROOT / 'layout.json').read_text(encoding='utf8'))
NODES, EDGES = DATA['nodes'], DATA['edges']
W, H = DATA['width'], DATA['height']
CANVAS_W, CANVAS_H, SCALE = 2208, 1260, 5
OX, OY = (CANVAS_W - W * SCALE) / 2, 170
INK, PAPER, TEAL, RED, BLUE = '#163e37', '#fff9e9', '#117d80', '#d65727', '#386497'
OUT = []


def crossing_specs():
    """Accept the legacy tuple table and the newer explicit crossing records.

    The picture is deliberately driven by layout data: bridge art must not
    silently disagree with a later whitebox adjustment.
    """
    raw = DATA.get('crossings') or DATA.get('crossings_width_length_name', {})
    defaults = {
        'U': ('北石桥', '重货保护', 'stone'),
        'M': ('倒树桥', '初次靠近倒树成桥', 'fallen'),
    }
    result = {}
    for key, value in raw.items():
        if isinstance(value, dict):
            width, length = value.get('width', 12), value.get('length', 14)
            name = value.get('name', defaults.get(key, (key, '', ''))[0])
            role = value.get('role', defaults.get(key, ('', '', ''))[1])
            style = value.get('style', defaults.get(key, ('', '', ''))[2])
        else:
            width, length, name = value
            _, role, style = defaults.get(key, (name, '', 'road'))
        result[key] = {'width': width, 'length': length, 'name': name,
                       'role': role, 'style': style}
    return result


def cable_spec():
    """Read an optional double-cable return. Falls back cleanly on old maps."""
    raw = DATA.get('cableway') or DATA.get('cable', {})
    station = raw.get('station') or raw.get('from')
    home = raw.get('return') or raw.get('to')
    if isinstance(station, str) and station in NODES:
        station = [NODES[station]['x'], NODES[station]['y']]
    if isinstance(home, str) and home in NODES:
        home = [NODES[home]['x'], NODES[home]['y']]
    if not station and 'O' in NODES:
        station = [NODES['O']['x'], NODES['O']['y']]
    if not home:
        home = [79, 76] if 'O' in NODES else None
    return (tuple(home), tuple(station)) if home and station else None


def p(point):
    return OX + point[0] * SCALE, OY + point[1] * SCALE


def add(value): OUT.append(value)


def text(point, label, size=22, color=INK, anchor='middle', weight=700, halo=True):
    x, y = p(point)
    outline = f' stroke="{PAPER}" stroke-width="7" paint-order="stroke" stroke-linejoin="round"' if halo else ''
    add(f'<text x="{x:.1f}" y="{y + size*.35:.1f}" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}" fill="{color}"{outline}>{html.escape(label)}</text>')


def screen_text(x, y, label, size=22, color=INK, anchor='middle', weight=700):
    add(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}" fill="{color}">{html.escape(label)}</text>')


def line(points, color, width, extra=''):
    coords = ' '.join(f'{x:.1f},{y:.1f}' for x, y in map(p, points))
    add(f'<polyline points="{coords}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round" {extra}/>')


def dot(point, radius, color, stroke=PAPER, width=2):
    x, y = p(point)
    add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{radius}" fill="{color}" stroke="{stroke}" stroke-width="{width}"/>')


def poly(points, fill, stroke, width=2, extra=''):
    coords = ' '.join(f'{x:.1f},{y:.1f}' for x, y in map(p, points))
    add(f'<polygon points="{coords}" fill="{fill}" stroke="{stroke}" stroke-width="{width}" {extra}/>')


def main():
    add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{CANVAS_W}" height="{CANVAS_H}" viewBox="0 0 {CANVAS_W} {CANVAS_H}" font-family="Microsoft YaHei, Noto Sans CJK SC, sans-serif">')
    add('<title>豆豆谷 · 关卡结构图</title>')
    add(f'<rect width="{CANVAS_W}" height="{CANVAS_H}" fill="{PAPER}"/>')
    add(f'<defs><clipPath id="mapclip"><rect x="{OX}" y="{OY}" width="{W*SCALE}" height="{H*SCALE}" rx="16"/></clipPath><g id="fir"><path d="M0 -8 -6 5H6Z" stroke-width="1.5" stroke="#497766" fill="#7ca586"/><path d="M0 5V8" stroke="#497766" stroke-width="2"/></g></defs>')
    screen_text(80, 74, '豆豆谷', 56, INK, 'start', 900)
    screen_text(294, 75, '关卡结构图', 34, INK, 'start')
    screen_text(80, 122, '全林地都能伐木。北石桥稳过河，中路第一次靠近会倒树成桥，送木进镇引来熊。', 22, INK, 'start', 500)
    for x, color, label, dash in [(1035, TEAL, '林区车道', ''), (1250, '#7b6547', '两处过河', ''), (1460, RED, '送木追逐', ''), (1670, BLUE, '沿山商街', ''), (1870, '#9d5d35', '双缆返程', 'stroke-dasharray="7 7"')]:
        add(f'<path d="M{x} 94h58" stroke="{color}" stroke-width="10" stroke-linecap="round" {dash}/>')
        screen_text(x+76,100,label,22,INK,'start',600)
    add(f'<path d="M{CANVAS_W-74} 52l-15 42 15-10 15 10Z" fill="{INK}"/>')
    screen_text(CANVAS_W-74,40,'北',20)
    add(f'<g clip-path="url(#mapclip)"><rect x="{OX}" y="{OY}" width="{W*SCALE}" height="{H*SCALE}" fill="#e7efd6"/>')
    generator=contourpy.contour_generator(z=[[elevation(x,y) for x in range(W+1)] for y in range(H+1)])
    for level in range(5, 101, 5):
        for curve in generator.lines(level):
            if len(curve)>2: line(curve, '#c5af83', 1.4 if level%10==0 else .75, 'opacity=".46"')
    for polygon, fill, stroke in [(DATA['forest_polygon'],'#b6d6a9','#79a379'), (DATA.get('forest',{}).get('south_polygon',[]),'#98be91','#64946b')]:
        if polygon: poly(polygon, fill, stroke, 3, 'stroke-dasharray="6 6"')
    for polygon in DATA.get('forest',{}).get('foothills',[]): poly(polygon,'#d5c198','#a78d61',2,'opacity=".78"')
    river=DATA['river_axis'];line(river,'#9ac9c0',62);line(river,'#66b6ce',47);line(river,'#d1f2f2',2,'stroke-dasharray="17 14"')
    for tree in DATA['trees']:
        x,y=p((tree['x'],tree['y']))
        if tree['kind']=='pine': add(f'<use href="#fir" transform="translate({x:.1f},{y:.1f})"/>')
        else:
            color={'maple':'#cd7850','birch':'#eff3c4'}.get(tree['kind'],'#94ba71')
            add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="{color}" stroke="#71945d" stroke-width="1.2"/>')
    shop_keys='T1 12 23 34 45 5O'.split()
    forest_keys=[key for key in EDGES if key not in {'FT', *shop_keys}]
    for keys, color in [(forest_keys,TEAL), (['FT'],RED), ([key for key in shop_keys if key in EDGES],BLUE)]:
        for outer in (True,False):
            for key in keys:
                edge=EDGES[key];foot=key in {'QM','MF'}
                line(edge['path'], PAPER if outer else color, edge['width']*4 if outer else edge['width']*2.15)
    # The cable is drawn above its crossed roads but under nodes/labels.  Two
    # parallel dashed wires make the return route legible without reading as a
    # fourth road.
    cable=cable_spec()
    if cable:
        home,station=cable
        for offset in (-1.25,1.25):
            line([(home[0],home[1]+offset),(station[0],station[1]+offset)],PAPER,7)
            line([(home[0],home[1]+offset),(station[0],station[1]+offset)],'#9d5d35',2,'stroke-dasharray="10 8"')
    for key, spec in crossing_specs().items():
        if key not in NODES: continue
        x,y=NODES[key]['x'],NODES[key]['y'];width=spec['width']/2
        for d in (-width,width): line([(x-11,y+d),(x+11,y+d)],INK,3)
        if spec['style'] == 'stone' or key=='U':
            for dx in (-8,-4,0,4,8):
                dot((x+dx,y-width*.38),1.9,'#83908a',INK,1)
                dot((x+dx,y+width*.38),1.9,'#83908a',INK,1)
        if spec['style'] in {'wood','fallen'} or key=='M':
            # One whole trunk, complete with cut rings and a few short bark
            # strokes, makes this an event bridge instead of a timber deck.
            line([(x-10.6,y),(x+10.6,y)],'#5d4028',width*1.72)
            line([(x-10.6,y),(x+10.6,y)],'#c18a4c',width*1.08)
            for dx in (-6,-2,2,6): line([(x+dx,y-width*.34),(x+dx,y+width*.34)],'#76512e',1.3)
            dot((x-10.6,y),width*.42,'#d4a460',INK,1.4)
            dot((x+10.6,y),width*.42,'#d4a460',INK,1.4)
        if spec['style'] == 'steel':
            for dx in (-7,-2,3,8):
                line([(x+dx-2,y-width*.34),(x+dx+2,y+width*.34)],'#57666a',2)
                line([(x+dx+2,y-width*.34),(x+dx-2,y+width*.34)],'#57666a',2)
            # Red bell dot: ring it while driving to pull a bear off the line.
            dot((x+12,y-width*.64),4,'#d65727',PAPER,2)
            line([(x+12,y-width*.64-2),(x+12,y-width*.64+2)],PAPER,1.2)
    for kind,bounds in DATA['buildings_minxy_maxxy'].items():
        x0,y0,x1,y1=bounds;ax,ay=p((x0,y0));bx,by=p((x1,y1))
        add(f'<rect x="{ax}" y="{ay}" width="{bx-ax}" height="{by-ay}" rx="4" fill="#b56948" stroke="{PAPER}" stroke-width="4"/>')
        line([(x0+1,(y0+y1)/2),(x1-1,(y0+y1)/2)],'#ffdb9b',3)
    for index,key in enumerate('LVYIZ',1):
        a=(NODES[str(index)]['x'],NODES[str(index)]['y']);b=(NODES[key]['x'],NODES[key]['y'])
        line([a,b],BLUE,3,'stroke-dasharray="4 6"');dot(b,6,BLUE);dot(a,18,BLUE);text(a,str(index),20,PAPER,halo=False)
    add('</g>')
    add(f'<rect x="{OX}" y="{OY}" width="{W*SCALE}" height="{H*SCALE}" rx="16" fill="none" stroke="#95ad84" stroke-width="3"/>')
    text((20,108),'家 · 出生点',20);text((49,62),'全林地 · 可采伐',22);text((90,39),'云杉林 · 可采伐',22);text((73,15),'双熊洞',20)
    text((80,145),'南林地 · 可采伐',24,'#37684a')
    # The middle label lives below the cable span; the route remains clear
    # even when its two wires cross the river approach.
    bridge_labels={'U':(158,39),'M':(159,87)}
    for key,point in bridge_labels.items():
        spec=crossing_specs().get(key)
        if spec and key in NODES:
            text(point,f"{spec['name']} · {spec['role']}",18,'#486d73')
    yard=(NODES['T']['x'],NODES['T']['y']);dot(yard,15,PAPER,RED,3);text(yard,'木',16,RED,halo=False)
    text((264,94),'收木场 · 交货 · 驱熊钟',20,RED);text((252,125),'送木追逐',20,RED);text((297,25),'北回头弯',18,BLUE);text((318,123),'沿山商街',20,BLUE)
    # The bell is visible at map scale, so its escape rule is readable before
    # the player has reached the timber yard.
    bx,by=p((NODES['T']['x']+4,NODES['T']['y']-6))
    add(f'<circle cx="{bx:.1f}" cy="{by:.1f}" r="8" fill="#ffdf8a" stroke="{INK}" stroke-width="2"/>')
    add(f'<path d="M{bx-4:.1f} {by+2:.1f}h8l-1-6a3 3 0 0 0-6 0Z" fill="none" stroke="{INK}" stroke-width="1.7"/>')
    for key,point in [('L',(331,50)),('V',(330,119)),('Y',(347,157)),('I',(371,112)),('Z',(371,44))]:
        text(point,NODES[key]['name'],18,BLUE,'end' if key in 'IZ' else 'middle')
    if 'O' in NODES:
        text((NODES['O']['x']-3,NODES['O']['y']-7),'双缆站 · 人车返程',18,'#9d5d35')
    add('<rect x="80" y="1082" width="970" height="104" rx="12" fill="#fff9e9" stroke="#ded0aa" stroke-width="2"/>')
    screen_text(110,1121,f"林地共 {len(DATA['trees'])} 棵树，砍倒后各自再生",24,TEAL,'start',800)
    screen_text(110,1158,'白桦 20～30 分钟　/　橡树 30～40 分钟　/　云杉 40～50 分钟　/　红枫 50～70 分钟',19,INK,'start',600)
    add('<rect x="1080" y="1082" width="1048" height="104" rx="12" fill="#fff9e9" stroke="#ded0aa" stroke-width="2"/>')
    screen_text(1110,1121,'地图读法',24,INK,'start',800)
    screen_text(1110,1158,'北石桥：护货　/　倒树桥：首次靠近成桥　/　收木场驱熊钟：熊不靠近　/　双缆：乘车回木屋',19,INK,'start',600)
    screen_text(80,1222,f'{W} × {H} 米　/　北向朝上　/　地标和路网按实际坐标绘制',22,INK,'start',500)
    add(f'<path d="M1800 1201v15h250v-15M1925 1205v11" fill="none" stroke="{INK}" stroke-width="3"/>')
    for x,label in [(1800,'0'),(1925,'25'),(2050,'50 米')]: screen_text(x,1240,label,17)
    add('</svg>')
    svg='\n'.join(OUT)
    (ROOT/'map.svg').write_text(svg,encoding='utf8')
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        page=browser.new_page(viewport={'width':CANVAS_W,'height':CANVAS_H},device_scale_factor=1)
        page.set_content('<style>body{margin:0}</style>'+svg);page.evaluate('document.fonts.ready')
        page.screenshot(path=str(ROOT/'map.png'));browser.close()


if __name__ == '__main__': main()

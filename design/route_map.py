"""Render the presentation map from the current layout.json, north-up."""
import html
import json
import sys
from math import hypot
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


def route_point(path, fraction):
    lengths = [hypot(b[0]-a[0], b[1]-a[1]) for a, b in zip(path, path[1:])]
    remaining = sum(lengths) * fraction
    for a, b, length in zip(path, path[1:], lengths):
        if remaining <= length:
            q = remaining / length if length else 0
            return a[0] + (b[0]-a[0])*q, a[1] + (b[1]-a[1])*q
        remaining -= length
    return tuple(path[-1])


def main():
    add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{CANVAS_W}" height="{CANVAS_H}" viewBox="0 0 {CANVAS_W} {CANVAS_H}" font-family="Microsoft YaHei, Noto Sans CJK SC, sans-serif">')
    add('<title>响木谷 · 关卡结构图</title>')
    add(f'<rect width="{CANVAS_W}" height="{CANVAS_H}" fill="{PAPER}"/>')
    add(f'<defs><clipPath id="mapclip"><rect x="{OX}" y="{OY}" width="{W*SCALE}" height="{H*SCALE}" rx="16"/></clipPath><g id="fir"><path d="M0 -8 -6 5H6Z" stroke-width="1.5" stroke="#497766" fill="#7ca586"/><path d="M0 5V8" stroke="#497766" stroke-width="2"/></g></defs>')
    screen_text(80, 74, '响木谷', 56, INK, 'start', 900)
    screen_text(294, 75, '关卡结构图', 34, INK, 'start')
    screen_text(80, 122, '西岸森林扩为主游玩区。砍木后任选过河，上短盘山路交货，再逛五家店。', 22, INK, 'start', 500)
    for x, color, label, dash in [(1060, TEAL, '运木车道', ''), (1300, '#796241', '步行吊桥', 'stroke-dasharray="6 9"'), (1540, RED, '盘山追逐', ''), (1780, BLUE, '沿山商街', '')]:
        add(f'<path d="M{x} 94h58" stroke="{color}" stroke-width="10" stroke-linecap="round" {dash}/>')
        screen_text(x+76,100,label,22,INK,'start',600)
    animal_colours={'deer':'#a86439','fox':'#d57635','owl':'#6658a7','hare':'#6f907c'}
    animal_names={'deer':'鹿','fox':'狐','owl':'林鸮','hare':'雪兔'}
    for i, kind in enumerate(('deer','fox','owl','hare')):
        x=1070+i*185
        add(f'<circle cx="{x}" cy="130" r="7" fill="{animal_colours[kind]}" stroke="{PAPER}" stroke-width="2"/>')
        screen_text(x+15,136,animal_names[kind],18,INK,'start',600)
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
    for keys, color in [('HE HW WJ NU UF JS SF',TEAL), ('QM MF','#796241'), ('FT',RED), ('T1 12 23 34 45',BLUE)]:
        for outer in (True,False):
            for key in keys.split():
                edge=EDGES[key];foot=key in {'QM','MF'}
                line(edge['path'], PAPER if outer else color, edge['width']*4 if outer else (7 if foot else edge['width']*2.15), 'stroke-dasharray="9 12"' if foot and not outer else '')
    for key in 'UMS':
        x,y=NODES[key]['x'],NODES[key]['y'];width=DATA['crossings_width_length_name'][key][0]/2
        for d in (-width,width): line([(x-11,y+d),(x+11,y+d)],INK,3)
        if key=='M':
            for dx in (-9,-5,-1,3,7): line([(x+dx,y-width),(x+dx,y+width)],'#725c3f',1.2)
        if key=='S':
            for dx in (-5,0,5): line([(x+dx-1,y-4),(x+dx+1,y-1),(x+dx-1,y+2),(x+dx+1,y+4)],PAPER,3)
    for kind,bounds in DATA['buildings_minxy_maxxy'].items():
        x0,y0,x1,y1=bounds;ax,ay=p((x0,y0));bx,by=p((x1,y1))
        add(f'<rect x="{ax}" y="{ay}" width="{bx-ax}" height="{by-ay}" rx="4" fill="#b56948" stroke="{PAPER}" stroke-width="4"/>')
        line([(x0+1,(y0+y1)/2),(x1-1,(y0+y1)/2)],'#ffdb9b',3)
    for index,key in enumerate('LVYIZ',1):
        a=(NODES[str(index)]['x'],NODES[str(index)]['y']);b=(NODES[key]['x'],NODES[key]['y'])
        line([a,b],BLUE,3,'stroke-dasharray="4 6"');dot(b,6,BLUE);dot(a,18,BLUE);text(a,str(index),20,PAPER,halo=False)
    # Wildlife uses four outlined silhouettes so the points cannot be mistaken
    # for the filled tree crowns that cover the forest areas.
    for encounter in DATA.get('encounters',[]):
        x,y=p((encounter['x'],encounter['y']));kind=encounter['kind'];color=animal_colours[kind]
        if kind=='deer': add(f'<circle cx="{x}" cy="{y}" r="5.6" fill="{color}" stroke="{PAPER}" stroke-width="2"/>')
        elif kind=='fox': add(f'<rect x="{x-4.8}" y="{y-4.8}" width="9.6" height="9.6" transform="rotate(45 {x} {y})" fill="{color}" stroke="{PAPER}" stroke-width="2"/>')
        elif kind=='owl': add(f'<path d="M{x} {y-6} L{x+6} {y+5} L{x-6} {y+5}Z" fill="{color}" stroke="{PAPER}" stroke-width="2"/>')
        else: add(f'<path d="M{x-5} {y-5} L{x+5} {y+5} M{x+5} {y-5} L{x-5} {y+5}" stroke="{color}" stroke-width="3" stroke-linecap="round"/>')
    for fraction in (.19,.48,.78):
        q=route_point(EDGES['FT']['path'],fraction);dot(q,14,PAPER,RED,3);text(q,'★',18,RED,halo=False)
    add('</g>')
    add(f'<rect x="{OX}" y="{OY}" width="{W*SCALE}" height="{H*SCALE}" rx="16" fill="none" stroke="#95ad84" stroke-width="3"/>')
    text((20,108),'家 · 出生点',20);text((49,62),'白桦林',22);text((90,39),'云杉林',22);text((73,15),'双熊洞',20)
    text((80,145),'鹿鸣林',27,'#37684a');text((158,39),'北货桥 · 通车',20,TEAL);text((155,64),'中吊桥 · 只走人',18,'#705730');text((151,112),'南浅滩 · 通车',20,TEAL)
    yard=(NODES['T']['x'],NODES['T']['y']);dot(yard,15,PAPER,RED,3);text(yard,'木',16,RED,halo=False)
    text((264,94),'收木场 · 交货',20,RED);text((252,125),'短盘山追逐',20,RED);text((297,25),'北回头弯',18,BLUE);text((318,123),'沿山商街',20,BLUE)
    text((331,50),'工具铺',18,BLUE);text((331,113),'车行',18,BLUE);text((347,157),'宠物店',18,BLUE)
    text((371,112),'牛仔裤店',18,BLUE,'end');text((371,44),'抽奖铺',18,BLUE,'end')
    add('<rect x="80" y="1082" width="970" height="104" rx="12" fill="#fff9e9" stroke="#ded0aa" stroke-width="2"/>')
    screen_text(110,1121,'★　盘山随机演出',24,RED,'start')
    screen_text(110,1158,'羊、牧羊犬、河狸、松鼠、鹅会沿 FT 护栏外轮换出现，不阻挡车辆与追逐。',19,INK,'start',500)
    add('<rect x="1080" y="1082" width="1048" height="104" rx="12" fill="#fff9e9" stroke="#ded0aa" stroke-width="2"/>')
    screen_text(1110,1121,'地图读法',24,INK,'start',800)
    screen_text(1110,1158,'●  鹿　　　◆  狐　　　▲  林鸮　　　×  雪兔　　　◉  收木场',19,INK,'start',600)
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

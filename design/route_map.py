"""Render the north-up team map from the same route samples and heights as the game."""
import json, sys
from math import atan2, degrees, hypot
from pathlib import Path
import contourpy
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / 'scene' / 'src'))
from mountain import elevation

data=json.loads((ROOT/'layout.json').read_text(encoding='utf8'))
p={k:(v['x'],v['y']) for k,v in data['nodes'].items()}
e=data['edges']
ink='#163e37';paper='#fff9e9';teal='#117d80';red='#d65727';blue='#386497'
out=[]
add=out.append
def text(x,y,t,size=22,color=ink,align='middle',weight=700,halo=False):
    stroke=' stroke="#fff9e9" stroke-width="7" paint-order="stroke" stroke-linejoin="round"' if halo else ''
    add(f'<text x="{x}" y="{y+size*.35:.2f}" font-size="{size}" font-weight="{weight}" text-anchor="{align}" fill="{color}"{stroke}>{t}</text>')
def line(points,color,width,extra=''):
    d=' '.join(f'{4*x:.1f},{4*y:.1f}' for x,y in points)
    add(f'<polyline points="{d}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round" {extra}/>')
def dot(x,y,r,c,stroke=paper,w=3):
    add(f'<circle cx="{x*4}" cy="{y*4}" r="{r}" fill="{c}" stroke="{stroke}" stroke-width="{w}"/>')
def tag(x,y,t,color=ink,size=20):
    width=sum(.58 if ord(c)<128 else 1 for c in t)*size+22
    add(f'<rect x="{4*x-width/2}" y="{4*y-17}" width="{width}" height="34" rx="7" fill="{color}"/>')
    text(x*4,y*4,t,size,paper)
def pin(k,x,y,t,color=ink):
    a,b=p[k]
    line([(a,b),(x,y)],color,2)
    dot(a,b,8,color)
    tag(x,y,t,color)
def coord(x,y,t,size=21,c=ink):text(x*4,y*4,t,size,c,halo=True)
def arrow(k,frac):
    a=e[k]['path']
    n=frac*e[k]['m']
    for (x,y),(u,v) in zip(a,a[1:]):
        m=hypot(u-x,v-y)
        if m>=n:
            add(f'<path d="M-6 -8 L4 0 L-6 8" fill="none" stroke="{paper}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" transform="translate({4*(x+(u-x)*n/m)} {4*(y+(v-y)*n/m)}) rotate({degrees(atan2(v-y,u-x))})"/>')
            return
        n-=m

add(f'<svg xmlns="http://www.w3.org/2000/svg" width="2208" height="1260" viewBox="0 0 2208 1260" font-family="Microsoft YaHei, Noto Sans CJK SC, sans-serif"><title>响木谷 · 关卡结构图</title><rect width="2208" height="1260" fill="{paper}"/>')
add('<defs><clipPath id="boundary"><rect width="2048" height="960" rx="14"/></clipPath><g id="fir"><path d="M0 -8 -6 5H6Z" stroke-width="1.5" stroke="#497766" fill="#7ca586"/><path d="M0 5V8" stroke="#497766" stroke-width="2"/></g></defs>')
text(80,70,'响木谷',56,ink,'start',900)
text(292,72,'关卡结构图',34,ink,'start')
text(80,123,'从西岸木屋出发，穿林取木。选一处过河，上山交货，再沿弯道逛五家店。',22,ink,'start',500)
for x,c,t in [(1060,teal,'运木车道'),(1300,'#796241','步行吊桥'),(1540,red,'上山追逐'),(1780,blue,'沿山商街')]:
    segment=' stroke-dasharray="6 9"' if t=='步行吊桥' else ''
    add(f'<path d="M{x} 95h65" stroke="{c}" stroke-width="10" stroke-linecap="round"{segment}/>')
    text(x+85,95,t,23,ink,'start')
add(f'<path d="M2090 69l-15 42 15-10 15 10Z" fill="{ink}"/>')
text(2090,45,'北',21)
add('<g transform="translate(80,170)"><g clip-path="url(#boundary)" id="terrain"><rect width="2048" height="960" fill="#e7efd6"/>')
add('<path d="M920 0Q821 373 933 542T925 960H2048V0Z" fill="#f0e4c6"/>')
cg=contourpy.contour_generator(z=[[elevation(x,y) for x in range(513)] for y in range(241)])
for h in range(5,102,5):
    for curve in cg.lines(h):
        if len(curve)>2:line(curve,'#c5af83',1.65 if h%10==0 else 1,'opacity=".56"')
line(data['river_axis'],'#9ac9c0',62)
line(data['river_axis'],'#66b6ce',47)
line(data['river_axis'],'#d1f2f2',2,'stroke-dasharray="17 14"')
add('<polygon points="'+' '.join(f'{x*4},{y*4}' for x,y in data['forest_polygon'])+'" fill="#b6d6a9" stroke="#79a379" stroke-width="3" stroke-dasharray="6 6"/>')
for i,t in enumerate(data['trees']):
    x,y=t['x'],t['y']
    if x<170 and y>136:continue
    if t['kind']=='pine':add(f'<use href="#fir" transform="translate({x*4},{y*4})"/>')
    else:dot(x,y,6,{'maple':'#cd7850','birch':'#eff3c4'}.get(t['kind'],'#94ba71'),'#71945d',1.4)
add('</g><g id="roads">')
for keys,c in [('HE HW WJ NU UF JS SF',teal),('QM MF','#796241'),('FT',red),('T1 12 23 34 45',blue)]:
    for outer in [True,False]:
        for k in keys.split():
            edge=e[k];w=edge['width']
            foot=k in ['QM','MF']
            line(edge['path'],paper if outer else c,4*w if outer else (7 if foot else 2.2*w),'stroke-dasharray="9 12"' if foot and not outer else '')
for k,fractions in [('HW',[.5]),('WJ',[.55]),('NU',[.32,.7]),('JS',[.24,.68]),('UF',[.49]),('SF',[.58]),('FT',[.1,.33,.51,.68,.88]),('T1',[.2,.59,.91]),('12',[.53]),('23',[.68]),('34',[.48]),('45',[.5])]:
    for f in fractions:arrow(k,f)
for k in 'UMS':
    x,y=p[k]
    w=data['crossings_width_length_name'][k][0]/2
    for d in [-w,w]:
        line([(x-11,y+d),(x+11,y+d)],ink,3)
        if k!='S':
            for dx in [-11,11]:dot(x+dx,y+d,4,ink,ink,0)
    if k=='S':
        for a in [-5,0,5]:line([(x+a-1,y-4),(x+a+1,y-1),(x+a-1,y+2),(x+a+1,y+4)],paper,3)
add('</g><g id="landmarks">')
for kind,bounds in data['buildings_minxy_maxxy'].items():
    a,b,u,v=bounds
    add(f'<rect x="{a*4}" y="{b*4}" width="{(u-a)*4}" height="{(v-b)*4}" rx="4" fill="#b56948" stroke="{paper}" stroke-width="4"/>')
    line([(a+1,(b+v)/2),(u-1,(b+v)/2)],'#ffdb9b',3)
for k in 'ENQJ':dot(*p[k],9,ink)
for i,k in enumerate('LVYIZ',1):
    x,y=p[str(i)];a,b=p[k]
    line([(x,y),(a,b)],blue,3,'stroke-dasharray="4 6"')
    dot(a,b,6,blue);dot(x,y,18,blue)
    text(4*x,4*y,str(i),21,paper)
for x,y,t in [(402,54,'工具铺'),(400,162,'车行'),(409,195,'宠物店'),(472,144,'牛仔裤店'),(473,61,'抽奖铺')]:
    if x>470:x+=7
    coord(x,y,t,22,blue)
dot(39,84,8,red)
coord(20,108,'家 · 出生点',21)
coord(49,87,'小卡车',18)
for x,y,t in [(31,24,'红枫坡'),(90,40,'云杉林'),(48,63,'白桦林'),(84,70,'林间草地'),(73,15,'双熊洞')]:coord(x,y,t,21)
coord(124,43,'北装车点',19)
coord(117,79,'东林口',18)
coord(99,112,'南装车点',19)
coord(159,39,'北货桥 · 通车',21,teal)
coord(156,64,'中吊桥 · 只走人',19,'#705730')
coord(149,114,'南浅滩 · 通车',21,teal)
pin('F',237,49,'山脚汇合',ink)
pin('T',295,81,'收木场 · 交货',red)
dot(*p['T'],17,red)
text(1280,384,'卸',19,paper)
add('<rect x="1316" y="363" width="16" height="42" fill="#a54738" stroke="#fff9e9" stroke-width="2"/>')
coord(337,109,'红顶木棚',17)
for x,y in [(260,114),(315,160)]:
    dot(x,y,17,paper,red,3)
    text(x*4,y*4,'★',20,red)
tag(289,132,'盘山公路',red)
coord(289,144,'240 米',22,red)
coord(289,189,'南回头弯',20)
coord(410,111,'沿山商街',21,blue)
coord(350,9,'北回头弯',19,blue)
add('</g><g id="notes">')
add('<rect x="23" y="559" width="620" height="367" rx="12" fill="#fff9e9" stroke="#c5d2af" stroke-width="2"/>')
text(55,607,'手绘时先定这三处',28,ink,'start',900)
for i,(title,caption) in enumerate([
    ('林内留白','木屋在林缘西南，三片林之间可以自由穿行。'),
    ('过河分流','上、下两路通车，中间步桥直达山脚。'),
    ('商铺顺序','先交货，再从北弯绕到工具铺，依次画到第 5 站。')]):
    text(55,665+i*90,f'0{i+1}    {title}',22,teal,'start')
    text(55,699+i*90,caption,21,ink,'start',500)
add('<rect x="872" y="813" width="625" height="136" rx="12" fill="#fff9e9" stroke="#ded0aa" stroke-width="2"/>')
text(900,850,'★　路边演出',25,red,'start')
text(900,896,'两只羊顶角、小狗扯裤脚，每趟随机安排位置和出场顺序。',21,ink,'start',500)
text(900,930,'星号标出演出路段，演员在护栏外。',20,ink,'start',500)
add('</g></g>')
text(80,1194,'512 × 240 米　 /　 北向朝上　 /　 地标符号放大，路网按实际坐标绘制',23,ink,'start',500)
add(f'<path d="M1928 1184v15h200v-15M2028 1188v11" fill="none" stroke="{ink}" stroke-width="3"/>')
for x,t in [(1928,'0'),(2028,'25'),(2128,'50 米')]:text(x,1220,t,17)
add('</svg>')
svg='\n'.join(out)
(ROOT/'map.svg').write_text(svg,encoding='utf8')
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    page=browser.new_page(viewport={'width':2208,'height':1260},device_scale_factor=1.5)
    page.set_content('<style>body{margin:0}</style>'+svg)
    page.evaluate('document.fonts.ready')
    page.screenshot(path=str(ROOT/'map.png'))
    browser.close()

"""Generate a transparent, north-up tracing map from layout.json.

The output intentionally contains only ink and paper-white route corridors so
an artist can put colour, a title block and their own character sketches over
it.  Uses Pillow and contourpy to render real elevation contours.
"""
from __future__ import annotations

import html, sys, contourpy
import json
import math
from collections import defaultdict
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parent
DATA = json.loads((ROOT / "layout.json").read_text(encoding="utf-8"))
SCALE, WIDTH, HEIGHT = 5, 2208, 1260
OFFSET_X, OFFSET_Y = (WIDTH - DATA["width"] * SCALE) / 2, (HEIGHT - DATA["height"] * SCALE) / 2
INK, FAINT, PAPER = "#171717", "#8a8a8a", "#ffffff"


def crossing_specs():
    """Support both current explicit records and the pre-cable tuple table."""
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
    raw = DATA.get('cableway') or DATA.get('cable', {})
    station = raw.get('station') or raw.get('from')
    home = raw.get('return') or raw.get('to')
    if isinstance(station, str) and station in DATA['nodes']:
        station = [DATA['nodes'][station]['x'], DATA['nodes'][station]['y']]
    if isinstance(home, str) and home in DATA['nodes']:
        home = [DATA['nodes'][home]['x'], DATA['nodes'][home]['y']]
    if not station and 'O' in DATA['nodes']:
        station = [DATA['nodes']['O']['x'], DATA['nodes']['O']['y']]
    if not home and station:
        home = [79, 76]
    return (tuple(home), tuple(station)) if home and station else None


def px(point):
    """Map metres to north-up pixels. layout y increases toward the south."""
    x, y = point
    return OFFSET_X + x * SCALE, OFFSET_Y + y * SCALE


def flat(points):
    return " ".join(f"{x:.1f},{y:.1f}" for x, y in map(px, points))


def svg_tag(tag, **attrs):
    out = " ".join(f'{key.replace("_", "-")}="{html.escape(str(value), quote=True)}"' for key, value in attrs.items())
    return f"<{tag} {out}/>"


def line_svg(points, width, color=INK, dash=None, fill="none", opacity=1):
    attrs = {"points": flat(points), "fill": fill, "stroke": color, "stroke_width": width,
             "stroke_linejoin": "round", "stroke_linecap": "round", "opacity": opacity}
    if dash:
        attrs["stroke_dasharray"] = dash
    return svg_tag("polyline", **attrs)


def polygon_svg(points, **attrs):
    return svg_tag("polygon", points=flat(points), **attrs)


def contour(center, rx, ry, level, count=84):
    cx, cy = center
    pts = []
    for i in range(count + 1):
        a = i * math.tau / count
        noise = 1 + .055 * math.sin(a * 5 + level * .9) + .03 * math.cos(a * 9 - level)
        pts.append((cx + math.cos(a) * rx * noise, cy + math.sin(a) * ry * noise))
    return pts


def tree_cluster(points):
    """Use a loose convex-ish contour to distinguish a mass of foliage from trees."""
    xs, ys = zip(*points)
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    rx, ry = max(2.8, (x1 - x0) / 2 + 2.3), max(2.8, (y1 - y0) / 2 + 2.3)
    return contour((cx, cy), rx, ry, int(cx + cy), 18)


def house_shape(bounds):
    x0, y0, x1, y1 = bounds
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def road_outline(points, width, use, svg, draw):
    # White corridors knock back the terrain contour linework. Major roads get
    # an understated centre seam. Trails retain only their two outer edges.
    p = [px(v) for v in points]
    broad = (width + 2.25) * SCALE
    narrow = width * SCALE
    draw.line(p, fill=(255, 255, 255, 245), width=round(broad), joint="curve")
    draw.line(p, fill=(255, 255, 255, 255), width=round(narrow), joint="curve")
    def offset(side):
        output=[]
        for i, point in enumerate(points):
            before=points[max(0,i-1)]
            after=points[min(len(points)-1,i+1)]
            dx,dy=after[0]-before[0],after[1]-before[1]
            length=math.hypot(dx,dy) or 1
            output.append((point[0]-dy/length*width*.5*side,point[1]+dx/length*width*.5*side))
        return output
    # Second edge follows the same white corridor silhouette in SVG.  The
    # vector mask is intentionally simple and scalable for tracing printouts.
    svg.append(line_svg(points, broad, PAPER, fill="none"))
    svg.append(line_svg(points, narrow, PAPER, fill="none"))
    for edge in (offset(-1),offset(1)):
        draw.line([px(v) for v in edge],fill=(23,23,23,255),width=2,joint="curve")
        svg.append(line_svg(edge,1.25))
    if use == "road":
        dash = "8 13"
        draw.line(p, fill=(90, 90, 90, 180), width=1)
        svg.append(line_svg(points, 1, FAINT, dash=dash, opacity=.72))
        # Dashed centre strokes are rendered explicitly for the raster copy.
        remaining = 0.0
        for a, b in zip(p, p[1:]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            length = math.hypot(dx, dy)
            if length == 0:
                continue
            ux, uy = dx / length, dy / length
            cursor = remaining
            while cursor < length:
                end = min(cursor + 8, length)
                draw.line([(a[0] + ux * cursor, a[1] + uy * cursor),
                           (a[0] + ux * end, a[1] + uy * end)], fill=(85, 85, 85, 185), width=1)
                cursor += 21
            remaining = cursor - length


def draw_tree(draw, tree):
    x, y = px((tree["x"], tree["y"]))
    kind = tree.get("kind", "pine")
    if kind in {"pine", "spruce"}:
        r = 3.1
        draw.polygon([(x, y - r * 1.45), (x + r, y + r), (x - r, y + r)], outline=(35, 35, 35, 160))
        draw.line([(x, y + r), (x, y + r * 1.75)], fill=(35, 35, 35, 160), width=1)
    else:
        r = 2.55
        draw.ellipse((x-r, y-r, x+r, y+r), outline=(35, 35, 35, 145), width=1)
        draw.line([(x, y + r), (x, y + r * 1.6)], fill=(35, 35, 35, 145), width=1)


def svg_tree(tree):
    x, y = px((tree["x"], tree["y"]))
    if tree.get("kind", "pine") in {"pine", "spruce"}:
        return [svg_tag("polygon", points=f"{x},{y-4.5} {x+3.1},{y+3.1} {x-3.1},{y+3.1}", fill="none", stroke=INK,
                        stroke_width=.8, opacity=.62), svg_tag("line", x1=x, y1=y+3, x2=x, y2=y+5.4,
                        stroke=INK, stroke_width=.8, opacity=.62)]
    return [svg_tag("circle", cx=x, cy=y, r=2.55, fill="none", stroke=INK, stroke_width=.8, opacity=.58),
            svg_tag("line", x1=x, y1=y+2.5, x2=x, y2=y+4.1, stroke=INK, stroke_width=.8, opacity=.58)]


def font(size):
    for candidate in (Path("C:/Windows/Fonts/msyh.ttc"), Path("C:/Windows/Fonts/msyhbd.ttc"),
                      Path("/System/Library/Fonts/STHeiti Medium.ttc")):
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size)
    return ImageFont.load_default()


def text_svg(text, point, size=17, anchor="middle"):
    x, y = px(point)
    return f'<text x="{x:.1f}" y="{y:.1f}" text-anchor="{anchor}" font-family="Microsoft YaHei, sans-serif" font-size="{size}" font-weight="600" fill="{INK}" paint-order="stroke" stroke="{PAPER}" stroke-width="4" stroke-linejoin="round">{html.escape(text)}</text>'


def main():
    image = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" viewBox="0 0 {WIDTH} {HEIGHT}">',
           '<title>豆豆谷关卡描摹线稿</title>', '<g id="terrain" fill="none">']

    # Mountain-side contour lines first. Roads drawn later create their own
    # white breathing room, so a hand illustrator can read the ascent curve.
    sys.path.insert(0, str(ROOT.parent/'scene'/'src'))
    from mountain import elevation
    cg = contourpy.contour_generator(z=[[elevation(x,y) for x in range(DATA["width"]+1)] for y in range(DATA["height"]+1)])
    for h in range(5,101,5):
        for pts in cg.lines(h):
            if len(pts)<3: continue
            draw.line([px(p) for p in pts],fill=(70,70,70,85),width=1)
            svg.append(line_svg(pts,.8,FAINT,opacity=.55))
    svg.append('</g>')

    # Forest boundary and clustered foliage silhouette.  Individual trees come
    # after roads so their location remains useful for hand tracing.
    forest = [tuple(p) for p in DATA["forest_polygon"]]
    draw.line([px(p) for p in forest + [forest[0]]], fill=(23, 23, 23, 210), width=2, joint="curve")
    svg.append(polygon_svg(forest, fill="none", stroke=INK, stroke_width=1.4, stroke_linejoin="round"))
    south = [tuple(p) for p in DATA.get("forest", {}).get("south_polygon", [])]
    if south:
        draw.line([px(p) for p in south + [south[0]]], fill=(23, 23, 23, 210), width=2, joint="curve")
        svg.append(polygon_svg(south, fill="none", stroke=INK, stroke_width=1.4, stroke_linejoin="round"))
    for foothill in DATA.get("forest", {}).get("foothills", []):
        points=[tuple(p) for p in foothill]
        draw.line([px(p) for p in points+[points[0]]],fill=(70,70,70,115),width=1,joint="curve")
        svg.append(polygon_svg(points,fill="none",stroke=FAINT,stroke_width=.8,opacity=.7))
    buckets = defaultdict(list)
    for tree in DATA["trees"]:
        if tree["x"] < 170:
            buckets[(int(tree["x"] // 20), int(tree["y"] // 20))].append((tree["x"], tree["y"]))
    for points in buckets.values():
        if len(points) < 5:
            continue
        outline = tree_cluster(points)
        draw.line([px(p) for p in outline], fill=(25, 25, 25, 80), width=1, joint="curve")
        svg.append(line_svg(outline, .7, INK, opacity=.38))

    # River banks precede the crossings and roads. This keeps both routes
    # legible without using any area colour.
    river = [tuple(p) for p in DATA["river_axis"]]
    left, right = [], []
    for i, point in enumerate(river):
        before, after = river[max(0, i-1)], river[min(len(river)-1, i+1)]
        dx, dy = after[0]-before[0], after[1]-before[1]
        length = math.hypot(dx, dy) or 1
        nx, ny = -dy/length * DATA["river_width"]/2, dx/length * DATA["river_width"]/2
        left.append((point[0]+nx, point[1]+ny));right.append((point[0]-nx, point[1]-ny))
    for bank in (left, right):
        draw.line([px(p) for p in bank], fill=(23, 23, 23, 220), width=2, joint="curve")
        svg.append(line_svg(bank, 1.5))
    for i in range(4, len(river)-2, 3):
        a, b = river[i], river[i+1]
        mx, my = (a[0]+b[0])/2, (a[1]+b[1])/2
        wave=[(mx-2.2,my),(mx-1.1,my-.65),(mx,my),(mx+1.1,my+.65),(mx+2.2,my)]
        draw.line([px(p) for p in wave], fill=(80,80,80,130), width=1)
        svg.append(line_svg(wave,.7,FAINT,opacity=.5))

    svg.append('<g id="roads">')
    for edge in DATA["edges"].values():
        road_outline([tuple(p) for p in edge["path"]], edge["width"], edge["use"], svg, draw)
    svg.append('</g>')

    # Both crossings are driveable. The fallen trunk has a distinct trace
    # language so the first-approach event is readable on the handoff map.
    crossings = crossing_specs()
    for key, spec in crossings.items():
        if key not in DATA['nodes']:
            continue
        width, length = spec['width'], spec['length']
        node = DATA["nodes"][key]
        x, y = node["x"], node["y"]
        if spec['style'] == 'stone' or key == "U":
            bounds = [(x-length/2,y-width/2),(x+length/2,y-width/2),(x+length/2,y+width/2),(x-length/2,y+width/2)]
            for u in (-width/2+.9,width/2-.9):
                draw.line([px((x-length/2,y+u)),px((x+length/2,y+u))],fill=(20,20,20,255),width=2)
                svg.append(line_svg([(x-length/2,y+u),(x+length/2,y+u)],1.2))
            for dx in (-7,-3.5,0,3.5,7):
                draw.line([px((x+dx-1.7,y-width/2+.7)),px((x+dx+1.7,y-width/2+.7))],fill=(50,50,50,200),width=1)
                svg.append(line_svg([(x+dx-1.7,y-width/2+.7),(x+dx+1.7,y-width/2+.7)],.7,FAINT))
        elif spec['style'] in {'wood','fallen'} or key == "M":
            bounds = [(x-length/2,y-width/2),(x+length/2,y-width/2),(x+length/2,y+width/2),(x-length/2,y+width/2)]
            draw.line([px((x-length/2,y)),px((x+length/2,y))],fill=(20,20,20,255),width=max(4,round(width*SCALE*.62)))
            draw.line([px((x-length/2,y)),px((x+length/2,y))],fill=(255,255,255,255),width=max(2,round(width*SCALE*.34)))
            svg.append(line_svg([(x-length/2,y),(x+length/2,y)],width*.62,INK))
            svg.append(line_svg([(x-length/2,y),(x+length/2,y)],width*.34,PAPER))
            for dx in (-6,-2,2,6):
                draw.line([px((x+dx,y-width*.34)),px((x+dx,y+width*.34))],fill=(35,35,35,210),width=1)
                svg.append(line_svg([(x+dx,y-width*.34),(x+dx,y+width*.34)],.7))
        else:
            bounds = [(x-length/2,y-width/2),(x+length/2,y-width/2),(x+length/2,y+width/2),(x-length/2,y+width/2)]
            for dx in (-7,-2.5,2.5,7):
                for a,b in [((x+dx-1.8,y-width*.34),(x+dx+1.8,y+width*.34)),((x+dx+1.8,y-width*.34),(x+dx-1.8,y+width*.34))]:
                    draw.line([px(a),px(b)],fill=(60,60,60,210),width=1)
                    svg.append(line_svg([a,b],.7,FAINT))
            bx,by=px((x+length/2+2,y-width*.55))
            draw.ellipse((bx-4,by-4,bx+4,by+4),outline=(20,20,20,255),width=1)
            svg.append(svg_tag('circle',cx=bx,cy=by,r=4,fill=PAPER,stroke=INK,stroke_width=.8))
        draw.line([px(p) for p in bounds+[bounds[0]]],fill=(15,15,15,255),width=2,joint='curve')
        svg.append(polygon_svg(bounds,fill='none',stroke=INK,stroke_width=1.25,stroke_linejoin='round'))

    # A double aerial return is intentionally late in the stack. It remains
    # visible where it crosses the upper road, yet stays subordinate to node
    # dots and labels added below.
    cable=cable_spec()
    if cable:
        home, station = cable
        for offset in (-1.15, 1.15):
            a=(home[0],home[1]+offset);b=(station[0],station[1]+offset)
            draw.line([px(a),px(b)],fill=(45,45,45,220),width=2)
            svg.append(line_svg([a,b],1.05,INK,dash='8 7',opacity=.9))

    # Trees on top of the roads expose actual forest density, while individual
    # crowns differ visually from their enclosing shrub masses.
    svg.append('<g id="trees" fill="none">')
    for tree in DATA["trees"]:
        draw_tree(draw, tree);svg.extend(svg_tree(tree))
    svg.append('</g>')

    # Weighbridge and timber shed stand beside the road, outside the five shops.
    tx,ty=px((DATA['nodes']['T']['x'],DATA['nodes']['T']['y']))
    for r in [32,25]:
        draw.ellipse((tx-r,ty-r,tx+r,ty+r),fill=(255,255,255,255),outline=(15,15,15,255),width=2)
        svg.append(svg_tag('circle',cx=tx,cy=ty,r=r,stroke=INK,fill=PAPER,stroke_width=1.4))
    draw.rectangle((tx+36,ty-21,tx+52,ty+21),outline=(20,20,20,255),width=2)
    svg.append(svg_tag('rect',x=tx+36,y=ty-21,width=16,height=42,stroke=INK,fill='none',stroke_width=1.4))
    # A tall bell at the timber yard is the diegetic reason a chase ends here.
    bx,by=px((DATA['nodes']['T']['x']+4,DATA['nodes']['T']['y']-6))
    draw.ellipse((bx-7,by-7,bx+7,by+7),outline=(20,20,20,255),width=2)
    draw.arc((bx-4,by-5,bx+4,by+5),180,360,fill=(20,20,20,255),width=1)
    draw.line((bx-5,by+2,bx+5,by+2),fill=(20,20,20,255),width=1)
    svg.extend([svg_tag('circle',cx=bx,cy=by,r=7,fill=PAPER,stroke=INK,stroke_width=1.2),svg_tag('path',d=f'M{bx-4},{by+2}h8l-1-6a3,3 0 0,0 -6,0Z',fill='none',stroke=INK,stroke_width=1)])
    for i in "12345":
        nx,ny=px((DATA["nodes"][i]["x"],DATA["nodes"][i]["y"]))
        draw.ellipse((nx-13,ny-13,nx+13,ny+13),outline=(20,20,20,255),width=1)
        draw.text((nx,ny),i,font=font(16),anchor='mm',fill=(20,20,20,255))
        svg.append(svg_tag('circle',cx=nx,cy=ny,r=13,stroke=INK,fill=PAPER,stroke_width=1.25))
        svg.append(text_svg(i,(DATA["nodes"][i]["x"],DATA["nodes"][i]["y"]+1.4),16))

    # Building outlines are literal layout footprints with a pitched roof line.
    building_names={"cabin":"木屋","tools":"工具","garage":DATA["nodes"]["V"]["name"],"pets":"宠物","denim":"牛仔","prize":"抽奖"}
    for kind, bounds in DATA["buildings_minxy_maxxy"].items():
        x0,y0,x1,y1=bounds;shape=house_shape(bounds)
        draw.polygon([px(p) for p in shape],fill=(255,255,255,255),outline=(20,20,20,255),width=2)
        svg.append(polygon_svg(shape,fill=PAPER,stroke=INK,stroke_width=1.4,stroke_linejoin='round'))
        if kind == 'pets':
            ridge=[((x0+x1)/2,y0),( (x0+x1)/2,y1)]
        else:
            ridge=[(x0,(y0+y1)/2),(x1,(y0+y1)/2)]
        draw.line([px(p) for p in ridge],fill=(45,45,45,220),width=1)
        svg.append(line_svg(ridge,.8,INK,opacity=.85))
        if kind in building_names:
            cx,cy=(x0+x1)/2,(y0+y1)/2
            label=building_names[kind]
            draw.text(px((cx,cy-.2)),label,font=font(15),fill=(20,20,20,255),anchor='mm',
                      stroke_width=2,stroke_fill=PAPER)
            svg.append(text_svg(label,(cx,cy+1.2),13))

    labels=[('可采伐林地',(49,61)),('云杉林 · 可采伐',(91,35)),('熊洞',(79,15)),
            ('北石桥 · 重货保护',(193,39)),('倒树桥 · 初次靠近成桥',(188,88)),
            ('山腰收木场 · 驱熊钟',(264,82)),('盘山路',(252,121)),('南林地 · 可采伐',(80,145)),('宠物店',(330,171))]
    if 'O' in DATA['nodes']:
        labels.append(('双缆站 · 人车返程',(DATA['nodes']['O']['x']-4, DATA['nodes']['O']['y']-6)))
    for label,point in labels:
        x,y=px(point);draw.text((x,y),label,font=font(18),fill=(18,18,18,255),anchor='mm')
        svg.append(text_svg(label,point,16))

    # A compact north arrow is a map convention, not a title or legend.
    nx,ny=WIDTH-52,58
    draw.polygon([(nx,ny-22),(nx-9,ny+11),(nx,ny+5),(nx+9,ny+11)],outline=(20,20,20,255),fill=(255,255,255,255))
    draw.text((nx,ny+27),'N',font=font(17),fill=(20,20,20,255),anchor='mm')
    svg.extend([svg_tag('polygon',points=f'{nx},{ny-22} {nx-9},{ny+11} {nx},{ny+5} {nx+9},{ny+11}',fill=PAPER,stroke=INK,stroke_width=1.1),
                f'<text x="{nx}" y="{ny+31}" text-anchor="middle" font-family="Arial, sans-serif" font-size="17" font-weight="700" fill="{INK}">N</text>'])

    svg.append('</svg>')
    (ROOT / 'trace.svg').write_text('\n'.join(svg),encoding='utf-8')
    image.save(ROOT / 'trace.png')
    print(f'{WIDTH} x {HEIGHT} px, scale {SCALE} px/m, transparent RGBA')


if __name__ == '__main__':
    main()

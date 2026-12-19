"""复算平面图的里程、过河故障绕行和首追位置。仅需 Python 3.9+ 标准库。"""
import json
import math
from pathlib import Path


def gap(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    u = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx**2 + dy**2)
    u = min(max(u, 0), 1)
    return math.dist(p, (a[0] + u * dx, a[1] + u * dy))


def main():
    data = json.loads(Path(__file__).with_name('layout.json').read_text(encoding='utf-8'))
    nodes = {k: [v['x'], v['y']] for k, v in data['nodes'].items()}
    edges = data['edges']
    lengths = {}
    for key, e in edges.items():
        pts = e['path']
        assert pts[0] == nodes[key[0]] and pts[-1] == nodes[key[1]], key
        m = sum(math.dist(p, q) for p, q in zip(pts, pts[1:]))
        assert abs(m - e['m']) < 0.001, key
        lengths[key] = lengths[key[::-1]] = m

    def distance(route):
        return sum(lengths[a + b] for a, b in zip(route, route[1:]))

    for name, route in data['example_routes'].items():
        assert abs(distance(route['nodes']) - route['m']) < 0.001, name

    # 三片林区各自都应能在一处过河点或一个关键岔口受阻时抵达收木场。
    tests = 0
    for closed in ('', 'M', 'U', 'S', 'P', 'Q', 'W'):
        for vehicle in (True, False):
            visited = {'T'}
            for _ in nodes:
                for k, e in edges.items():
                    if (closed and closed in k) or e['use'] == 'bear':
                        continue
                    if vehicle and e['use'] in ('trail', 'town'):
                        continue
                    if set(k) & visited:
                        visited.update(k)
            assert set('ABC') <= visited, (closed, vehicle, visited)
            tests += 3

    for k in 'UMS':
        assert all(k not in key or e['use'] == 'trail' for key, e in edges.items()) == (k == 'M')
    x0, y0, x1, y1 = data['buildings_minxy_maxxy']['cabin']
    for x, y in data['interior_spawn_slots']:
        assert x0 < x < x1 and y0 < y < y1

    for tree in data['trees']:
        p = tree['x'], tree['y']
        assert math.dist(nodes['P'], p) > data['clear_circle']['radius_m']
        for k, e in edges.items():
            pts = e['path']
            clearance = min(gap(p, a, b) for a, b in zip(pts, pts[1:])) - e['width'] / 2
            assert clearance >= 0.45, (tree, k, clearance)

    v = data['assumed_speed_mps']
    c = data['first_chase']
    assert c['bear_path'][1:] == c['carrier_path'] and c['bear_path'][0] == c['bear_start']
    time = distance(c['bear_path'][:2]) / (v['pursuit'] - v['carrying'])
    d = time * v['carrying']
    assert abs(time - c['predicted_s']) < 0.01 and abs(d - c['from_A_m']) < 0.01
    assert abs(d - distance('AP')) < 1, '首追点离弹跳坪中心超过 1 米，请重新调整'
    print(f"{len(nodes)} 个路点，{len(edges)} 段路，{len(data['trees'])} 个树位，{tests} 项可达性检查通过")
    print(f"首追 {time:.2f} 秒，沿路距弹跳坪中心 {abs(d - distance('AP')):.2f} 米")


if __name__ == '__main__':
    main()

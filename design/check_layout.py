"""检查响木谷的路网、林内空地和商店接入。仅需 Python 3.9+。"""
import heapq
import json
import math
from functools import lru_cache
from pathlib import Path


ROOT = Path(__file__).parent
STEP = 1.0
CLEARANCE = 0.95  # 树干和玩家碰撞半径合计


def distance(a, b):
    return math.dist(a, b)


def segment_distance(point, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy)
    t = min(1, max(0, t))
    return distance(point, (a[0] + dx * t, a[1] + dy * t))


def line_length(points):
    return sum(distance(a, b) for a, b in zip(points, points[1:]))


def inside(point, polygon):
    """边界也视作可行走，射线法判断简单多边形。"""
    x, y = point
    hit = False
    for (ax, ay), (bx, by) in zip(polygon, polygon[1:] + polygon[:1]):
        if segment_distance(point, (ax, ay), (bx, by)) < 0.001:
            return True
        if (ay > y) != (by > y):
            crossing = (bx - ax) * (y - ay) / (by - ay) + ax
            if x < crossing:
                hit = not hit
    return hit


def graph(nodes, edges):
    net = {key: [] for key in nodes}
    for key, edge in edges.items():
        a, b = key
        assert a in nodes and b in nodes, f"不存在的路点 {key}"
        path = [tuple(point) for point in edge["path"]]
        assert path[0] == nodes[a] and path[-1] == nodes[b], f"道路端点不符 {key}"
        length = line_length(path)
        assert abs(length - edge["m"]) < 0.01, f"路长未更新 {key}"
        net[a].append((b, length))
        net[b].append((a, length))
    return net


def shortest(net, start):
    best, queue = {start: 0.0}, [(0.0, start)]
    while queue:
        cost, node = heapq.heappop(queue)
        if cost != best[node]:
            continue
        for nxt, length in net[node]:
            trial = cost + length
            if trial < best.get(nxt, math.inf):
                best[nxt] = trial
                heapq.heappush(queue, (trial, nxt))
    return best


def road_samples(points, width, spacing=0.25):
    for a, b in zip(points, points[1:]):
        length = distance(a, b)
        for i in range(1, max(1, math.ceil(length / spacing))):
            x = a[0] + (b[0] - a[0]) * i * spacing / length
            y = a[1] + (b[1] - a[1]) * i * spacing / length
            nx, ny = -(b[1] - a[1]) / length * width / 2, (b[0] - a[0]) / length * width / 2
            yield (x, y), (x + nx, y + ny), (x - nx, y - ny)


def crosses_building(a, b, rectangle):
    x0, y0, x1, y1 = rectangle
    length = distance(a, b)
    for step in range(1, math.ceil(length / 0.2)):
        t = step * 0.2 / length
        x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        if x0 < x < x1 and y0 < y < y1:
            return True
    return False


def grid_reach(data, targets, origin="A"):
    polygon = data["forest_polygon"]
    trees = [(tree["x"], tree["y"]) for tree in data["trees"]]
    exits = [(data["nodes"][key]["x"], data["nodes"][key]["y"]) for key in "ENQJ"]
    min_x, max_x = min(x for x, _ in polygon) - 12, min(126, max(x for x, _ in polygon) + 12)
    min_y, max_y = min(y for _, y in polygon) - 12, max(y for _, y in polygon) + 12
    buckets = {}
    for tree in trees:
        buckets.setdefault((int(tree[0] // 2), int(tree[1] // 2)), []).append(tree)

    river = list(zip(data["river_axis"], data["river_axis"][1:]))

    @lru_cache(maxsize=None)
    def near(p):
        return [tree for ix in range(int(p[0] // 2) - 1, int(p[0] // 2) + 2)
                for iy in range(int(p[1] // 2) - 1, int(p[1] // 2) + 2)
                for tree in buckets.get((ix, iy), [])]

    @lru_cache(maxsize=None)
    def allowed(p):
        if not (min_x <= p[0] <= max_x and min_y <= p[1] <= max_y):
            return False
        if any(distance(p, tree) < CLEARANCE for tree in near(p)):
            return False
        if p[0] >= 108 and any(segment_distance(p, a, b) < data["river_width"] / 2 for a, b in river):
            return False
        return inside(p, polygon) or any(distance(p, exit_) <= 12 for exit_ in exits)

    def cell(p):
        return round((p[0] - min_x) / STEP), round((p[1] - min_y) / STEP)

    def point(c):
        return min_x + c[0] * STEP, min_y + c[1] * STEP

    start = (data["nodes"][origin]["x"], data["nodes"][origin]["y"])
    assert all(allowed(p) and p == point(cell(p)) for p in [start, *targets.values()])
    todo, steps = [(0.0, cell(start))], {cell(start): 0.0}
    goal = {name: cell(p) for name, p in targets.items()}
    while todo:
        cost, current = heapq.heappop(todo)
        if cost != steps[current]:
            continue
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            nxt = current[0] + dx, current[1] + dy
            trial = cost + STEP * math.hypot(dx, dy)
            if trial >= steps.get(nxt, math.inf) or not allowed(point(nxt)):
                continue
            a, b = point(current), point(nxt)
            if any(segment_distance(t, a, b) < CLEARANCE for t in near(a)):
                continue
            steps[nxt] = trial
            heapq.heappush(todo, (trial, nxt))
    return {name: steps[cell_] if cell_ in steps else math.inf for name, cell_ in goal.items()}


def main():
    data = json.loads((ROOT / "layout.json").read_text(encoding="utf-8"))
    nodes = {key: (value["x"], value["y"]) for key, value in data["nodes"].items()}
    edges, net = data["edges"], graph(nodes, data["edges"])
    x0, y0, x1, y1 = data["buildings_minxy_maxxy"]["cabin"]
    assert all(x0 < x < x1 and y0 < y < y1 for x, y in data["interior_spawn_slots"]), "出生点不在木屋内"
    for tree in data.get("trees", []):
        assert distance((tree["x"], tree["y"]), nodes["P"]) > data["clear_glade"]["radius_m"], "树压进林间草地"
    hive_indices = data["forest"].get("hive_tree_indices", [])
    assert hive_indices == [15, 19, 88, 92, 201, 244] and all(0 <= i < len(data["trees"]) for i in hive_indices), "蜂窝树索引异常"
    bears = data.get("bears", [])
    expected = {"Ranger1": "ranger", "Heavy1": "heavy", "Brush1": "brush", "River1": "river"}
    assert len(bears) == 4 and {bear["id"]: bear["kind"] for bear in bears} == expected, "四只护林熊或种类异常"
    assert all(0 <= bear["x"] <= data["width"] and 0 <= bear["y"] <= data["height"] for bear in bears), "护林熊坐标异常"
    # Long-pursuit extension keeps the west forest intact while moving the river
    # town east. These checks catch accidental regression to the short map.
    assert (data["width"], data["height"]) == (352, 128), "长追逐地图尺寸异常"
    expected_nodes = {"U": (294, 51), "M": (288, 72), "S": (285, 101), "G": (311, 94), "T": (314, 72)}
    assert all(nodes[key] == value for key, value in expected_nodes.items()), "东岸节点平移异常"
    assert all(nodes[key] == value for key, value in {"H": (27, 95), "N": (126, 51), "Q": (120, 72), "W": (65, 100), "J": (99, 101)}.items()), "西岸节点被移动"
    assert data["crossings_width_length_name"] == {"U": [14, 22, "北货桥"], "M": [7, 22, "中吊桥"], "S": [16, 22, "南浅滩"]}, "桥面规格异常"
    assert len(data["trees"]) == 353, "树位数量异常"
    assert all(2 <= tree["x"] <= data["width"] - 2 and 2 <= tree["y"] <= data["height"] - 2 for tree in data["trees"]), "树位越出2米边界"
    assert all(distance((a["x"], a["y"]), (b["x"], b["y"])) > 2.7 for i, a in enumerate(data["trees"]) for b in data["trees"][i + 1:]), "树间距不足2.7米"

    for key, edge in edges.items():
        path = [tuple(point) for point in edge["path"]]
        assert not any(inside(p, data["forest_polygon"]) for group in road_samples(path, edge["width"]) for p in group), f"道路 {key} 进入森林内部"
        for tree in data["trees"]:
            p = (tree["x"], tree["y"])
            assert min(segment_distance(p, a, b) for a, b in zip(path, path[1:])) > edge["width"] / 2 + 0.45

    for route in data["example_routes"].values():
        s = route["nodes"]
        m = sum(dict(net[a])[b] for a, b in zip(s, s[1:]))
        assert abs(m - route["m"]) < 0.01
    assert data["example_routes"]["北装车点到镇"]["m"] / data["assumed_speed_mps"]["vehicle"] >= 22, "北线追逐时间不足22秒"
    assert data["example_routes"]["南装车点到镇"]["m"] / data["assumed_speed_mps"]["vehicle"] >= 26, "南线追逐时间不足26秒"
    assert all(y == 72 for _, y in edges["QM"]["path"]), "东林口至中吊桥必须直走"
    north_path = edges["NU"]["path"]
    assert min(y for _, y in north_path) <= 22.1 and max(abs(a[0] - b[0]) for a, b in zip(north_path, north_path[1:])) <= 6.5, "北线S弯采样或高度异常"
    south_path = edges["JS"]["path"]
    south_middle = [y for x, y in south_path if x >= 118]
    assert 84.5 <= min(south_middle) and max(south_middle) <= 113.5 and south_path[-1] == [285, 101], "南线蜿蜒范围异常"

    ground = grid_reach(data, {key: nodes[key] for key in "ENQJBCPRD"})
    assert all(math.isfinite(value) for value in ground.values()), f"林内无路不连通 {ground}"
    from_t = shortest(net, "T")
    assert all(key in from_t for key in "ENQJ"), "出口不能沿外路到收木场"
    shops = (("L", "tools"), ("I", "denim"), ("V", "garage"), ("Y", "pets"), ("Z", "prize"))
    for shop, building in shops:
        assert shop in nodes and building in data["buildings_minxy_maxxy"], f"缺少 {building}"
        x, y = nodes[shop]
        left, top, right, bottom = data["buildings_minxy_maxxy"][building]
        assert left <= x <= right and top <= y <= bottom and (x in (left, right) or y in (top, bottom))
        for other, rectangle in data["buildings_minxy_maxxy"].items():
            if other != building:
                assert not crosses_building(nodes["T"], nodes[shop], rectangle), f"收木场至 {building} 穿过 {other}"

    print(f"{len(nodes)} 个路点，{len(edges)} 段外部道路，{len(data.get('trees', []))} 个树位")
    print("白桦林 A 至各地标的避树平地距离 " + "，".join(f"{key} {value:.1f} m" for key, value in ground.items()))
    print("无路林地、四个出口、收木场和宠物店/抽奖铺、六处蜂窝树及四只护林熊检查通过")


if __name__ == "__main__":
    main()

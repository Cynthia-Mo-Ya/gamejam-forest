# 响木谷 · 四只宠物的骨架与伐木动作

## 店内展示与跟随

`packages/gameplay/pet-catalog.ts` 定义四只伙伴的价格与伐木动作，`play/render/town/pet-display.js` 负责店内展位。展位只播放待机，走远后暂停。开发版保留 GLB 原图，单文件版将基色贴图缩至 768 像素，保留骨架和动作。

带出店的伙伴使用独立骨架。`packages/gameplay/pet-follow.ts` 根据玩家走过的路线跟随，落后时加速追赶，原地转镜头不会带着伙伴转圈。`play/render/actors/pet-view.ts` 管理远近可见性和回收，`play/render/actors/companion.ts` 按宠物脚下的地面高度和坡度摆放模型。

- `play/render/actors/pet-stride.ts` 按实际移动速度和转向调整步幅、落脚和重心。耄耋四爪交替，小浣熊反向摆臂，奶蛙从左右迈步过渡到双腿蹬跳。支撑腿用两段式逆向运动学调整膝弯，摆动腿抬脚向前送。
- `play/render/actors/pet-flight.ts` 让啄木鸟追赶时低飞，交替振翅和滑翔。减速时平滑升回原地悬停，保持 Idle 的振翅和轻微起伏，身体不随坡面倾斜。
- `petSize(id)` 统一控制展位、跟随、碰撞半径、影子与伐木触点的相对大小。奶蛙保持原尺寸，其余三只为原来的 85%。下表仍为原始模型数据，游戏中的触树距离和命中高度乘以 `petScale * petSize(id)`，Work 动作与命中时间不变。

## 看动作

运行下方的预览构建命令后，双击 `design/宠物设定/四宠物伐木动作.html`，通过支持 WebGL 2 的浏览器离线查看。下方切换宠物和待机、伐木两段动作。点击橙色菱形暂停到命中时刻，左右方向键逐帧检查，速度按钮可切换正常、半速和四分之一速度。拖动旋转，滚轮或双指缩放，按住 Shift 拖动可在放大后平移。上方可以切换树干和骨架显示，双击画面复位。

`四宠物伐木动作.mp4` 是同一套 GLB 的四格演示，中间四秒为半速。树干、木屑与地面阴影由预览场景绘制，模型中只包含宠物。

## 取文件

- 游戏加载 `assets/pets/<名称>.glb`。每个文件都内嵌贴图、骨架和两段动作，最多四个骨骼影响同一顶点。四只宠物都以 T 形作为绑定姿势。
- Blender 5.2 打开 `scene/pets/rigged/<名称>.blend`，默认播放 Work。动作编辑器中切换 Idle 后可按下表调整结束帧。要看 T 姿，在骨架属性中切换到 Rest Position。若看不到骨骼，打开视图叠加并启用骨架的 In Front。
- 其他 DCC 或引擎可用 `scene/pets/rigged/FBX/<名称>.fbx`。保留原始骨骼朝向及父子关系。Blender 旧版导入器可能在动作名前加上骨架名。为避免旧版自动连接骨盆、锁死位移，小浣熊与奶蛙的 FBX 根骨尾端倾斜约 0.057°，根节点位置保持不动。
- 静态 T 姿合集保存在 `scene/pets/TimberPets.blend`。奶蛙每只眼都由一个独立眼球和一个连续的圆形瞳孔构成，绑定版有独立眼骨。小浣熊尾部的悬空碎片已清除。

## 动作与触树

每只宠物的 Idle 和 Work 共用起始姿势，均能原地循环。动画按每秒 60 帧制作，Blender 从第 1 帧开始，结束帧与起始帧同姿。跳跃、悬停、回弹都在骨架内完成，运行时无需再给角色整体添加起跳或前扑位移。

| 文件名 | 骨数 | Idle 秒 / 结束帧 | Work 秒 / 结束帧 | Work 主要命中秒数 | 树干近面距离 |
|---|---:|---:|---:|---|---:|
| Woodpecker 啄木鸟 | 26 | 2.0 / 121 | 2.0 / 121 | 0.500、0.867、1.467 | 0.635 m |
| Maodie 耄耋 | 26 | 2.4 / 145 | 1.6 / 97 | 0.733 | 0.590 m |
| Raccoon 小浣熊 | 34 | 3.0 / 181 | 1.8 / 109 | 0.467、1.117 | 0.395 m |
| Naiwa 奶蛙 | 28 | 2.0 / 121 | 2.0 / 121 | 0.533、1.133 | 0.423 m |

- 啄木鸟持续振翅悬停，先后仰再连啄三下，喙尖击中约 0.866 米高处。
- 耄耋从蜷伏起跳，左前爪在 0.700 至 0.767 秒沿树皮从约 0.96 米高处抓至 0.69 米，落地后重新卧伏。这段下抓计一次命中。
- 小浣熊双脚原地站稳，左右交替挥爪，两次分别从约 0.62 米高处抓到 0.35 米。
- 奶蛙双手抱肚，屈膝举拳，左直拳后右拳跟进，再松拳收回。

`assets/pets/actions.json` 给出 glTF 局部坐标中的距离与触发时间。单位为米，+Y 向上，+Z 向前。以角色原点为地面基准，预览的树干半径为 0.25 米，树心放在 (0, 0, surfaceZ + trunkRadius)。hits 中的时间从 Work 开始计，以秒为单位。x 和 y 是触树时的位置，圆柱表面的 z 可用 `surfaceZ + trunkRadius - sqrt(trunkRadius² - x²)` 求得。角色缩放时，距离与击打高度同步缩放。Blender 工程使用 +Z 向上、−Y 向前。

## 项目内重建

在项目根目录执行。重建会替换对应的导出文件，手调过的工程请先另存。绑定脚本从 `scene/pets/TimberPets.blend` 读取已修整模型。检查脚本和预览构建依赖项目自带的 `play/vendor`。

```sh
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
for name in woodpecker maodie raccoon naiwa export_fbx
do
  "$BLENDER" -b --factory-startup -t 3 --python-exit-code 1 -P "tools/pets/$name.py" || exit 1
done
node tools/pets/check.mjs
npm ci
node tools/pets/preview.mjs
```

`export_fbx.py` 重新导入每份 FBX，比对静止网格、层级、贴图及逐帧姿势。`check.mjs` 用项目的 Three.js 加载 GLB，按 60 Hz 计算蒙皮顶点，检查循环、地面和树干接触。加上 `--frames` 可打印接近树面的逐帧坐标。

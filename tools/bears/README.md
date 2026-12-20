# 响木谷护林熊

运行下方构建命令后，打开本地的 `design/护林熊设定/护林熊预览.html` 可以旋转、切换毛色和动作、拖动时间轴、检查骨架或试听叫声。正常试玩通过伐木声逐只引来护林熊。

| 角色 | 文件 | 试玩肩高 | 叫声 |
| --- | --- | --- | --- |
| 松针 · 栗棕 | [ranger.glb](../../assets/bears/ranger.glb) | 2.02 米 | 一声粗哑长吼 |
| 岩背 · 炭黑 | [heavy.glb](../../assets/bears/heavy.glb) | 2.29 米 | 低沉、尾音长 |
| 苔球 · 蜜金 | [brush.glb](../../assets/bears/brush.glb) | 1.91 米 | 短促、音调高 |
| 浪头 · 银灰 | [river.glb](../../assets/bears/river.glb) | 1.84 米 | 中间换气，再吼一声 |

声音由 [本地脚本](../audio/bears.py) 合成，24 kHz 单声道，不循环。游戏中的叫声通过 sfx 总线混音，跟随发声者的距离和方向。

## 源文件与骨架

- 在 Tripo Studio 中使用 P2.0 智能网格，以 10,000 四边面为目标，面板报告 12,273 面。使用原图生成 2K 底色，导出 [Tripo 原模](../../scene/bears/TimberBear_Tripo.glb)。
- [Guardian.blend](../../scene/bears/Guardian.blend) 在 Blender 5.2 里按原模校准关节与权重，保留 2K 贴图。四足静止接地区域中心为原点，+X 朝前、+Z 朝上。GLB 为 +X 朝前、+Y 朝上。图鉴使用相同尺度便于对比材质，试玩按肩高缩放。
- 每只包含 20,610 个三角形、23,076 个导出顶点、1 张 1024² JPEG。骨架含根骨共 27 个关节，每个顶点最多 4 个影响。脊柱、头、下颌、肩胛、四掌和爪尖分别可调。上犬齿跟随头部。原模口腔较浅，下颌适合小幅张合。
- 五段原地动作分别为 Idle、Run、RearUp、Swipe、Stagger。[步态](../../play/bear-gait.js)按实际位移推进运动周期，[腿部求解](../../play/bear-stride.js)保留原动作的肩胛和躯干摆动，修正着地段。普通攻击在四足姿态上压低头颈。[手持工具](../../play/ranger-tools.js)固定在掌骨上，腕部和肘部按动作调整。[四把工具](../../play/forest-tools.js)由运行时生成。
- 开发版与离线版都只需一套基础网格。每只熊独立绑定骨架和动画混合器，实时调色保留眼睛和胸纹。四份可单独导入的 GLB 各自包含该毛色的贴图。

## 从仓库根目录重建

使用 Blender 5.2、Node.js 22 以上和音效脚本的 Python 环境。首次构建需要安装 sharp 和 esbuild。若已在 Blender 手调过母版，请先另存，重建会写入同名文件。

```sh
npm install --prefix .work/bears/variants-deps --no-save --no-package-lock sharp@0.35.6
npm install --prefix .work/packdeps --no-save --no-package-lock esbuild@0.25.0
blender -b --factory-startup --python-exit-code 1 --python tools/bears/build.py
node tools/bears/variants.mjs .work/bears/Guardian.glb assets/bears --jpeg --size=1024
node tools/bears/validate.mjs
python3 tools/audio/build.py
node tools/bears/preview.mjs
node --test play/*.test.mjs scene/logic/timber.test.mjs
python3 -X utf8 tools/package.py
```

验证脚本检查四份独立文件的非贴图数据一致性、权重、双足支撑及动作循环。五段动作在 573 个采样点通过检查，起身和挥掌的后脚水平漂移小于 0.1 毫米。奔跑帧间最低点约低于平面 1.6 毫米。未做斜坡足部自适应。

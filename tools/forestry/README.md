# 响木谷 · 空手与伐木工具

[离线预览](../../design/工具预览.html)　·　[抬头、平视与低头](../../design/视角变化.png)　·　[第一视角握姿](../../design/第一视角握姿.png)　·　[七件工具](../../design/工具预览.png)　·　[空手捶树](../../design/空手捶树.png)

## 游戏内表现

- 空手为编号 0。左键或触屏「出拳」让双手交替收拳前伸。白桦需空手击中 50 下。原木倒地后按右键抬起，再按右键松手。攒够 30 金去工具铺买剪刀，之后逐档补差升级。工具铺可换回空手。
- 准星锁定 5.5 米内的树干。出手时距离稍远会自动走近，贴树时原地收臂。斧头和腕刀挥向树干侧面，刃口接触时扣耐久。手锯、电锯和油锯按住左键或触屏「按住锯」连续切，松开即停。停手 2 秒后恢复自然摆臂，装备不变。
- [手部模型](../../play/render/actors/hands.ts)的掌面与拇指使用连通网格。空手出拳采用同拓扑形变，手部材质跟随角色的 `characterColor`。[豆豆手臂](../../play/render/actors/arms.ts) 连接握点和手腕，预览与游戏共享骨架和动作。预览页修改颜色只影响当前预览。
- [工具模型与动作](../../play/render/equipment/tools.ts)包含剪刀的两个活动指环、短柄斧和手锯，动力锯的导板和链条也在这里生成。机械臂和手套会隐藏普通右手。手套的六颗宝石随指节收拢。
- [游戏用 GLB](../../assets/tools/forestry.glb)提供四个带顶点色的网格。两把锯的机身和握把来自原模，导板和锯链已重做。腕刀保留了护腕并重新构建刀身与刃口。有限手套采用独立网格，金属表面加了细拉丝和烘焙遮蔽，六颗宝石采用切面镶嵌。拇指与中指先合拢再弹开。

## 有限手套

鼠标左键或触屏「出拳」挥出直拳，每拳扣 65 点树木耐久。按 R 或触屏「响指」发动范围伐木。按下时选定以玩家为中心 15 米内仍站立的树，随机取一半，奇数向上取整。约 0.24 秒后中指弹向掌心，同时震倒目标并触发一次伐木警报。每棵树留下可搬运的原木，落地后按右键抬起。冷却 45 秒，切换装备或回家不会刷新。没有树时不消耗冷却，冷却期间照常出拳。[参数与动作时序](../../packages/gameplay/snap.ts)

## Tripo P2.0 原模

通过 Safari 在 Tripo Studio 使用文字生成，下载后在本地处理。四个任务共使用 300 积分。原始 FBX 仅供继续编辑，离线游戏内嵌加工后的网格。

| 游戏节点 | 原始文件 | Tripo 任务 | 积分 |
| --- | --- | --- | ---: |
| Forestry7 | [电锯](../../scene/tools/electric.fbx) | [9577b60b](https://studio.tripo3d.com/workspace/generate/9577b60b-b966-487e-b4fa-cf7fbe9af1f5) | 100 |
| Forestry4 | [油锯](../../scene/tools/gas.fbx) | [6b445377](https://studio.tripo3d.com/workspace/generate/6b445377-9e5d-414c-854d-5a78673117a5) | 100 |
| Forestry5 | [腕刀](../../scene/tools/wrist-blade.fbx) | [32bb9487](https://studio.tripo3d.com/workspace/generate/32bb9487-89a9-4366-9216-95f264a57687) | 100 |
| Forestry6 | [有限手套](../../scene/tools/gauntlet.fbx) | [c8ce9846](https://studio.tripo3d.com/workspace/generate/c8ce9846-5ae6-423c-a316-0601f217bbbb) | 0（试用） |

轮廓参考来自[日用剪刀](https://ssstationers.pk/products/portable-office-scissors-160mm-7-inch)、[木柄短斧](https://www.walmart.com/ip/16444219916)、[电动链锯](https://www.aonetools.co.uk/product/makita-duc307-12-brushless-rear-handle-chainsaw-inc-5-0ah-battery-charger/)、[汽油链锯](https://www.homehardware.ca/en/120-rear-handle-2-cycle-chain-saw-with-16-bar/p/5240187)、[砍刀](https://knifeworks.com/condor-tools-knives-golok-machete-14-carbon-steel-blade-walnut-handles/)及[历史手甲](https://www.allenantiques.com/A-227.html)。参考图片仅用于观察比例和结构。

## 打包与检查

从仓库根目录运行以下命令。首次开发先运行 `npm ci` 安装预览和打包依赖。

```sh
python3 tools/package.py
node tools/forestry/preview.mjs
node --test play/*.test.mjs scene/logic/timber.test.mjs
```

本地已检查桌面离线启动和触屏模拟出拳、工具铺领取与切换、七件道具的手持与使用姿势，以及手套打响指、腕刀挥动与链条运动。预览页可拖动旋转工具、滚轮缩放、切换第一视角、上下拖动查看手部位置和循环播放动作。

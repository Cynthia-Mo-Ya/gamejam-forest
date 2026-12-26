# 豆豆谷代码地图

## 从入口找代码

开发服、玩家服和离线网页从 [boot.js](play/boot.js) 启动。[launchMode](play/runtime/launch.js) 判断是否进编辑器、是否试玩、是否允许联机。浏览器按需加载大厅和开发工具，离线构建移除这些依赖。抖音横屏版有[独立入口](抖音版/src/tools/douyin/entry.js)。

各入口向 [launch](play/main.js) 传入平台能力、资源加载器，以及可选的大厅和开场。启动时并行准备地形、捏脸素材、图形和物理。图形设备一旦可用就安装[中断和恢复处理](play/runtime/game-errors.js)。

| 要改的内容 | 从这里开始 | 影响范围 |
| --- | --- | --- |
| 网页偏好、编辑器入口、返回标题 | [web-platform.js](play/runtime/web-platform.js) | 网页入口 |
| 继续游戏、新开局、多人入场、开场交接 | [title-session.js](play/runtime/title-session.js) | 玩家进入林场前 |
| 暂停、换装、高刷插值、跳帧 | [game-loop.js](play/runtime/game-loop.js) | 客户端每帧 |
| 采伐、战斗、商店、行走与驾驶、交互提示 | [sim.js](play/sim.js) 和 [simulation](play/simulation/) | 单人、多人及共享房间模拟 |
| 数值、计时、判定和装备目录 | [rules](play/rules/) | 多端复用 |
| 场景实例、岩壁、河石、建筑轮廓 | [terrain](play/terrain/) | 渲染、碰撞、场景编辑 |
| 移动碰撞、原木、货物、物理引擎 | [physics](play/physics/) | 客户端和房间 |
| 场景渲染和模型 | [world.js](play/world.js) 和 [render](play/render/) | 角色、森林、木屋、城镇、地形和封面 |
| HUD、横屏触控、捏脸、声音 | [ui](play/ui/)、[studio](play/studio/)、[audio](play/audio/) | 电脑和手机横屏 |
| 场景压缩与恢复 | [pack-scene.mjs](tools/pack-scene.mjs)、[data](play/data/)、[scene-cache.mjs](tools/scene-cache.mjs) | 离线打包和在线加速包 |

## 一局游戏的状态

[createSim](play/sim.js) 为每局创建独立状态。移动、采伐、战斗和城镇交互共用同一份状态。规则模块可以供模拟、界面和房间共同读取。界面从模拟读取结果，声音经回调触发。地形层使用 Three.js 的几何和矩阵，碰撞计算与渲染共用岩壁实例和河石顶点。客户端注入分批构建方法，服务端同步构建轮廓，各房间独立计算桥面高度。

游戏循环按 60 Hz 消费输入，原木求解器按 90 Hz 步进，绘制频率跟随显示设备。遇到 GPU 积压时，仍然推进模拟和联机，保留累计的缩放和镜头重置，等下一次绘制消费。高刷下没有物理步的帧仍会插值队友。换装期间暂停这条动画链，返回时重置时钟。

### 单人

[solo-record.js](play/solo/solo-record.js) 定义快照、完整校验和还原。[solo-save.js](play/solo/solo-save.js) 处理本地存储、跨标签页冲突和自动保存。继续游戏先还原，再播放开场，直到正式进入林场才启动定时保存。试玩和特殊进度不写普通存档。嵌入式平台结束一局时调用清理回调，移除上一局的时钟、监听器和图形资源。

### 多人

[net.js](play/net.js) 负责本地房间状态、队员和玩法事件，向模拟注入回调。多人入口没有单人存档句柄。断线后可以在本地继续活动，单人进度保持独立。

| 数据流 | 客户端 | 服务端 |
| --- | --- | --- |
| 创建、加入、退出、房主迁移 | [lan-socket.js](play/lan/lan-socket.js) 管理连接和入房握手 | [lan-server.mjs](server/lan-server.mjs) 管理传输，[rooms.mjs](server/rooms.mjs) 管理房间和时钟 |
| 角色位置、动作、座位 | [lan-pose.js](play/lan/lan-pose.js) 发送姿态，[player-sync.js](play/lan/player-sync.js) 插值 | [room-pose.mjs](server/room-pose.mjs) 还原增量，[room-broadcast.mjs](server/room-broadcast.mjs) 广播 |
| 树、原木、货物和共享世界 | [lan-world.js](play/lan/lan-world.js) 按原木编号复用本地物体 | [room-world.mjs](server/room-world.mjs) 推进物理并发送快照和增量 |
| 交互、救援、换车、消费 | [net.js](play/net.js) 提交动作并处理回包 | [room-actions.mjs](server/room-actions.mjs)、[room-trucks.mjs](server/room-trucks.mjs)、[room-wheel.mjs](server/room-wheel.mjs) |

[protocol](play/protocol/) 集中维护双方共用的姿态和世界编码。改字段时检查序列化、快照、增量清除和晚加入。用 `npm run bench:lan` 比较三种编码还原的状态和流量。

## 增加玩法时

例如新增伐木工具，先改 [harvest.js](play/rules/harvest.js) 和 [market.js](play/rules/market.js) 的目录及规则，再改 [sim-harvest.js](play/simulation/sim-harvest.js) 的命中行为。检查 [room-world.mjs](server/room-world.mjs) 是否也要识别该工具。模型、砍痕和血条分别在 [tools.js](play/render/tools.js)、[felling-view.js](play/render/forest/felling-view.js) 和 [hud.js](play/ui/hud.js)。新增可保存状态还需更新单人快照校验。

逻辑测试仍集中在 `play/*.test.mjs` 和 `server/*.test.mjs`，可按短名运行。比如 `npm run test:dev -- harvest tree-aim server-world`。[架构测试](play/architecture.test.mjs) 从入口追踪依赖，检查房间服务没有带入客户端表现层、普通单人入口没有依赖联机模块。新增目录时检查[分级选测](tools/test-tiers.mjs)和[离线打包](tools/bundle.mjs)是否识别它，再按[项目测试约定](AGENTS.md)验收。

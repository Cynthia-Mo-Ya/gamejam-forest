# 豆豆谷代码地图

网页玩家和抖音玩家进入同一套林场。单人游戏在设备上计算，联网房间在 Node.js 进程中计算。网页负责读取输入、预测本机操作和绘制画面。

## 从一次操作找代码

例如玩家按下砍树键。网页的[游戏循环](play/runtime/game-loop.ts)读出按键和准星命中的树，按[共享操作定义](packages/core/controls.ts)分发。单人模式把输入交给本地模拟。多人模式先显示本机动作，房间按输入序号独立计算玩家位置和挥砍时机，核对树木状态，结算耐久和原木。队友在收到房间增量后更新树和地面物体。

| 想改什么 | 入口 | 同时检查 |
| --- | --- | --- |
| 树的耐久、价格、再生时间，工具售价、伤害、动作时长 | [树种](content/trees.json)、[工具](content/tools.json)、[目录校验](packages/gameplay/catalog.ts) | 商店顺序、砍伐节奏、树木再生、原木价值 |
| 车价、操控、装备、伙伴和展示位置 | [玩法配置说明](content/README.md)、[车辆](content/vehicles.json)、[伙伴](content/pets.json)、[服装](content/jeans.json) | 配置校验、解锁顺序、动作、交接和装卸 |
| 采伐、战斗、驾驶、交易、交互优先级 | [共享模拟](packages/simulation/sim-session.ts)、[玩家提示](packages/simulation/sim-prompts.ts)、[玩法规则](packages/gameplay/) | 单人、房间、断线、手柄与触控操作 |
| 地图、地形、碰撞和物理 | [世界](packages/world/)、[物理](packages/physics/)、[地图资源](design/) | 导航可达性、行走边界、熊巡逻、原木装卸 |
| 角色外观、树木、城镇和车辆模型 | [场景组装](play/world.ts)、[绘制](play/render/)、[材质](play/gpu/) | WebGPU、WebGL 2、电脑与手机横屏 |
| 房间选择、队员和帮助 | [React 界面](packages/ui/)、[联机适配](play/lan/) | 申请中、失败、房间刷新、满员和离开 |
| 实时 HUD、触控、世界标记、捏脸和声音 | [UI](play/ui/)、[掌机](play/studio/)、[音频](play/audio/) | 每帧开销、暂停和恢复、重复开局清理 |
| 开场表演、字幕、分屏和跳过 | [分镜](play/opening/takes.ts)、[播放交接](play/ui/opening.ts)、[录制说明](tools/cg/README.md) | 交还场景和相机、多人独立跳过、触屏长按、断网播放 |
| 进入游戏、存档、回到首页 | [标题交接](play/runtime/title-session.ts)、[存档](packages/persistence/) | 新局、继续、换装、退出、自定义场景 |
| 新的平台接入 | [网页入口](play/boot.ts)、[抖音入口](抖音版/src/entry.ts)、[启动流程](play/main.ts) | 平台提供资源加载、设置、对话框和生命周期 |

## 模块关系

这是一个 npm 工作区。共享模块通过相对路径导入。开发服默认用 esbuild 增量构建，调试原始模块时可运行 `npm run dev:raw`。九个共享包、网页、抖音入口和房间服务都使用严格 TypeScript。Node 直接运行可擦除类型语法，React 组件在构建时编译。下载的库和脚本生成的音效采样表保留 JavaScript 文件，类型由声明文件提供。构建、测试和美术工具仍可使用 Node 脚本或 Python。添加跨包依赖时同时声明在对应的 `package.json`。

```mermaid
flowchart TD
  Web[标准网页] --> View[Three.js、React 与实时 HUD]
  Embed[抖音横屏单人] --> View
  Web --> Local[本地模拟线程或主线程]
  Embed --> Local
  Local --> Save[浏览器单人存档]
  Local --> Sim[共享游戏模拟]
  Web --> Net[本机预测和队友插值]
  Net <-->|输入、校正、快照与增量| Gateway[HTTP 与 WebRTC 网关]
  Gateway --> Rooms[房间注册表]
  Rooms --> Player[服务端玩家模拟]
  Rooms --> Shared[共享世界与结算]
  Player --> Sim
  Shared --> Sim
  Sim --> Rules[规则和内容目录]
  Sim --> Physics[碰撞与 Rapier]
  Sim --> Core[实体、区块与时钟]
```

- [核心](packages/core/)提供固定时钟、实体和组件存储。查询期间创建、增删组件和销毁会在最外层查询结束后生效。实体编号在本局内有效。协议、存档和地图继续使用各自的稳定编号。
- [场景投影](packages/world/layout.ts)把基础坐标、布景和实例编号转换为单人、联机共用的地图。[渲染层](play/render/scene/)负责配色、灯具与昼夜变化。自定义地图单独计算，不改写正式地图进度。
- [碰撞索引](packages/physics/obstacle-grid.ts)按正式地图复用墙体、山石与路边设施。树木和车斗状态在实例中绑定。修改共享地形时重新创建地图对象，确保旧索引可以随地图释放。[山石数据](packages/world/cliff-geometry.ts)以相同精度生成坐标和三角形，法线、颜色和实例网格仅在[渲染层](play/render/landscape/cliff-batches.ts)构建。
- [林场](packages/world/forest.ts)登记玩家、树、熊和原木。静态树木通过[区块索引](packages/world/chunks.ts)查找，候选按地图序号排序，确保等距选择稳定。移动原木与刚体同步登记和释放。规则可以直接读取已有状态记录，避免为渲染复制一套组件。
- [巡逻寻路](packages/simulation/bear-navigation.ts)维护每只熊的迂回路径和巡逻路线。[追逐](packages/simulation/pursuit.ts)处理仇恨、攻击和撤退，[战术](packages/gameplay/bear-tactics.ts)记录学习结果。渲染只读取[步态参数](packages/gameplay/bear-gait.ts)和当前姿态。
- [运行状态](packages/simulation/state.ts)分为行走与载具、采伐、战斗、商店和提示等字段组。[开局](packages/simulation/start-state.ts)为每局创建独立记录。公共世界设置 `worldOnly`，通过真实玩家位置判断树桩再生和抛掷命中。只有玩家模拟创建本人的碰撞体。
- [时钟](packages/core/game-clock.ts)按 60 Hz 消费输入，原木物理按 90 Hz 推进。渲染跟随屏幕刷新率，[运动插值](play/render/motion.ts)只改变显示。地形计算复用 Three.js 的向量和几何数据。房间不初始化画布、材质或 DOM。
- [原木](packages/physics/log-physics.ts)从伐倒到出售始终对应同一个刚体。[肩扛](packages/physics/log-grip.ts)记录两次采样间的位移，换乘时重新定位，避免瞬间位移变成抛掷速度。[货斗](packages/physics/cargo.ts)根据接触和支撑判定装载，换车时按原木身份去重。[房间](server/room-world.ts)只发送编号和外观姿态，刚体留在各自的物理世界。
- [Rapier](packages/physics/rapier-world.ts)是唯一运行时求解器。初始化失败时提示 WebAssembly 错误。

## 一次单人会话

1. [网页平台](play/runtime/web-platform.ts)注入浏览器能力。[单人存档](packages/persistence/solo-save.ts)以 v2 独立存档键检查本机进度和标签页冲突。旧版进度留在原位置，本版从新局开始。继续游戏先校验并还原存档，进入林场再开启自动保存。
2. 玩家版默认在开场期间准备 [Worker](play/runtime/solo-worker.ts)。主线程保留画面、输入、音频和存档。Worker 通过[有序增量](packages/simulation/view-delta.ts)返回固定步结果，同一根原木在伐倒动画、地面和押注中保持对象身份。队列最多容纳六步，暂停、打开镜子和恢复不补算暂停时间。
3. Worker 不可用或启动失败时退回单线程。可以加 `?simulation=inline` 或 `?simulation=worker` 做对照。开发服和普通网页默认使用独立线程，F2 修改会交给当前模拟实例处理。抖音容器和本机脚本测试默认单线程。运行中线程异常时保留最后可用进度，提示重新进入。
4. [开发服](play/data/web-assets.ts)读取本地打包后的场景。[网页版](play/data/lan-assets.ts)并行加载版本化的场景描述和几何文件，[抖音版](play/data/offline-assets.ts)直接读取嵌入的数据。三者共用[解压](play/data/unpack.ts)和[场景还原](play/data/restore-scene.ts)。
5. [玩家构建](tools/build-lan.mjs)生成入口、模拟线程和资源版本。[Service Worker](play/runtime/game-cache.ts)完整缓存该版本所需资源后才激活。房间 API、WebSocket 和存档不进资源缓存。网页离线能力需要首次联网成功缓存，浏览器仍可回收站点数据。
6. [抖音入口](抖音版/src/entry.ts)直接使用共享启动流程，通过 [session.ts](play/runtime/session.ts)释放上一局的监听器与渲染资源。详见[嵌入包说明](抖音版/README.md)。

## 一间多人房

[启动器](server/lan-server.ts)默认让网关和房间处于同一进程。设置 `GAME_WORKERS=2` 时，[调度器](server/workers/pool.ts)按房名分配进程，同名并发创建进入同一注册表。已建立的房间在生命周期内固定归属一个进程。网页在 [浏览器端](play/lan/direct-peer.ts) 生成连接请求，通过同源 HTTP 发给 [网关](server/direct-peer.ts)。每人使用可靠有序的 WebRTC 主通道和一条无序、零重传的移动通道。移动包携带上次可靠姿态之后的累计变化，动作和周期校正走主通道。[会话管理](server/direct-sessions.ts)在意外断线后保留原席位 15 秒，凭据只保存在当前页面内存中。恢复连接沿用原工作进程和玩家编号，重新下发世界快照和输入序号。工作进程保存房间、玩家和物理状态。[WebSocket 适配器](server/websocket.ts)保留给本机脚本测试和压测。

| 阶段 | 约束与实现 |
| --- | --- |
| 进入 | [房间注册表](server/rooms.ts)先核对输入协议版本，再校验名字和容量。版本过旧或缺失时拒绝请求，不分配玩家和世界。每房上限 32，欢迎消息后紧跟世界快照。[接收端](packages/protocol/read-events.ts)检查首批树木、原木和玩家后才公布名单。等待首个位置的玩家暂不参与碰撞和救援。加入失败的重试重新路由。出生、滑板与载具席位独立于房主身份。 |
| 上行 | [输入协议](packages/protocol/input.ts)只接收白名单控制量，批次带递增序号，服务端限制范围和排队长度。普通服不接受客户端上传的姿态、余额、伤害和消费结果。[输入时钟](server/input-clock.ts)只按服务器时间分配模拟步。网络抖动时最多补用两个尚未消费的步，持续空闲 0.2 秒后清零，单次仍最多执行六步。 |
| 模拟 | [玩家控制器](server/player-authority.ts)按服务器时间运行[共享规则](packages/simulation/sim-session.ts)。商店范围、购买条件和救援资格由双方计算，导航目标、救援标记和按键提示只在玩家端生成。内部事件交给[房间结算](server/room-actions.ts)。[房间世界](server/room-world.ts)负责树木、原木、熊、公共时钟、轮盘和其他共享状态。 |
| 下行 | [预测器](packages/network/prediction.ts)保存最近 180 步的本机姿态，按[确认回包](packages/protocol/correction.ts)修正误差。购买回执和按键使用同一序号。拿放原木、上车、倒地和救援各自处理状态切换，校正不重复执行交易和攻击。[数据通道](server/direct-peer.ts)按顺序发送房间消息，保留每条消息的边界。[队友](packages/network/peers.ts)使用[插值](packages/network/player-sync.ts)。座位变动清空动画帧，继续沿用上次有效采样时间。浏览器和服务端共用[房间事件](packages/protocol/events.d.ts)。[广播](server/room-broadcast.ts)优先交付内部事件，慢连接只合并连续移动。 |
| 退出 | 房主离开由仍在房间的玩家接任。最后一人离开时释放物理世界、定时器和路由。进程退出会丢失所属房间。工作进程恢复后只承接新房间。 |
| 测试 | 旧姿态回放只供本机逻辑测试和基准使用。网页只允许本机回环的明文测试连接省略输入版本。真实浏览器场景 `authority` 和 `bench:authority` 走正式输入协议，覆盖脚本回放无法验证的部分。 |

当前扩展范围是单台主机的多进程分房。公网部署的跨主机调度、认证、容量规划和故障策略需结合实测单独设计。临时房间没有持久化恢复。组队、交易、建造和新地图玩法留待后续需求确定。

## 修改后如何验收

按[项目约定](AGENTS.md)选择测试。小改动可用 `npm run test:dev -- harvest tree-aim server-world`。涉及共享玩法时检查单人和多人两个路径。改动状态字段时一起检查模拟线程增量、存档、晚加入快照、增量清除和确认回包。改动渲染时对比同一场景、同一浏览器、同一刷新设置。

测试分布在 `tests/`、`play/` 和 `server/`。新增测试保持在全量入口中。关注[模块边界测试](play/architecture.test.mjs)与[按改动选测](tools/test-tiers.mjs)。日常启动、回归和基准命令见 [README](README.md)。本次重构的环境、样本和结果见[重构实测](design/重构实测.md)。

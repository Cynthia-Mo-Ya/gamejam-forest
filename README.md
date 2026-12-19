# 响木谷 · 伐木派对

## [下载响木谷单机版 HTML，双击就能玩](https://github.com/Cynthia-Mo-Ya/gamejam-forest/raw/refs/heads/main/TimberValley.html)

下载后双击 `TimberValley.html`，用 Chrome 或 Edge 打开，点击「进入响木谷」。单文件已包含场景和依赖，保存后可以离线玩。已经拉取仓库的队友，直接双击根目录的同名文件即可。

[其他发行包](https://github.com/Cynthia-Mo-Ya/gamejam-forest/releases)　·　[关卡说明](design/field-guide.pdf)　·　[分层地图](design/map.svg)　·　[场景坐标](design/layout.json)　·　[Blender 工程](scene/valley.blend)

## 先送一趟木头

1. 从木屋正门向东北走到白桦林。电脑用 WASD 移动，拖动鼠标转向，横屏触控用左摇杆移动、在右侧滑动转向。靠近任意树干，按 E、F、鼠标左键或点「挥工具」。初始园艺剪挥三下，树倒后自动扛木。按 G 放下，按 E 捡回。
2. 连续砍树会累积噪声，停手片刻可以降噪。警报响起才会有熊从远处赶来。绕树断开视线，或等它脚下出现红圈，按 F、左键或点「反击」挥工具。提前出手可以把它打退，蓄力时命中能直接赶走它。空格或牛仔招式也能弹开近身的熊。
3. 回到林口小卡车旁，按 E 装木，再按 E 上车。空车不会主动招熊。若本趟响过警报，载货开车会引来追兵。看左上角距离旁的箭头，跟着金色标记和反光桩上山，过河后熊会继续追到山腰收木场。遇到扑车可加速转弯或近身反击。
4. 北货桥宽 14 米，南浅滩宽 16 米，两处都能通车，中吊桥只供步行。徒步也能直接从河岸涉水，深水会减速。草地抄近道会减速。陡坡要松油门，高速碰撞和连续颠簸可能掉货。抵达山腰圆形收木场按 E 交货，按完整度结算金币，每单送一张奖券。
5. 交货后继续上山，沿路依次是工具铺、车行、宠物店、牛仔裤店和抽奖铺。靠边停稳，按 E 下车。走到店门前或进屋，按 E 购买。抽奖铺可以用赠券或交一根木材领奖。按 R 回家，保留本次打开期间的装备与金币。

当前是单人试玩版，尚未接入联机和持久存档。353 棵树均可砍伐，六处蜂窝会放出蜜蜂追击打到蜂窝的人或熊。请优先反馈转弯时看不清的路段、掉货位置和反击手感。

## 盘山追逐

地图为 512 × 240 米。两条车道在山脚汇合，从这里到山腰收木场沿路约 312 米，爬升 35 米。小卡车装一根木材、全油门循路转向时，从北装车点到脱险实测约 36 秒，从南装车点约 39 秒。两条线各有约 26 秒的山路追逐。成功反击可以提前脱险。

平时用第一人称，遇到追逐会切换成斜俯视。想全程从车内看路，可点左上角「追逐 · 俯视」或按 C 切换追逐视角。交货后沿路再开约 150 米到工具铺，后面四站各间隔约 79–83 米。按 R 回家时，空车会回到林口，有货的车停在原地。

## 声音

点击「进入响木谷」后开启声音。用左上角的扬声器或键盘 M 静音和恢复。切到后台会暂停，回到页面时自动尝试恢复。静音只影响播放，砍树和车辆惊动护林熊的规则不变。

[声音触发和空间混音](play/audio.js) 按实际步行距离、地面材质、涉水深度和车辆速度工作。[播放管理](play/mixer.js) 使用 Web Audio，按需解码[内嵌音效](play/sound-bank.js)。[原始合成脚本与制作说明](tools/audio/README.md) 只在重做音效时使用。

## 模型怎么换

- Three.js 负责载入和绘制。Blender 的 [场景布局](scene/valley.glb) 提供场景锚点和部分基础模型。[房屋和桥梁](play/carpentry.js)、[草垛和木桩](play/roadside.js)、[熊洞](play/den.js)、[河床和石子](play/riverbed.js)、[河面和天空](play/weather.js) 在运行时生成。山路上还会生成[木护栏和反光路牌](play/guardrails.js)、[坡地植被](play/alpine.js)与[收木场木棚](play/mill.js)。进入场景后，[伐木工](play/logger.js)、[树木](play/forest.js)、[护林熊](play/bears.js)、[载具与工具](play/props.js) 和 [地表、草丛和光照](play/valley.js) 由代码生成。只看 Blender 文件会缺少这部分效果。
- GLB 是二进制 glTF 文件。可以先用 Blender 或 Tripo 导出一只熊，再用项目里的 GLTFLoader 读入，对齐脚底原点、尺寸与正面 +Z。保持每只熊各自的动画状态，给根节点接上 `userData.animate(秒数, 是否行走, 剩余眩晕秒数)`。有动作片段的用 AnimationMixer 播放，静态模型要补绑骨和跑步动作。[追击与反击](play/pursuit.js) 和 [运木导航](play/routes.js) 接入 [单人逻辑](play/sim.js)。[地图碰撞](play/collision.js) 使用分区查询，移动时沿途检测。庭院、商店和桥梁用分段轮廓，岩壁与熊洞使用模型轮廓。零散小碎石和草丛可通行。
- [离线打包](tools/bundle.mjs) 从开发入口追踪模块，跳过运行时会替换的部分 GLB 网格。替换资源后请检查剔除规则，重新测试横屏视角、帧率与包体。队友的独立树木文件和 Tripo 试制模型目前都不随包加载。

![响木谷关卡平面图](design/map.png)

## 团队开发

开发入口 `index.html` 使用浏览器模块，需要通过 HTTP 加载。在仓库根目录运行 `python -m http.server 8173 --bind 127.0.0.1`，访问 [本地试玩](http://127.0.0.1:8173/)。浏览器需支持 WebGL 2。部署静态站点时可使用发行包中的 `TimberValley.zip`。

- [关卡结构和路网校验](design/README.md) · [Web 场景](scene/valley.glb) · [玩法状态](play/sim.js) · [商店](play/market.js)
- 运行 `node --test play/*.test.mjs scene/logic/timber.test.mjs` 和 `python -X utf8 design/check_layout.py`。
- 打包需 Node.js 18 以上和 npm，首次运行会在 `.work/packdeps` 安装 esbuild。执行 `python -X utf8 tools/package.py`，会更新根目录的 `TimberValley.html`，并把同一份 HTML 和静态 ZIP 输出到 `.work/dist/`。依赖的 Three.js 随包附带 [MIT 许可](play/vendor/LICENSE)。素材工作文件和队友的独立资产不放入发布包。

## 交付核对

依据 [12 月 19 日选手指南 · 第五节](https://bytedance.larkoffice.com/wiki/Myjtw7hM0i0YDokn9iQcUXvgn1g)，提交截止为 2026 年 12 月 21 日 11:30（北京时间），需在互动空间上传、发布并验证可玩。

- 手机触控必做。浏览器直接运行，提交文件不超过 30 MB。建议 ZIP 根目录放 `index.html`，用相对路径引用随包提供的代码、模型、音效、字体和依赖。
- 规则同时提及多人服务和禁止外部服务器。确认可用接口前，保留无需联网的完整试玩流程。
- 使用原创或已获授权的素材与代码。提交产物文案避用「游戏」二字。另备封面、截图、A3 海报、演示视频和试玩指南。个人报名信息只在主办方表单内填写。

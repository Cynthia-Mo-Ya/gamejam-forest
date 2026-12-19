# 响木谷 · 伐木派对

## [下载响木谷单机版 HTML，双击就能玩](https://github.com/Cynthia-Mo-Ya/gamejam-forest/releases/download/playtest-02/TimberValley.html)

下载后双击 `TimberValley.html`，用 Chrome 或 Edge 打开，点击「进入响木谷」。单文件已包含场景和依赖，保存后可以离线玩。已经拉取仓库的队友，直接双击根目录的同名文件即可。

[其他发行包](https://github.com/Cynthia-Mo-Ya/gamejam-forest/releases)　·　[关卡说明](design/field-guide.pdf)　·　[分层地图](design/map.svg)　·　[场景坐标](design/layout.json)　·　[Blender 工程](scene/valley.blend)

## 先送一趟木头

1. 从木屋正门出发，靠近金色标记的树干，按 E 三次挥剪，树倒后自动扛一根木材。横屏用左摇杆移动、在右边拖动视角，电脑用 WASD 和鼠标拖动，左右方向键也可以转向。
2. 靠近林口的车，按 E 装木，再按 E 上车。加速后留意护林熊，跑远或绕树躲藏，空格可弹开近身的熊。车辆走北货桥或南浅滩。徒步可以走中吊桥，也可以直接从河岸涉水，进入深水会减速。遇到土坡减速，冲撞可能掉货。
3. 摆脱追兵后在东岸圆形收木场按 E 交货。按完整度折算金币，每趟结算赠券。停车下车，五家商店都能直接从正门走进空房间。门前或室内按 E 购物。可用赠券或交一根木材在抽奖铺领奖。R 回家，保留已购装备与金币。进度只在本次打开期间有效。

当前为单人原型。没有联机、持久存档或完整角色动画。蜂窝只追击中它的那一方，能把追来的熊引到窝旁。请优先反馈找树、装车、追逐和卖木时卡住的位置。

## 声音

点击「进入响木谷」后开启声音。用左上角的扬声器或键盘 M 静音和恢复。切到后台会暂停，回到页面时自动尝试恢复。静音只影响播放，砍树和车辆惊动护林熊的规则不变。

[声音触发和空间混音](play/audio.js) 按实际步行距离、地面材质、涉水深度和车辆速度工作。[播放管理](play/mixer.js) 使用 Web Audio，按需解码[内嵌音效](play/sound-bank.js)。[原始合成脚本与制作说明](tools/audio/README.md) 只在重做音效时使用。

## 模型怎么换

- Three.js 负责载入和绘制。Blender 的 [场景布局](scene/valley.glb) 提供场景锚点和部分基础模型。[房屋和桥梁](play/carpentry.js)、[草垛和木桩](play/roadside.js)、[熊洞](play/den.js)、[河床和石子](play/riverbed.js)、[河面和天空](play/weather.js) 在运行时生成。进入场景后，[树木](play/forest.js)、[护林熊](play/bears.js)、[载具与工具](play/props.js) 和 [地表、草丛和光照](play/valley.js) 由代码生成。只看 Blender 文件会缺少这部分效果。
- GLB 是二进制 glTF 文件。可以先用 Blender 或 Tripo 导出一只熊，再用项目里的 GLTFLoader 读入，对齐脚底原点、尺寸与正面 +Z。保持每只熊各自的动画状态，给根节点接上 `userData.animate(秒数, 是否行走, 剩余眩晕秒数)`。有动作片段的用 AnimationMixer 播放，静态模型要补绑骨和跑步动作。追逐和听觉由 [单人逻辑](play/sim.js) 处理。[地图碰撞](play/collision.js) 使用分区查询，移动时沿途检测。庭院、商店和桥梁用分段轮廓，岩壁与熊洞使用模型轮廓。零散小碎石和草丛可通行。
- [离线打包](tools/bundle.mjs) 从开发入口追踪模块，跳过运行时会替换的部分 GLB 网格。替换资源后请检查剔除规则，重新测试横屏视角、帧率与包体。队友的独立树木文件和 Tripo 试制模型目前都不随包加载。

![响木谷关卡平面图](design/map.png)

## 团队开发

开发入口 `index.html` 使用浏览器模块，需要通过 HTTP 加载。在仓库根目录运行 `python -m http.server 8173 --bind 127.0.0.1`，访问 [本地试玩](http://127.0.0.1:8173/)。浏览器需支持 WebGL 2。部署静态站点时可使用发行包中的 `TimberValley.zip`。

- [关卡结构和路网校验](design/README.md) · [Web 场景](scene/valley.glb) · [玩法状态](play/sim.js) · [商店](play/market.js)
- 运行 `node --test play/sim.test.mjs play/journey.test.mjs play/collision.test.mjs play/audio.test.mjs play/art.test.mjs scene/logic/timber.test.mjs` 和 `python -X utf8 design/check_layout.py`。
- 打包需 Node.js 18 以上和 npm，首次运行会在 `.work/packdeps` 安装 esbuild。执行 `python -X utf8 tools/package.py`，会更新根目录的 `TimberValley.html`，并把同一份 HTML 和静态 ZIP 输出到 `.work/dist/`。依赖的 Three.js 随包附带 [MIT 许可](play/vendor/LICENSE)。素材工作文件和队友的独立资产不放入发布包。

## 交付核对

依据 [12 月 19 日选手指南 · 第五节](https://bytedance.larkoffice.com/wiki/Myjtw7hM0i0YDokn9iQcUXvgn1g)，提交截止为 2026 年 12 月 21 日 11:30（北京时间），需在互动空间上传、发布并验证可玩。

- 手机触控必做。浏览器直接运行，提交文件不超过 30 MB。建议 ZIP 根目录放 `index.html`，用相对路径引用随包提供的代码、模型、音效、字体和依赖。
- 规则同时提及多人服务和禁止外部服务器。确认可用接口前，保留无需联网的完整试玩流程。
- 使用原创或已获授权的素材与代码。提交产物文案避用「游戏」二字。另备封面、截图、A3 海报、演示视频和试玩指南。个人报名信息只在主办方表单内填写。

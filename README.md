# 响木谷 · 伐木派对

## [下载响木谷单机版 HTML，双击就能玩](https://github.com/Cynthia-Mo-Ya/gamejam-forest/raw/refs/heads/main/TimberValley.html)

下载后双击 `TimberValley.html`，用 Chrome 或 Edge 打开，点击「进入响木谷」。单文件已包含场景和依赖，保存后可以离线玩。已经拉取仓库的队友，直接双击根目录的同名文件即可。

[其他发行包](https://github.com/Cynthia-Mo-Ya/gamejam-forest/releases)　·　[关卡说明](design/field-guide.pdf)　·　[关卡结构图](design/map.png)　·　[手绘透明底图](design/trace.png)　·　[分层地图](design/map.svg)　·　[场景坐标](design/layout.json)　·　[Blender 工程](scene/valley.blend)

## 车行展区

沿盘山路经过工具铺，下一站就是车行。门前摆着滑板、电动车、三轮车、小卡车和半挂。按 B 可以查看五款展品，价格待定。运木继续用林口借来的小卡车。

## 先送一趟木头

1. 按 **H** 打开林场手册，按 **T** 在当前目的地显示一根持续 7 秒的天蓝色光柱。光柱不标沿途路线。木屋门外是林口小卡车，往东北走到白桦林。WASD 移动，拖鼠标转向，按住 Shift 跑，空格跳过树桩。手机横屏用左摇杆，推满跑步，右手滑动转身，点「玩法」看手册。
2. 靠近树干，按 F 或左键挥动园艺剪三次。树倒自动扛木，G 放下，E 捡回。停手会降噪，警报响后才有熊出现。可以绕树躲藏，等脚下出现红圈再按 F 反击，或用 Q 发动牛仔招式。
3. 走到小卡车旁按 E 装车，按 V 上车。开车固定为第三人称斜俯视，W 提速，S 倒车，A / D 转向。本趟触发过警报，载货开车时熊会来追。熊扑车时可加速转弯或挥工具反击。
4. 北货桥宽 14 米，南浅滩宽 16 米，都能通车。中吊桥只通人。过河找「上山 · 收木场」路牌。坡上留意路边两只羊和逗狗的孩子。陡坡收油，撞车或接连颠簸可能掉货。到红顶木棚前的圆台按 B 交货，按完整度结算金币，每单送一张奖券。
5. 继续上山，依次经过工具铺、车行、宠物店、牛仔裤店和抽奖铺。停稳按 V 下车，到店门前或进屋按 B 查看商品。抽奖可用赠券或一根木材。按 R 回家，保留本次打开期间的装备与金币。

当前是单人试玩版，尚未接入联机和持久存档。353 棵树均可砍伐，六处蜂窝会放出蜜蜂追击打到蜂窝的人或熊。请优先反馈转弯时看不清的路段、掉货位置和反击手感。

## 盘山追逐

地图为 512 × 240 米。两条车道在山脚汇合，主追逐路段宽 14 米，长约 240 米，爬升 35 米。小卡车载一根木头全油门循路转向时，从北装车点起步约 30 秒脱险、31 秒到圆台，南线约 32 秒脱险、33 秒到圆台。两线各有约 20 秒的上山追逐。成功反击可以提前脱险。

徒步探索用第一人称，追逐默认斜俯视，电脑按 C 可切换徒步追逐视角。驾驶始终为第三人称。交货后再开约 150 米到工具铺，后面四站各隔约 79–83 米。R 回家时空车重置到林口，有货的车留在原地。

## 声音

点击「进入响木谷」后开启声音。用左上角的扬声器或键盘 M 静音和恢复。切到后台会暂停，回到页面时自动尝试恢复。静音只影响播放，砍树和车辆惊动护林熊的规则不变。

[声音触发和空间混音](play/audio.js) 按实际步行距离、地面材质、涉水深度和车辆速度工作。[播放管理](play/mixer.js) 使用 Web Audio，按需解码[内嵌音效](play/sound-bank.js)。[原始合成脚本与制作说明](tools/audio/README.md) 只在重做音效时使用。

## 模型怎么换

- Three.js 负责载入和绘制。Blender 的 [场景布局](scene/valley.glb) 提供场景锚点和部分基础模型。[房屋和桥梁](play/carpentry.js)、[草垛和木桩](play/roadside.js)、[熊洞](play/den.js)、[河床和石子](play/riverbed.js)、[河面和天空](play/weather.js) 在运行时生成。山路上还会生成[木护栏和反光路牌](play/guardrails.js)、[坡地植被](play/alpine.js)与[收木场木棚](play/mill.js)。进入场景后，[伐木工](play/logger.js)、[树木](play/forest.js)、[工具和宠物](play/props.js) 和 [地表、草丛和光照](play/valley.js) 由代码生成。只看 Blender 文件会缺少这部分效果。
- [五款载具](assets/vehicles/) 由[独立 Blender 工程](scene/vehicles/)导出。车行展位配置见 [fleet.js](play/fleet.js)。门口展车、店内缩略图和林口借用的小卡车使用[同一组模型](play/vehicle-models.js)。
- [四只护林熊](assets/bears/) 共用 [Blender 骨架](scene/bears/Guardian.blend)。试玩加载一份基础网格，为每只熊分别创建骨架和动画混合器，按个体调整毛色。[护林熊动画](play/bears.js) 与[空间音效](play/audio.js) 随出场、追击、挥掌和受击状态切换。
- [追击与反击](play/pursuit.js) 和 [运木导航](play/routes.js) 接入 [单人逻辑](play/sim.js)。[地图碰撞](play/collision.js) 使用分区查询，移动时沿途检测。庭院、商店和桥梁用分段轮廓，岩壁与熊洞使用模型轮廓。零散小碎石和草丛可通行。
- [公路演出](play/roadshow.js) 按每趟载运选择时机和位置。[室内陈设](play/interiors.js) 沿用商铺门口和地板坐标。[目的地光柱](play/beacon.js) 只读取按键当下的目标。assets 目录中的河岸小镇、住宅和商店 GLB 仍作为独立美术素材保留。
- [离线打包](tools/bundle.mjs) 从开发入口追踪模块，跳过运行时会替换的部分 GLB 网格。替换资源后请检查剔除规则，重新测试横屏视角、帧率与包体。Tripo 原模、Blender 源文件和另外三份独立熊模型不重复打入试玩包。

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

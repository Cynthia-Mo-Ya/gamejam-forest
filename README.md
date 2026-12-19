# 响木谷 · 伐木派对

## [下载响木谷单机版 HTML，双击就能玩](https://github.com/Cynthia-Mo-Ya/gamejam-forest/raw/refs/heads/main/TimberValley.html)

下载后双击 `TimberValley.html`，用 Chrome 或 Edge 打开，点击「进入响木谷」。单文件已包含场景和依赖，保存后可以离线玩。已经拉取仓库的队友，直接双击根目录的同名文件即可。

[其他发行包](https://github.com/Cynthia-Mo-Ya/gamejam-forest/releases)　·　[关卡说明](design/field-guide.pdf)　·　[关卡结构图](design/map.png)　·　[手绘透明底图](design/trace.png)　·　[分层地图](design/map.svg)　·　[场景坐标](design/layout.json)　·　[Blender 工程](scene/valley.blend)

## 车行展区

沿盘山路经过工具铺，下一站就是车行。门前摆着滑板、电动车、三轮车、小卡车和半挂。按 B 可以查看五款展品，价格待定。运木继续用林口借来的小卡车。

## 先送一趟木头

1. **出门**　WASD 移动，拖动鼠标转身，Shift 跑，空格跳。M 展开或收起三折纸图。T 点亮目的地 7 秒，路自己选。C 切换第一人称和斜俯视。H 随时看手册。
2. **伐木**　靠近任意树干，按 F 或点左键。园艺剪需要三下。闲置时剪刀会放下。停手能降噪，连续砍伐会招来护林熊。全图共 513 棵树，木头自动扛在身侧。
3. **脱身**　G 丢木提速，靠近按 E 捡回。X 随移动方向闪避，原地按 X 向右闪。熊扑过来时也能起跳。空手按 Q 用屁股顶开近身的一只熊。工具只能采伐或碰蜂窝。牧羊犬用叫声引开熊。
4. **运木**　车旁按 E 装木，V 上下车，W 前进，S 刹车或倒车，A/D 转向。驾驶和追逐默认斜俯视。走北货桥或南浅滩，在山脚路牌处上山。中吊桥只通行人。同车相同油门下的巡航上限一致，载重影响起步和制动。提前松油门，避开起伏大的车辙，保护木料。
5. **交货**　开到山腰红顶棚前圆场按 B 交货。停稳下车，到店门口按 B。车行陈列五款模型，当前开借用小卡车。牛仔裤店可买夹晕、回旋和臭气招式，已购裤子免费换装。R 回木屋，空车会归位。

手机横屏用左摇杆，推满跑步，右侧滑动转身。靠近物体时会出现相应操作。开局提示每次只教一个动作。

## 林间奇遇

靠近白鹿获得降噪苔绒，赤狐送护木绑带，雪兔的风铃提高移速，林鸮飞羽缩短闪避冷却。集齐四种动物的足印得一张奖券。每处奇遇间隔 75 秒可以再次领取。山路沿途随机上演羊顶角、浣熊叼鱼逗狗、松鼠藏橡果、河狸滚木和鹅群小跑。

## 声音

点击「进入响木谷」开启声音。N 或扬声器可以静音。四种牛仔招式分别有弹簧回弹、夹合、回旋风声和破布漏气声。四只熊各有自己的吼声、扑击预警和眩晕音效。[播放管理](play/mixer.js) 用 Web Audio 播放[内嵌音效](play/sound-bank.js)。

## 模型怎么换

- Three.js 负责载入和绘制。Blender 的 [场景布局](scene/valley.glb) 提供场景锚点和部分基础模型。[房屋和桥梁](play/carpentry.js)、[草垛和木桩](play/roadside.js)、[熊洞](play/den.js)、[河床和石子](play/riverbed.js)、[河面和天空](play/weather.js) 在运行时生成。山路上还会生成[木护栏和反光路牌](play/guardrails.js)、[坡地植被](play/alpine.js)与[收木场木棚](play/mill.js)。进入场景后，[树木](play/forest.js)、[工具和宠物](play/props.js) 和 [地表、草丛和光照](play/valley.js) 由代码生成。只看 Blender 文件会缺少这部分效果。
- [豆豆](assets/characters/doudou.glb) 由 [Blender 工程](scene/characters/doudou.blend) 导出，站立约 1.60 米。第一人称双手和身体共用暖黄色。[角色动画](play/logger.js) 控制待机、走路、跑步、跳跃、挥工具和臀击。右手的 `RightGrip` 是工具挂点。
- [五款载具](assets/vehicles/) 由[独立 Blender 工程](scene/vehicles/)导出。车行展位配置见 [fleet.js](play/fleet.js)。门口展车、店内缩略图和林口借用的小卡车使用[同一组模型](play/vehicle-models.js)。
- [四只护林熊](assets/bears/) 共用 [Blender 骨架](scene/bears/Guardian.blend)。试玩加载一份基础网格，为每只熊分别创建骨架和动画混合器，按个体调整毛色。[护林熊动画](play/bears.js) 与[空间音效](play/audio.js) 随出场、追击、挥掌和受击状态切换。
- [追击与躲避](play/pursuit.js) 和 [运木导航](play/routes.js) 接入 [单人逻辑](play/sim.js)。[地图碰撞](play/collision.js) 使用分区查询，移动时沿途检测。庭院、商店和桥梁用分段轮廓，岩壁与熊洞使用模型轮廓。零散小碎石和草丛可通行。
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

# 响木谷 · 伐木派对

## [下载响木谷单机版 HTML，双击就能玩](https://github.com/Cynthia-Mo-Ya/gamejam-forest/raw/refs/heads/main/TimberValley.html)

下载后用 Chrome 或 Edge 打开 `TimberValley.html`，点击「进入响木谷」。

[其他发行包](https://github.com/Cynthia-Mo-Ya/gamejam-forest/releases)　·　[关卡说明](design/field-guide.pdf)　·　[实机工作分区图](design/zones.png)　·　[无标注俯视图](design/overhead.png)　·　[关卡结构图](design/map.png)　·　[手绘透明底图](design/trace.png)　·　[分层地图](design/map.svg)　·　[场景坐标](design/layout.json)　·　[Blender 工程](scene/valley.blend)

## 一趟完整流程

1. **出门**　滑板停在木屋门外右前方的路边。靠近按 V 上下板，第一趟能扛一根原木。WASD 移动，Shift 加速，空格起跳，滑板上随机做花式，鼠标转向。M 看手绘地图，T 点亮固定光柱，按屏幕边缘图标的方向走。C 切换视角。
2. **伐木**　整片森林都可砍。空手起步，工具铺可免费领剪刀。对准树干左键或 F 挥动，锯类按住。树倒后原木会真实落地，靠近按 E 抬起。
3. **脱身**　噪声条满时先听熊吼，熊会从远处赶来。G 放下原木、X 闪避或跳过障碍。从头到尾只按 Q 用牛仔裤臀击顶开熊，三次命中使同一只熊眩晕后撤退。
4. **装运**　首趟用滑板运木到收木场。小卡车售价 20 金币，在车行买好后停在门口。要给小卡车装货，扛木到车尾，等后栏打开，跳上车斗按 E 放下。
5. **追逐和桥**　三座桥均能通车。北石桥抵消一次冲击，中木桥直通山脚，南钢桥会响铃。路段不限速，颠簸地形会损伤完整度。每趟第一次被熊重撞可能掉一根木头，之后颠簸只损坏木材。
6. **卖木、购物与返程**　在收木场按 B 交货。进店后把准星对准实物按 B。工具、载具、牛仔裤和宠物都能在店内挑选。抽奖铺每次收一根原木。在红顶的山顶双缆站停稳按 L，人坐吊厢、车上托架。次日车辆停在绿顶的木屋站，滑板回到木屋门外的路边。

## 商店与伙伴

宠物店保留七只可购买伙伴。它们提供降噪、引熊、额外伐木、稳货或闪避等效果。林间不再放置野生动物、蜂窝或动物演出，探索点改为物资箱。

[伐木动作视频](design/宠物设定/四宠物伐木动作.mp4)　·　[绑定与动作说明](tools/pets/README.md)　·　[宠物模型](assets/pets/)　·　[Blender 工程](scene/pets/rigged/)

## 技术与开发

- [关卡结构和路网校验](design/README.md) · [Web 场景](scene/valley.glb) · [玩法状态](play/sim.js) · [商店](play/market.js)
- [原木物理](play/log-physics.js) 使用 cannon-es。原木从倒伏、肩扛到手动装车沿用同一刚体。
- [手持工具](play/tools.js) 使用 [工具模型](assets/tools/forestry.glb)。[四只护林熊](assets/bears/) 共用骨架与动作系统。
- 根目录运行 `python -m http.server 8173 --bind 127.0.0.1`，访问 [本地试玩](http://127.0.0.1:8173/)。运行 `node --test play/*.test.mjs scene/logic/timber.test.mjs` 与 `python -X utf8 design/check_layout.py`。

![响木谷关卡平面图](design/map.png)

# 豆豆谷 · 五款载具

开局默认第三人称，豆豆步行出门。初始滑板停在木屋外的路边 (35, 96)，走到 2.4 米内按 F 上板，再按 F 下板。空手或扛木都能上板滑行。按空格或点「跳跃」起跳，每次随机做一招滑板花式。放下原木或交货后仍踩着滑板。按 H 打开菜单，选「紧急回家」后恢复步行，滑板回到木屋外。

扛木时可抽到尖翻、双跟翻、360° 甩板、大乱翻、海豚翻或卡斯帕翻。空手时还可以做后空翻。空手和扛木状态切换时重新洗牌，同一轮内每招只出现一次，两轮交界也不会连出同一招。花式不改变跳跃高度、速度和木料售价。

豆豆车行陈列电动车、三轮车、小卡车和半挂，累计标价分别为 120、260、560 和 1250 金币，逐档购买，升级只补差价。靠近价签查看载货信息，按 E 购买或换车，到门外按 F 上车。电动车可以跳上后座，另外三款展车可从后栏跳进车斗。扛木时通过走位和转身调整落点，右键松手。

## 资产

| 载具 | 可编辑源文件 | Three.js 模型 | 三角面（含重复轮组） | 主要节点 |
|---|---|---|---:|---|
| 滑板 | [board.blend](../../scene/vehicles/board.blend) | [board.glb](../../assets/vehicles/board.glb) | 6,776 | Stand 站位，无货台 |
| 电动车 | [scooter.blend](../../scene/vehicles/scooter.blend) | [scooter.glb](../../assets/vehicles/scooter.glb) | 8,580 | Seat、Pillion 双人座，左右运木架各托一根木头 |
| 三轮车 | [trike.blend](../../scene/vehicles/trike.blend) | [trike.glb](../../assets/vehicles/trike.glb) | 9,860 | Seat、Bed、Tailgate |
| 小卡车 | [truck.blend](../../scene/vehicles/truck.blend) | [truck.glb](../../assets/vehicles/truck.glb) | 18,742 | Seat、PassengerSeat、CabGlass、Bed、Tailgate |
| 半挂 | [semirig.blend](../../scene/vehicles/semirig.blend) | [semirig.glb](../../assets/vehicles/semirig.glb) | 27,465 | Tractor、Trailer、Seat、PassengerSeat、CabGlass、Bed、Tailgate |

五张原图均为单视角插图。可见轮廓、车身色块、轮辐、座椅和护栏依据原图建模。背面、底盘、实际尺寸和隐蔽连接件按可见结构推定。渲染图各自取景。货斗按外侧高挡板建成，平视时底板会被部分遮住，俯视可检查完整空间。小卡车和半挂有可透视的前挡风玻璃和侧窗，驾驶室内有双座、方向盘和仪表台。

## 接入要点

- Blender 工程按米建模，+X 为车头，+Z 向上。车辆与摄影棚分属两个集合。GLB 按 glTF 的 Y 向上坐标导出，车头仍为 +X，轮胎最低点为 Y=0。GLB 仅含车体、活动件和定位点，使用顶点色，无外链贴图。车身采用不透明材质，CabGlass 单独使用双面半透明材质，透明度由顶点色的 Alpha 通道控制。
- 车轮分别绕各自的局部 Z 轴转动，沿 +X 前进时为负角度。名称均以 `Wheel_` 开头。尾门绕局部 Z 轴正转 90° 即可向后放平。半挂的 `Trailer` 绕局部 Y 轴转动，货斗和挂车后轮会随动。电动车与三轮车的展车车把斜停，实车车把回正。
- `Seat` 位于驾驶座坐垫上表面。电动车后座为 `Pillion`，小卡车和半挂的副驾驶座为 `PassengerSeat`。运行时统一从 `cart.userData.passengerSeat` 读取乘客位置。
- 电动车两侧的木条底板、弯管护栏和后座脚踏由 `play/render/town/scooter-rack.js` 在运行时生成。展车和实车共用同一份网格，模型与碰撞体的尺寸取自 `packages/gameplay/tailgate.ts` 中的 `scooterRack`。每侧底板长 1.78 米，护栏净宽 65.3 厘米。
- `Bed` 位于装载面中央。三轮车、小卡车和半挂的内长约为 1.39、2.83 和 9.22 米。当前试玩版的原木长约 2.4 米，三轮车关门时无法纵向平放整根。尾门可以放下，也可以在接入时调整整体比例。
- 模型没有附带木头。展车位置见 `packages/gameplay/fleet.ts`，模型和后栏动画见 `play/render/vehicle-models.js`，原木与车斗碰撞见 `packages/physics/log-physics.js`。

## 从源码重新构建

在项目根目录调用 Blender 5.2。下列命令会重写对应的 GLB、Blender 工程和渲染图。仅试渲染时在车型名后追加 `--test`，输出到 `.work/vehicles/`。

```sh
for vehicle in board scooter trike truck semirig; do
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 -P tools/vehicles/build.py -- "$vehicle"
done
node tools/vehicles/verify.mjs
```

验证脚本使用项目自带的 GLTFLoader 检查所有轮轴、底板、铰链与网格，并从正面和侧面检测两座驾驶室内的视线是否被车身遮挡。

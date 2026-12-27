# 一腚要发柴

[46 秒护林员版](../../design/一腚要发柴-46秒.mp4)由《豆豆谷》游戏场景、灯光、角色骨架、表情和载具实机拍摄。录制脚本用时间轴控制动作和机位，声轨由游戏采样、合成拟音和原创配乐混成。正式游戏保留捏脸开局。

## 实时播放

单人和多人共用 `play/opening/live.ts`。每台设备复用自己的林场渲染器，按本机音轨的播放时间驱动 `play/opening/takes.ts` 里的镜头、表情、分屏和字幕。演出使用独立的状态，跳过或结束时移除道具，复原相机和角色。横屏按 16∶9 完整显示。服务器按需提供 M4A 原声，单文件版内嵌同一条音轨。每位玩家可以独立跳过开场。若浏览器在加入房间后限制自动播放，动画会按本机时钟静音继续。

手机横屏开场以 30 帧为目标，3D 画面最高 768×432，每秒不足 24 帧时逐档降至 640×360、512×288。字幕独立绘制，最高 960×540。只有双机位分屏需要复制 3D 画面。开场临时缩小阴影范围、降低草量并合批远树，结束或跳过后恢复游戏画质。

修改镜头后刷新开发服即可预览。运行 `npm run build` 生成网页版。运行 `node tools/browser-tests.mjs live-opening lan-opening` 检查断网播放、手机横屏、存档交接和两人同房时独立跳过。离线验收样本由测试脚本自动生成。

## 复拍

先运行 `npm ci` 安装项目依赖。复拍需要本机 Chrome、FFmpeg 和安装了 numpy、scipy、soundfile 的 Python 3。也可用 imageio_ffmpeg 提供 FFmpeg。配乐脚本会优先使用本机 GarageBand 乐器，也支持合成音色。录制字体首选苹方。先在仓库根目录执行以下命令。

```sh
node tools/cg/record.mjs preview 0.58 2.75 4.3 10.96 15.65 20.48 21.21 21.72 22.46 30.55 33.74 35.6 36.55 37.31 38.08 38.55 39.1 41.24 43.11 44.75
python3 -B tools/cg/score.py
W=1920 FPS=24 node tools/cg/record.mjs film
sh tools/cg/export.sh
```

抽帧在 `.work/cg/proof/`，完整画面在 `.work/cg/frames46/`，混音在 `.work/cg/mix46.wav`。导出脚本检查 1104 帧和混音文件，编码并全片解码验证后同时更新 `design/一腚要发柴-46秒.mp4`、留档用的 `assets/cinematics/opening.mp4` 和游戏所用的 `assets/cinematics/opening.m4a`。临时文件约需 1 GB。可在完整录制命令前加 `START=31.58333333333333 END=38.625` 单独补拍反击至捡手机，含开头、不含结尾。连续动作应从前一个切点开始。

## 录制内容

- `record.mjs` 将 `stage.ts` 打包到内存，在本地回环服务器上启动录制页，和网页版共用 `draw.take` 控制镜头、骨骼和手部动作。小屋和熊窝陈设来自正式游戏。`play/opening/ranger-door.ts` 在前 3 秒给熊家洞口加上木门与“护林员之家”门牌。正式游戏中的洞口仍可通行。
- `play/opening/snuggle.ts` 控制熊靠枕、格纹棉被和双爪握持。招聘海报直接拍摄木屋里的 `play/render/recruit-poster.ts`，字形轮廓见 `play/render/recruit-lettering.ts`。`play/opening/props.ts` 中买家和伐木工的订单都来自豆豆家具厂。护林员岩背只知道有人在砍树。它给送货师傅留言时看不到对方身份，只有豆豆能看到买家的名字。
- `play/opening/chop.ts` 让拳头分别落在树干的三处，树倒后将刻痕映射到原木。`play/opening/expressions.ts` 在游戏脸部贴图上画出惊慌的嘴和汗滴。
- `play/opening/split.ts` 让森林和熊窝的两台相机拍摄同一帧。20.50 秒开始斜切分屏，21.54 秒树干断裂时岩背睁眼，22.38 秒树倒，22.625 秒切回杯子特写。补拍范围为 `START=18.875 END=22.625`。
- `play/opening/wordmark.ts` 沿用首页的 `assets/cover/title.jpg` 手写原稿。`play/opening/titles.ts` 让两行字依次落下，最后一帧保留片名。补拍范围为 `START=43.5 END=46`。
- 完整版每次新建、继续单人存档或连上房间都会播放开场。`play/ui/opening.ts` 在播放结束或长按跳过后调用 `play/ui/opening-wipe.ts`。年轮盖满画面后，首次单人开局和多人游戏进入表情屋，已有单人存档的玩家进入林场。启用减少动态效果时略过年轮。单独播放 MP4 看不到转场。运行 `node tools/browser-tests.mjs opening resume` 验证交接。
- `play/opening/recovery.ts` 控制摔倒、闭眼、金星绕头、甩头清醒和捡手机。`play/opening/takes.ts` 在 34.71 秒启动落地动作，单独留出 3 秒给岩背缓过神。改动镜头节奏时同步调整 `play/opening/titles.ts` 和 `score.py`。

## 成片时间点

开场推近门牌，3 秒切进熊窝。岩背在 7.92 秒下单。8.95 至 11.70 秒字幕为“豆豆的冰箱，昨天就空了。”豆豆在 15.65 秒接单，三次击中在 19.42、20.32、21.18 秒。25.73 秒岩背喊“砍树的，站住！”。滑板撞石在 29.92 秒，反击在 33.74 秒，落地在 34.71 秒。金星在 34.91 至 37.20 秒出现，岩背起身后在 37.72 至 38.55 秒捡手机。39.18 秒催单，39.83 秒切到豆豆收听留言。43.5 秒出片名。

[40 秒版](../../design/一腚要发柴-40秒.mp4) 单独保留。

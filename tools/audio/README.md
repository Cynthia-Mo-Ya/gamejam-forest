# 响木谷音效制作

声音均由本目录 Python 脚本离线合成，固定随机种子，未使用录音、外部生成服务、语音或配乐。重新制作需要 Python 3、NumPy 和 SciPy。在仓库根目录执行以下命令即可生成音效并更新试玩包。

```sh
python3 tools/audio/build.py
node --test play/audio.test.mjs
python3 -X utf8 tools/package.py
```

[build.py](build.py) 将各段峰值归一的 24 kHz 单声道样本按带符号平方根压扩到 8 位，转成 Base64，保存在 [sound-bank.js](../../play/sound-bank.js) 中。运行时按需还原为浮点样本，循环从第一个采样点到文件结尾，没有编码器填充。开发入口和单文件入口读取相同音库。

| 来源 | 总线 | 触发条件 |
| --- | --- | --- |
| [foley.py](foley.py) | sfx | 按移动距离在木板、土路、石地和草地上交替选取四种脚步。六件工具有不同挥动、金属和切割声，击中时叠加木材响应。落地声按平地约 0.8 秒的倒伏时间播放，实际落地时刻随地形和碰撞变化。拾取、扛木、装货和掉落分开触发。 |
| [foley.py](foley.py) | sfx | 护林熊脚步、被弹开的招式、牧羊犬拦截、蜂群接近、蜇伤与回家。蜂群鸣声和熊脚步根据距离与朝向调整。熊洞内加入两次短反射。 |
| [bears.py](bears.py) | sfx | 四只熊有不同的发声频率、共鸣和气流。新熊出现时触发 Roar，攻击蓄力触发 Warn，受击或被击退时 Hit 打断同一只熊的低吼。方位和音量按发声瞬间计算。 |
| [nature.py](nature.py) | ambience、sfx | 林风、间歇鸟叫和有方位的河流。室内与驾驶时降低环境声。入水、涉水、轮胎过浅滩和上岸分别由水深与运动控制。 |
| [motors.py](motors.py) | vehicle、sfx | 车门、点火、熄火、倒车提示、轮胎、制动、撞击和货架震动。卡车和半挂使用不同发动机，转速随油门、速度和档位变化。 |
| [motors.py](motors.py) | vehicle、sfx | 滑板接地移动时循环播放轮声，速度控制音量与音高。起跳时板尾拍地，腾空后停止轮声，落地时从三种前后轮接地声中轮换，间隔分别为 35、26、41 毫秒。上下板复用较轻的接地和板尾声。 |
| [foley.py](foley.py) | ui | 进入、商店开关、购买、换装备、抽奖、交货和无法操作提示。打开商店时暂时降低环境及场景音效。 |
| [foley.py](foley.py) | ui | 纸图动作触发抽图、左右翻页、合折和收图。翻页按左右分配声像和音高，收图复用减速的抽图声。读图时淡出场景音，纸声仍受全局静音和暂停控制。 |

[触发逻辑](../../play/audio.js) 与 [混音器](../../play/mixer.js) 分离，四条总线共用静音、动态压缩与页面暂停控制。事件来源包括 [玩法](../../play/sim.js) 和 [商店](../../play/market.js)。静音和切后台会清掉正在播放的循环。

## 音库清单

| 名称 | 时长（秒） | 播放方式 |
| --- | ---: | --- |
| wood1 | 0.340 | 单次 |
| wood2 | 0.340 | 单次 |
| wood3 | 0.340 | 单次 |
| wood4 | 0.340 | 单次 |
| dirt1 | 0.340 | 单次 |
| dirt2 | 0.340 | 单次 |
| dirt3 | 0.340 | 单次 |
| dirt4 | 0.340 | 单次 |
| grass1 | 0.340 | 单次 |
| grass2 | 0.340 | 单次 |
| grass3 | 0.340 | 单次 |
| grass4 | 0.340 | 单次 |
| stone1 | 0.340 | 单次 |
| stone2 | 0.340 | 单次 |
| stone3 | 0.340 | 单次 |
| stone4 | 0.340 | 单次 |
| chop1 | 0.385 | 单次 |
| chop2 | 0.385 | 单次 |
| chop3 | 0.385 | 单次 |
| chop4 | 0.385 | 单次 |
| swipe | 0.180 | 单次 |
| snip | 0.189 | 单次 |
| fell | 1.160 | 单次 |
| lift | 0.490 | 单次 |
| load | 0.490 | 单次 |
| drop | 0.490 | 单次 |
| rustle | 0.260 | 单次 |
| saw | 0.448 | 单次 |
| chainsaw | 0.448 | 单次 |
| servo | 0.450 | 单次 |
| charge | 0.450 | 单次 |
| snap | 0.180 | 有限手套的中指弹向手心时播放一次，同步触发倒树声 |
| paperDraw | 0.245 | 抽出时单次，收回时以 0.91 倍速再播 |
| paperTurn | 0.235 | 左右页分别翻过时各一次 |
| paperFold | 0.215 | 合折时单次 |
| bearRoar_ranger | 1.130 | 单次 |
| bearWarn_ranger | 0.760 | 单次 |
| bearHit_ranger | 0.430 | 单次 |
| bearRoar_heavy | 1.470 | 单次 |
| bearWarn_heavy | 1.050 | 单次 |
| bearHit_heavy | 0.550 | 单次 |
| bearRoar_brush | 0.910 | 单次 |
| bearWarn_brush | 0.670 | 单次 |
| bearHit_brush | 0.360 | 单次 |
| bearRoar_river | 1.230 | 单次 |
| bearWarn_river | 0.820 | 单次 |
| bearHit_river | 0.490 | 单次 |
| bark | 0.320 | 单次 |
| bees | 2.000 | 整段循环 |
| repel1 | 0.540 | 单次 |
| repel2 | 0.540 | 单次 |
| repel3 | 0.540 | 单次 |
| repel4 | 0.540 | 单次 |
| coin | 0.380 | 单次 |
| note | 0.380 | 单次 |
| tick | 0.190 | 单次 |
| deny | 0.190 | 单次 |
| sting | 0.190 | 单次 |
| engine | 2.400 | 整段循环 |
| diesel | 2.400 | 整段循环 |
| electric | 2.100 | 整段循环 |
| chain | 2.400 | 整段循环 |
| wheels | 2.400 | 整段循环 |
| roll | 2.400 | 整段循环 |
| skatePop | 0.145 | 单次 |
| skateLand1 | 0.225 | 单次 |
| skateLand2 | 0.225 | 单次 |
| skateLand3 | 0.225 | 单次 |
| starter | 0.600 | 单次 |
| stopMotor | 0.450 | 单次 |
| brake | 0.560 | 单次 |
| door | 0.480 | 单次 |
| crash | 0.930 | 单次 |
| rattle | 0.580 | 单次 |
| forest | 9.250 | 整段循环 |
| river | 6.500 | 整段循环 |
| bird1 | 0.917 | 单次 |
| bird2 | 0.665 | 单次 |
| bird3 | 0.851 | 单次 |
| wet1 | 0.447 | 单次 |
| wet2 | 0.510 | 单次 |
| wet3 | 0.391 | 单次 |
| wet4 | 0.536 | 单次 |
| splash | 0.846 | 单次 |
| swash | 2.000 | 整段循环 |

# 互动空间 H5 开放能力接口参考

本手册完整收录抖音互动空间 H5 运行环境（`tic-core`）支持的 17 个非 AI 开放能力接口，覆盖收藏、关注、分享、环境与生命周期、媒体选择与录制以及白名单网络通信。

> 适用范围：客户端基础库 **`4.42.0.0`** 及以上（多闪与抖音能力一致）。\
> 接入流程、防坑要点与强制低版本兼容规范见 [tt-open-apis-guide.md](tt-open-apis-guide.md)；平台 AI 接口（`tt.callAIChatCompletion` / `tt.callAIGenerateImage` / `tt.callAIGenerateVideo`）见 [tt-ai-apis.md](tt-ai-apis.md)。

---

## 一、收藏

### 1. `tt.showFavoriteGuide(options)`

在作品内调起收藏作品的引导组件，引导用户收藏作品。

**入参 `options`（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `type` | `string` | — | 是 | 组件类型：`bar`（底部弹窗）、`tip`（顶部气泡）、`customize`（自定义组件）。推荐默认使用 `'bar'`（Feed 启动场景不支持 `'tip'`） |
| `position` | `string` | `'bottom'` | 否 | 弹窗类型为 `bar` 时的位置参数：`bottom`（贴近底部）、`overtab`（悬于页面 tab 区域上方） |
| `content` | `string` | `'一键添加到我的小程序'` | 否 | 当 `type === 'tip'` 时可配置文案，最多显示 12 个字符 |
| `success` | `function` | — | 否 | 接口调用成功的回调函数 |
| `fail` | `function` | — | 否 | 接口调用失败的回调函数 |
| `complete` | `function` | — | 否 | 接口调用结束的回调函数（成功、失败均执行） |

**`success` 回调参数（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `isFavorited` | `boolean` | 返回是否收藏的信息：`true` 用户已收藏；`false` 用户未收藏 |
| `errMsg` | `string` | `"showFavoriteGuide:ok"` |

**`fail` 回调参数（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `errMsg` | `string` | `"showFavoriteGuide:fail" + 详细错误信息` |

**错误码**

| `errNo` | `errMsg` | 说明 |
| :--- | :--- | :--- |
| `20000` | `internal error` | 框架内部错误 |
| `20000` | ``unknown `type` `` | 未传或传入非法 `type` |
| `10301` | `feature is not supported in app isLogin/sessionId` | 宿主不支持或未登录（含 `login/session` 需先登录抖音） |
| `10401` | `Internal error: common env error` | 框架内部公共环境错误 |
| `21000` | `favorites function offline` | 收藏功能下线或不可用 |
| `21000` | `launch from feed not support favorites tip` | 从 Feed 启动不支持 `type: 'tip'` |

---

### 2. `tt.onFavoriteStateChange(callback)`

监听用户点击收藏引导条或右上角菜单中【收藏】按钮时触发的事件。

**入参**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `callback` | `function` | — | 否 | 收藏状态变化后的回调函数 |

**错误码**

| `errNo` | `errMsg` | 说明 |
| :--- | :--- | :--- |
| `20000` | `internal error` | 框架内部错误 |

---

## 二、关注与达人主页

### 3. `tt.openAwemeUserProfile(options)`

跳转作品绑定的个人抖音号主页，用户可选择关注或取消关注抖音号。

**入参 `options`（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `success` | `function` | — | 否 | 接口调用成功的回调函数 |
| `fail` | `function` | — | 否 | 接口调用失败的回调函数 |
| `complete` | `function` | — | 否 | 接口调用结束的回调函数（调用成功、失败都会执行） |

**`success` 回调参数（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `hasFollowed` | `boolean` | 是否关注抖音号 |
| `errMsg` | `string` | `"openAwemeUserProfile:ok"` |

**`fail` 回调参数（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `errMsg` | `string` | `"openAwemeUserProfile:fail" + 详细错误信息` |

**错误码**

| `errNo` | `errMsg` | 说明 |
| :--- | :--- | :--- |
| `10301` | `feature is not supported in app` | 当前宿主版本不支持 |
| `21102` | `aweme uid is null` | 未绑定达人抖音号 |
| `21100` | `not login` | 用户未登录 |
| `10101` | `platform auth deny` | 平台授权拒绝 |
| `21101` | `activity is null` | 框架内部错误 |
| `21103` | `/s` | 框架内部错误 |
| `20000` | `internal error` | 框架内部错误 |
| `21000` | `/s` | 框架内部错误 |

---

### 4. `tt.checkFollowAwemeState(options)`

查询当前用户是否已关注绑定的抖音号，仅抖音、抖音 Lite 内可用。

**入参 `options`（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `success` | `function` | — | 否 | 接口调用成功的回调函数 |
| `fail` | `function` | — | 否 | 接口调用失败的回调函数 |
| `complete` | `function` | — | 否 | 接口调用结束的回调函数（调用成功、失败都会执行） |

**`success` 回调参数（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `hasFollowed` | `boolean` | 是否关注抖音号 |
| `errMsg` | `string` | `"checkFollowAwemeState:ok"` |

**`fail` 回调参数（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `errMsg` | `string` | `"checkFollowAwemeState:fail"` 及详细错误信息 |

---

## 三、分享

### 5. `tt.shareAppMessage(options)`

主动调用转发相关方法（拉起转发面板、好友邀请等）。必须在用户点击事件回调内同步触发。

**入参 `options`（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `channel` | `string` | — | 否 | 转发内容类型。互动空间不支持 `'video'` 和 `'picture'`，默认省略走标准转发面板；好友邀请场景可按需传 `'invite'` |
| `query` | `string` | — | 否 | 查询字符串，必须为 `key1=val1&key2=val2` 格式。从这条转发消息进入后，可通过 `tt.getLaunchOptionsSync` 或 `tt.onShow` 获取启动参数中的 `query` 实现信息透传 |
| `success` | `function` | — | 否 | 转发成功的回调函数 |
| `fail` | `function` | — | 否 | 转发失败或取消的回调函数 |
| `complete` | `function` | — | 否 | 调用结束的回调函数 |

**`success` 回调参数（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `data` | `array` | 仅当入参 `channel === 'invite'` 时返回，包含邀请对象的用户名和用户头像（邀请多个好友或群聊时目前仅返回一个好友信息，群聊信息暂不支持返回） |

**`fail` 回调参数（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `errMsg` | `string` | `"shareAppMessage:fail" + 错误信息` |

**错误码**

| `errNo` | `errMsg` | 说明 |
| :--- | :--- | :--- |
| `10502` | `cancel` | 用户取消分享 |
| `21102` | `can not be shared without clicking by user` | 未在用户点击同步调用栈内触发 |
| `10301` | `feature is not supported in app` | 当前宿主版本不支持 |
| `21111` | `share permission denied` | 无分享权限 |
| `10103` | `network unavailable` | 网络不可用 |
| `20000` | `not support channel:video` | 不支持 `video` 通道 |
| `20000` | `not support channel:picture` | 不支持 `picture` 通道 |
| `21101` | `permission denied,channel: %s` | 对应 `channel` 无权限 |
| `21103` | `file not exist path:%s` | 文件不存在 |
| `21104` | `file not readable path:%s` | 文件不可读 |
| `21105` | `video file is too short path:%s` | 视频文件过短 |
| `10200` | `auth deny` | 权限拒绝 |
| `21107` | `stickerId and cutTemplateId are mutually exclusive` | `stickerId` 与 `cutTemplateId` 互斥 |
| `21108` | `stickerId unavailable %s` | 贴纸不可用 |
| `21109` | `cutTemplateId unavailable %s` | 模板不可用 |
| `21110` | `use cut template fail` | 使用剪映模板失败 |
| `21112` | `share image feature not support` | 图片分享能力不支持 |
| `20001` | `invalid param` | 参数错误 |
| `20001` | `should not pass in useTmeaInvitationStyle and shareImagePath together` | 互斥参数不可同时传入 |
| `20001` | `TaskGameId Not Found` | 任务标识未找到 |
| `10401` | `Invalid CommonInfo.` | 框架内部错误 |
| `10401` | `Internal error: show board error / Share error` | 框架内部错误 |
| `10403` | `onBusinessError unknown biz error` | 框架内部错误 |

---

### 6. `tt.onShareAppMessage(callback)`

监听用户点击右上角菜单中的“转发”按钮时触发的事件。

**入参**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `callback` | `function` | — | 是 | 监听触发“转发”的函数；可返回 `ShareParam` 对象自定义分享内容（建议保留 `channel: res.channel`） |

**错误码**

| `errNo` | `errMsg` | 说明 |
| :--- | :--- | :--- |
| `20000` | `internal error` | 框架内部错误 |
| `20001` | `invalid param` | 参数错误 |

---

## 四、环境与生命周期

### 7. `tt.canIUse(schema)`

判断 API、回调、参数、组件等是否在当前版本可用。

**入参**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `schema` | `string` | — | 是 | 能力描述字符串，格式为 `${API}`、`${API}.${method}.${param}.${option}` 或 `${component}.${attribute}.${option}`。`${API}` 为 API 名称；`${method}` 有效值为 `return`、`success`、`object`、`callback`；`${param}` 为参数或返回值；`${option}` 为参数有效值、返回值属性或组件属性有效值 |

**返回值**：`boolean`（在当前版本是否可用）。

```javascript
if (typeof tt !== 'undefined' && typeof tt.canIUse === 'function' && tt.canIUse('showFavoriteGuide')) {
  // 支持收藏引导能力
}
```

---

### 8. `tt.getSystemInfoSync()`

同步获取系统与宿主基础信息。

**返回值 `SystemInfo`（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `system` | `string` | 操作系统版本，示例：`"11.4"`、`"8.0.0"` |
| `platform` | `string` | 操作系统类型，可选值：`"ios"`、`"android"`、`"openHarmony"` |
| `brand` | `string` | 手机品牌，示例：`"Apple"`、`"Xiaomi"` |
| `model` | `string` | 手机型号 |
| `version` | `string` | 宿主 App 版本号（如抖音、今日头条等），示例：`"6.7.8"` |
| `appName` | `string` | 宿主 App 名称，示例：`"Toutiao"` |
| `SDKVersion` | `string` | 客户端基础库版本，示例：`"4.42.0.0"` |
| `screenWidth` | `number` | 屏幕宽度 |
| `screenHeight` | `number` | 屏幕高度 |
| `windowWidth` | `number` | 可使用窗口宽度 |
| `windowHeight` | `number` | 可使用窗口高度 |
| `safeArea` | `object` | 竖屏正方向下的安全区域，处于该区域内的内容不受圆角、刘海、底部指示条影响 |
| `pixelRatio` | `number` | 设备像素比 |
| `deviceScore` | `object / number` | 机型性能评分，越高说明设备越好：`(0, 7.30)` 低端机、`[7.30, 8.51)` 中端机、`[8.51, +∞)` 高端机；获取不到时返回 `-1` |
| `deviceOrientation` | `string` | 设备方向 |

**错误码**

| `errNo` | `errMsg` | 说明 |
| :--- | :--- | :--- |
| `20000` | `internal error` | 框架内部错误 |
| `20001` | `invalid param` | 参数错误 |

---

### 9. `tt.getLaunchOptionsSync()`

同步读取启动参数。

**返回值（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `path` | `string` | 启动页面路径 |
| `scene` | `number` | 启动场景值 |
| `query` | `object / string` | 启动查询参数 |
| `referrerInfo` | `object` | 来源信息，含 `appId` 与 `extraData` |

---

### 10. `tt.onShow(callback)`

监听作品回到前台的事件。

**入参**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `callback` | `function` | — | 是 | 作品回到前台的事件回调 |

**错误码**

| `errNo` | `errMsg` | 说明 |
| :--- | :--- | :--- |
| `20000` | `internal error` | 框架内部错误 |
| `20001` | `invalid param` | 参数错误 |

---

### 11. `tt.offShow(callback)`

取消监听作品回到前台的事件。

**入参**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `callback` | `function` | — | 否 | 取消监听的回调函数 |

---

### 12. `tt.reportScene(options)`

自定义启动场景数据上报接口。需先在抖音开放平台「数据 - 性能分析 - 启动性能 - 启动场景配置」模块配置场景 ID；**每次启动仅可上报一次**。

**入参 `options`（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `sceneId` | `number` | — | 是 | 开放平台配置的自定义启动场景 ID，每次启动只可上报一次 |
| `costTime` | `number` | `0` | 否 | 场景耗时，单位 `ms` |
| `dimension` | `object` | `{}` | 否 | 自定义维度数据，仅支持可 `JSON.stringify` 序列化的对象，且序列化后长度不超过 1024 个字符 |
| `metric` | `object` | `{}` | 否 | 自定义指标数据，仅支持可 `JSON.stringify` 序列化的对象，且序列化后长度不超过 1024 个字符 |
| `success` / `fail` / `complete` | `function` | — | 否 | 回调 |

**`success` 返回**：`{ errMsg: "reportScene:ok", data: object }`\
**`fail` 返回**：`{ errMsg: "reportScene:fail" + 详细错误信息 }`

**错误码**

| `errNo` | `errMsg` | 说明 |
| :--- | :--- | :--- |
| `20001` | `invalid param` | 参数错误 |
| `20000` | `internal error` | 框架内部错误 |
| `20001` | `params.${name} cannot exceed ${DATA_STRINGIFY_LENGTH_LIMIT} characters` | `dimension` 或 `metric` 序列化超过 1024 字符 |

---

## 五、媒体选择与录制

### 13. `tt.chooseImage(options)`

选择图片（相册 / 摄像头），返回本地图片路径。

**入参 `options`（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `count` | `number` | `9` | 否 | 最多可选择的图片数量 |
| `sourceType` | `('album' \| 'camera')[]` | `['album', 'camera']` | 否 | 图片来源：`album` 相册，`camera` 摄像头 |
| `sizeType` | `('original' \| 'compressed')[]` | `['original', 'compressed']` | 否 | 所选图片尺寸类型 |
| `success` / `fail` / `complete` | `function` | — | 否 | 回调 |

---

### 14. `tt.chooseVideo(options)`

选择或拍摄视频（相册 / 摄像头），返回本地视频路径。

**入参 `options`（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `sourceType` | `('album' \| 'camera')[]` | `['album', 'camera']` | 是 | 视频来源，最多 2 项 |
| `camera` | `'front' \| 'back'` | — | 是 | 拍摄时默认摄像头方向；未传时端上回退为 `['front', 'back']` |
| `compressed` | `boolean` | `true` | 否 | 是否压缩所选视频 |
| `maxDuration` | `number` | `60` | 否 | 拍摄视频最长时长，单位秒 |
| `success` / `fail` / `complete` | `function` | — | 否 | 回调 |

---

### 15. `tt.getRecorderManager()`

无入参，返回全局 `RecorderManager` 实例，用于录音。

**`RecorderManager` 方法**

| 方法 | 入参 | 说明 |
| :--- | :--- | :--- |
| `start(options)` | 见下表 | 开始录音 |
| `pause()` | 无 | 暂停录音 |
| `resume()` | 无 | 继续录音 |
| `stop()` | 无 | 停止录音 |
| `onStart` / `offStart` | `callback` | 监听 / 取消录音开始事件 |
| `onPause` / `offPause` | `callback` | 监听 / 取消录音暂停事件 |
| `onResume` / `offResume` | `callback` | 监听 / 取消录音继续事件 |
| `onStop` / `offStop` | `callback` | 监听 / 取消录音结束事件；回调返回 `{ tempFilePath, duration, fileSize }` |
| `onFrameRecorded` / `offFrameRecorded` | `callback` | 监听 / 取消已录制指定帧大小文件事件；回调返回 `{ frameBuffer, isLastFrame }` |
| `onError` / `offError` | `callback` | 监听 / 取消录音错误事件；回调返回 `{ errMsg }` |

**`start(options)` 入参（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `duration` | `number` | `600000` | 否 | 录音时长（ms），最大 `600000`（10 分钟）；超出或 `< 0` 时回退为最大值 |
| `sampleRate` | `number` | `8000` | 否 | 采样率（可选 `8000 / 11025 / 12000 / 16000 / 22050 / 24000 / 32000 / 44100 / 48000`），与 `encodeBitRate` 存在合法区间约束 |
| `numberOfChannels` | `number` | `2` | 否 | 录音通道数 |
| `encodeBitRate` | `number` | `48000` | 否 | 编码码率，需落在 `sampleRate` 对应的合法区间内，否则报 `INVALID_PARAM` |
| `frameSize` | `number` | `8000` | 否 | 指定帧大小（KB），设置后触发 `onFrameRecorded` 回调 |
| `format` | `'aac' \| 'pcm' \| 'wav'` | Android: `pcm`；iOS: `aac` | 否 | 音频格式 |

---

## 六、网络通信（仅限平台白名单域名）

### 16. `tt.request(options)`

发起网络请求，返回 `RequestTask` 对象。仅允许访问平台白名单内的合法域名。

**入参 `options`（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `url` | `string` | — | 是 | 请求地址 |
| `data` | `object / array / ArrayBuffer` | — | 是 | 请求参数 |
| `header` | `object` | `{"content-type": "application/json"}` | 否 | 请求 Header |
| `method` | `'GET' \| 'OPTIONS' \| 'HEAD' \| 'POST' \| 'PUT' \| 'DELETE'` | `'GET'` | 否 | 网络请求方法 |
| `dataType` | `'json' \| 'string'` | `'json'` | 否 | 期望返回的数据类型 |
| `responseType` | `'text' \| 'arraybuffer'` | `'text'` | 否 | 期望响应的数据类型 |
| `timeout` | `number` | — | 否 | 接口超时时间，单位毫秒 |
| `enableProfile` | `boolean` | `true` | 否 | 开启后可在回调 `res.profile` 中查看性能调试信息（IDE 未支持，需真机调试） |
| `redirect` | `'follow' \| 'manual'` | `'follow'` | 否 | 重定向拦截策略 |
| `enableCache` | `boolean` | `false` | 否 | 是否开启 HTTP 缓存 |
| `success` / `fail` / `complete` | `function` | — | 否 | 回调 |

**`success` 回调参数（object）**

| 属性名 | 类型 | 说明 |
| :--- | :--- | :--- |
| `statusCode` | `number` | 返回的 HTTP 状态码 |
| `header` | `object` | 返回的 HTTP Response Header |
| `data` | `string / object / ArrayBuffer` | 返回的数据，类型取决于 `dataType` 和 `responseType` 参数 |
| `errMsg` | `string` | `"request:ok"` |
| `domainLookupStart` / `domainLookupEnd` | `number` | DNS 查询开始/完成时间（本地缓存或持久连接时与 `requestStart` 相等） |
| `connectStart` / `connectEnd` | `number` | TCP 开始/完成建连时间（含安全连接与 SOCKS 授权；传输层重连时记录新连接时间） |
| `sslConnectionStart` / `sslConnectionEnd` | `number` | SSL 开始/完成建连时间（非安全连接时为 `0`） |
| `requestStart` / `requestEnd` | `number` | HTTP 读取真实文档开始/结束时间（含本地缓存；重连时记录新连接时间） |
| `rtt` | `number` | 当次请求连接过程中实时 RTT |
| `estimateNetType` | `number` | 评估网络状态：`unknown / offline / slow 2g / 2g / 3g / 4g / last`（对应 `0`–`6`） |
| `throughputKbps` | `number` | 当前网络实际下载速率（kbps） |
| `port` | `number` | 当前请求的端口 |

**`fail` 回调参数**：`{ errMsg: "request:fail " + 详细错误信息 }`\
**返回值**：`RequestTask`（网络请求任务对象）。

**错误码**

| `errNo` | `errMsg` | 说明 |
| :--- | :--- | :--- |
| `20001` | `invalid param` | 参数错误 |
| `21100` | `url not in domain list, url == %s` | URL 不在域名白名单内 |
| `21100` | `url is invalid, url == %s` | URL 非法 |
| `21000` | `url is not valid domain, url == $url` | 非法或未授权域名 |
| `21102` | `invoke permission denied` | 调用权限被拒绝 |
| `10501` | `app in background` | 应用处于后台 |
| `21101` | `abort` | 请求中止 |
| `20000` | `abort` | 请求中止 |
| `20000` | `params $paramName type is not $paramType type` | 参数类型不匹配 |
| `20000` | `no requestTaskId` | 框架内部错误 |
| `20000` | `internal error` | 框架内部错误 |
| `10401` / `10402` | `internal error` | 框架内部错误 |

---

### 17. `tt.connectSocket(options)`

创建一个 WebSocket 连接实例，并通过返回的 `SocketTask` 操作该连接。仅允许访问平台白名单内的合法域名。

**入参 `options`（object）**

| 属性名 | 类型 | 默认值 | 必填 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `url` | `string` | — | 否 | Socket 连接地址 |
| `header` | `object` | — | 否 | HTTP Header |
| `protocols` | `array` | — | 否 | 子协议数组 |
| `timeout` | `number` | — | 否 | 接口超时时间，单位毫秒 |

**返回值**：`SocketTask`（Socket 任务对象）。

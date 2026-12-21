# 互动空间开放能力接入与低版本兼容指南

本指南面向抖音互动空间 H5 作品（运行环境 `tic-core`），说明如何安全、合规地接入**收藏、关注、分享、启动参数、媒体采集与白名单网络**等平台 `tt.*` 开放能力，并落实**强制低版本兼容设计**。

> 全部 17 个接口的完整入参、默认值、返回值与错误码清单见 [tt-open-apis-reference.md](tt-open-apis-reference.md)；平台 AI 能力（文生文 / 生图 / 生视频）见 [tt-ai-apis.md](tt-ai-apis.md)。

---

## 1. 能力范围与使用边界

1. **按需组合接入**：各项开放能力相互独立，可按作品实际需要单独接入（例如仅接入结果页分享，或仅接入关注/收藏入口），也可组合使用。
2. **生效基础库版本**：互动空间开放能力自客户端基础库 **`4.42.0.0`** 起支持（多闪与抖音能力一致）。
3. **只调用已确认开放的能力**：
   - 本指南覆盖的 H5 开放能力为：收藏（`showFavoriteGuide`、`onFavoriteStateChange`）、关注（`openAwemeUserProfile`、`checkFollowAwemeState`）、分享（`shareAppMessage`、`onShareAppMessage`）、环境与生命周期（`canIUse`、`getSystemInfoSync`、`getLaunchOptionsSync`、`onShow`、`offShow`、`reportScene`）、媒体选择与录制（`chooseImage`、`chooseVideo`、`getRecorderManager`）、白名单网络（`request`、`connectSocket`）。
   - 互动空间 H5 **不提供** `tt.showToast`、`tt.showModal`、`tt.showActionSheet`，且暂未开放获取用户头像/昵称、平台云存储与排行榜接口，不要自行猜测或调用未开放 API。
4. **合规与交互边界**：
   - 所有面向用户的引导与提示文案必须为**纯简体中文**，**严禁出现“游戏”二字**，改用“作品”“内容”“体验”“关卡”等中性表达；
   - 收藏、关注、分享只应用于**用户自愿触发、预期清晰、可随时关闭或返回**的互动与激励场景，禁止刚打开即强制拦路、隐藏关闭按钮或使用诱导、夸大话术；
   - 除业务明确具备平台白名单域名并通过 `tt.request` / `tt.connectSocket` 通信外，普通离线作品仍禁止任何网络请求；严禁手写浏览器原生 `fetch`、`XMLHttpRequest`、`WebSocket`。

---

## 2. 强制低版本兼容设计规范（必做）

> **强制要求**：线上存在大量低于 `4.42.0.0` 的老版本抖音客户端，且互动空间 H5 既无原生 `tt.showToast / tt.showModal`，又禁止使用浏览器原生 `alert / confirm / prompt`。**任何接入开放能力的作品都必须完整设计低版本兼容方案与作品内提示，严禁裸调 `tt.*`，严禁在不支持时白屏、报错或将用户卡死在引导界面。**

### 2.1 三层探测与宿主识别

调用任意开放能力前，必须同时做到：
1. **函数存在性 + `tt.canIUse` 双重检测**：先判 `typeof tt[apiName] === 'function'`，再判 `tt.canIUse(apiName) !== false`（注意 `tt.canIUse` 传入**字符串**、直接返回**布尔值**）。
2. **运行期错误码兜底**：即使探测通过，仍需在 `fail` 回调里兜住 `10301`（宿主不支持）、`21000`（收藏功能下线或场景受限）、`21111`（分享权限受限）、`10101`（平台未授权）等不支持状态。
3. **区分“老版本抖音客户端”与“普通浏览器本地预览”**：
   - 存在 `window.tt` 但缺少对应 API / `canIUse` 返回 `false`，或极老版本抖音 WebView 未注入 `window.tt` 但 `navigator.userAgent` 包含 `aweme / douyin / bytedancewebview / ttwebview / toutiaomicroapp` → 判定为**老版本抖音**，按下方策略执行兼容降级并弹出作品内提示；
   - 既无 `window.tt` 又非抖音 UA（如桌面浏览器本地调试）→ 判定为**普通浏览器预览**，静默降级放行，避免误弹“当前抖音版本不支持”。

```javascript
function isDouyinHost() {
  if (typeof tt !== 'undefined' && tt) return true;
  var ua = (typeof navigator !== 'undefined' && navigator && navigator.userAgent) ? navigator.userAgent : '';
  return /aweme|douyin|bytedancewebview|ttwebview|toutiaomicroapp/i.test(ua);
}

function canUseApi(apiName) {
  if (typeof tt === 'undefined' || !tt || typeof tt[apiName] !== 'function') return false;
  if (typeof tt.canIUse === 'function') {
    try {
      if (tt.canIUse(apiName) === false) return false;
    } catch (e) { /* 忽略异常，按函数存在性处理 */ }
  }
  return true;
}
```

### 2.2 按能力类型分级降级策略

| 能力类别 | 适用场景 | 推荐降级与提示策略 |
| :--- | :--- | :--- |
| **增长激励 / 可选引导类** | 收藏解锁、关注解锁、分享解锁权益或关卡 | **直接放行解锁，绝不卡死用户**，同时弹出作品内自绘温和提示弹窗，告知当前抖音版本暂不支持该能力、已直接解锁，欢迎前往作者主页手动关注、收藏或分享给朋友。（若作品同时接入多项激励且老版本均不支持，建议一次性放行，避免连续弹窗打断体验） |
| **核心功能依赖类** | 选图 / 选视频、录音、白名单网络通信 | 无法绕过实现，必须弹出**非阻塞作品内自绘提示卡**，明确说明需更新至最新版抖音后体验，并保留关闭或回到基础离线体验的入口 |
| **辅助 / 上报类** | `tt.reportScene` 等非主链路能力 | 不可用时静默跳过，不打扰用户 |

### 2.3 通用中文提示文案参考（按作品语气微调）

- **激励解锁类（老版本直接放行）**：
  - 标题：`已为你直接解锁`
  - 正文：`当前抖音版本暂不支持该互动能力，已为你直接解锁。如果喜欢这个作品，欢迎去作者主页点点关注和收藏，也可以分享给朋友一起体验。`
  - 按钮：`继续体验`
- **核心功能依赖类（老版本无法执行）**：
  - 标题：`当前版本暂不支持`
  - 正文：`当前抖音版本暂不支持该功能，更新至最新版抖音即可体验。`
  - 按钮：`知道了`

### 2.4 Canvas 自绘低版本提示弹窗范例

设计要点：
- **兼容 Safari 13.4+**：手写 `roundRectPath`，不要直接调用高版本才支持的 `ctx.roundRect`；
- **排版稳妥**：中文自动换行时避开全角标点孤立出现在行首；
- **主题自适应**：下方配色为中立参考骨架，落地时替换为当前作品的主视觉背景色、文字色和按钮色；
- **交互闭环**：返回 `{ cardRect, btnRect }` 给指针命中检测，点击确认按钮或遮罩空白处均收起弹窗并继续执行回调（如进入已解锁内容）。

```javascript
var NO_LINE_START = '，。！？、～：；」）》”’.,!?:;)';

function roundRectPath(ctx, x, y, w, h, r) {
  var rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxW) {
  var out = [];
  var line = '';
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i);
    var cand = line + ch;
    if (line && ctx.measureText(cand).width > maxW) {
      if (NO_LINE_START.indexOf(ch) !== -1 && ctx.measureText(cand).width <= maxW + 10) {
        out.push(cand);
        line = '';
      } else {
        out.push(line);
        line = ch;
      }
    } else {
      line = cand;
    }
  }
  if (line) out.push(line);
  return out;
}

// 颜色与字体请按当前作品的主视觉风格自适应调整
function drawLegacyNoticeModal(ctx, W, H, data) {
  var cardW = Math.min(W - 48, 328);
  var padX = 22;
  var innerW = cardW - padX * 2;
  var fontSans = '-apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';

  var paragraphs = Array.isArray(data.lines) ? data.lines : [String(data.body || '')];
  var wrapped = [];
  var textH = 0;
  ctx.font = '400 13.5px ' + fontSans;
  for (var i = 0; i < paragraphs.length; i++) {
    var ls = wrapTextLines(ctx, paragraphs[i], innerW);
    wrapped.push(ls);
    if (i > 0) textH += 8;
    textH += ls.length * 21;
  }

  var btnH = 44;
  var cardH = 24 + 28 + 14 + textH + 22 + btnH + 20;
  var cx = Math.round((W - cardW) * 0.5);
  var cy = Math.round((H - cardH) * 0.5);

  ctx.save();
  // 1. 半透明遮罩
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, W, H);

  // 2. 弹窗卡片
  roundRectPath(ctx, cx, cy, cardW, cardH, 18);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  var y = cy + 24;
  // 3. 标题
  ctx.font = '600 18px ' + fontSans;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#1f2329';
  ctx.fillText(data.title || '已为你直接解锁', cx + cardW * 0.5, y);
  y += 28 + 14;

  // 4. 正文
  ctx.font = '400 13.5px ' + fontSans;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#4e5969';
  for (var p = 0; p < wrapped.length; p++) {
    if (p > 0) y += 8;
    for (var l = 0; l < wrapped[p].length; l++) {
      ctx.fillText(wrapped[p][l], cx + padX, y);
      y += 21;
    }
  }
  y += 22;

  // 5. 确认按钮
  var btnRect = { x: cx + padX, y: y, w: innerW, h: btnH };
  roundRectPath(ctx, btnRect.x, btnRect.y, btnRect.w, btnRect.h, btnH * 0.5);
  ctx.fillStyle = '#1f2329';
  ctx.fill();
  ctx.font = '600 15px ' + fontSans;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(data.btnText || '继续体验', btnRect.x + btnRect.w * 0.5, btnRect.y + btnRect.h * 0.5 + 0.5);

  ctx.restore();
  return { cardRect: { x: cx, y: cy, w: cardW, h: cardH }, btnRect: btnRect };
}
```

---

## 3. 收藏 / 关注 / 分享与启动参数核心接入要点

### 3.1 收藏（`tt.showFavoriteGuide` + `tt.onFavoriteStateChange`）

- **`type` 必填且默认用 `'bar'`**：从 Feed 启动不支持 `type: 'tip'`（会报 `21000`），默认统一传 `{ type: 'bar', position: 'bottom' }`。
- **区分 `res.isFavorited` 两种成功态**：
  - `true`：用户此前已收藏，可直接完成后续激励；
  - `false`：底部收藏条刚弹出，须释放按钮加载态，并依靠初始化时注册的 `tt.onFavoriteStateChange` 在用户点击收藏瞬间触发回调。
- **过滤取消收藏事件**：`onFavoriteStateChange` 可能同时回报取消收藏态，回调内需忽略 `isFavorited === false`。
- **错误码分流**：`21000`（功能下线或场景受限）走低版本降级直接放行；`10301` 若 `errMsg` 含 `login / session` 则提示先登录抖音，否则按不支持走低版本降级。

```javascript
// 初始化时挂载全局收藏监听
if (canUseApi('onFavoriteStateChange')) {
  tt.onFavoriteStateChange(function (res) {
    if (res && res.isFavorited === false) return;
    onFavoriteConfirmed();
  });
}

// 点击收藏引导按钮
function triggerFavorite(onUnlocked, onLegacyFallback, onTip) {
  if (!canUseApi('showFavoriteGuide')) {
    if (isDouyinHost()) onLegacyFallback();
    else onUnlocked();
    return;
  }
  tt.showFavoriteGuide({
    type: 'bar',
    position: 'bottom',
    success: function (res) {
      if (res && res.isFavorited === true) {
        onUnlocked();
      } else {
        onTip('点击底部提示完成收藏即可生效');
      }
    },
    fail: function (err) {
      var code = err && (err.errNo || err.errorCode);
      var msg = String((err && err.errMsg) || '');
      if (code === 21000) {
        onLegacyFallback();
      } else if (code === 10301) {
        if (/login|session/i.test(msg)) onTip('请先登录抖音后再试试');
        else onLegacyFallback();
      } else {
        onTip('暂时未能拉起收藏引导，请稍后重试');
      }
    }
  });
}
```

### 3.2 关注达人主页（`tt.checkFollowAwemeState` + `tt.openAwemeUserProfile`）

- **静默预查**：在作品启动及 `tt.onShow` 回到前台时调用 `tt.checkFollowAwemeState`，若 `res.hasFollowed === true` 直接放行，避免重复打扰已关注用户。
- **回跳严格校验**：调用 `tt.openAwemeUserProfile` 后，**必须检查 `res.hasFollowed === true`** 才算关注成功；返回 `false` 时轻提示用户前往主页点击关注后再返回。
- **错误码分流**：
  - `21100`（`not login`）：提示先登录抖音；
  - `21102`（`aweme uid is null`）：未绑定达人抖音号（常见于草稿调试阶段），可静默放行以便测试，不要误报成“低版本不支持”；
  - `10301` / `10101`：按宿主不支持走低版本降级并提示。

```javascript
function triggerFollow(onUnlocked, onLegacyFallback, onTip) {
  if (!canUseApi('openAwemeUserProfile')) {
    if (isDouyinHost()) onLegacyFallback();
    else onUnlocked();
    return;
  }
  tt.openAwemeUserProfile({
    success: function (res) {
      if (res && res.hasFollowed === true) onUnlocked();
      else onTip('在主页点击关注后返回即可解锁');
    },
    fail: function (err) {
      var code = err && (err.errNo || err.errorCode);
      if (code === 21100) onTip('请先登录抖音后再关注');
      else if (code === 21102) onUnlocked(); // 草稿未绑号测试态
      else if (code === 10301 || code === 10101) onLegacyFallback();
      else onTip('暂时未能打开主页，请稍后重试');
    }
  });
}
```

### 3.3 主动分享、被动分享与分享参数透传（`shareAppMessage` / `onShareAppMessage` / `getLaunchOptionsSync` / `onShow`）

- **必须在点击手势回调内同步调用**：`tt.shareAppMessage` 前不可隔 `setTimeout`、`Promise.then` 或 `await`，否则会触发 `21102: can not be shared without clicking by user`。
  ```javascript
  // ✅ 正确：在 click / pointerup / touchend 回调内同步调用
  onTapShare(function () {
    triggerShare('from=share&scene=result', onUnlocked, onLegacyFallback, onTip);
  });

  // ❌ 错误：延迟或异步后再调用，将报 21102
  onTapShare(function () {
    setTimeout(function () {
      tt.shareAppMessage({ query: 'from=share' });
    }, 100);
  });
  ```
- **不要传不支持的通道**：互动空间不支持 `channel: 'video'` 与 `channel: 'picture'`（均报 `20000`）。默认**不传 `channel`** 走标准转发面板；仅明确需要邀请好友列表信息时传 `channel: 'invite'`。
- **区分用户取消（`10502`）**：用户关闭分享面板会进入 `fail(10502)`，严禁将取消误判为分享成功。
- **同步注册右上角被动分享**：初始化时注册 `tt.onShareAppMessage`，返回值透传 `res.channel`（如存在）并携带 `query`、`success`、`fail`。
- **兼容解析启动参数 `query`**：分享携带的 `query` 须符合 `key1=val1&key2=val2` 格式；好友点开转发卡片进入时，冷启动通过 `tt.getLaunchOptionsSync().query`、热启动（切回前台）通过 `tt.onShow(res).query` 读取，解析代码需**同时兼容字符串与对象两种形态**。

```javascript
function parseQuery(raw) {
  var out = {};
  if (!raw) return out;
  if (typeof raw === 'object') return raw;
  var clean = String(raw).replace(/^\?/, '');
  var parts = clean.split('&');
  for (var i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    var eq = parts[i].indexOf('=');
    if (eq === -1) out[decodeURIComponent(parts[i])] = '';
    else out[decodeURIComponent(parts[i].slice(0, eq))] = decodeURIComponent(parts[i].slice(eq + 1));
  }
  return out;
}

// 注册被动分享并读取启动/切回前台参数
if (canUseApi('onShareAppMessage')) {
  tt.onShareAppMessage(function (res) {
    var payload = {
      query: 'from=share',
      success: function () { onShareSuccess(); },
      fail: function () {}
    };
    if (res && res.channel) payload.channel = res.channel;
    return payload;
  });
}

if (canUseApi('getLaunchOptionsSync')) {
  var initOpt = tt.getLaunchOptionsSync();
  handleLaunchQuery(parseQuery(initOpt && initOpt.query));
}

if (canUseApi('onShow')) {
  tt.onShow(function (res) {
    if (res && res.query) handleLaunchQuery(parseQuery(res.query));
  });
}

// 主动分享（须由用户点击同步调用）
function triggerShare(queryStr, onUnlocked, onLegacyFallback, onTip) {
  if (!canUseApi('shareAppMessage')) {
    if (isDouyinHost()) onLegacyFallback();
    else onUnlocked();
    return;
  }
  tt.shareAppMessage({
    query: queryStr || 'from=share',
    success: function () { onUnlocked(); },
    fail: function (err) {
      var code = err && (err.errNo || err.errorCode);
      var msg = String((err && err.errMsg) || '');
      if (code === 10502 || /cancel/i.test(msg)) onTip('分享给好友后即可生效');
      else if (code === 10301 || code === 21111) onLegacyFallback();
      else if (code === 10103) onTip('网络不太稳定，请稍后重试');
      else if (code === 21102) onTip('请再轻点一次分享按钮');
      else onTip('暂时未能拉起分享，请稍后重试');
    }
  });
}
```

#### 用 `query` 实现带状态的自定义分享玩法

在纯离线、无后端的互动空间作品里，`query` 不只是来源标记，更是**跟随转发卡片传递的轻量状态通道**——既支持单向传卡（A → B），也支持结果回传（A → B → A），可实现多种轻量好友互动玩法：

| 玩法模式 | `query` 携带内容示例 | 好友点开后的典型效果 |
| :--- | :--- | :--- |
| **同种子挑战 / 战绩踢馆** | 关卡或模式 ID + 随机种子 + 目标成绩 | 复现与发起方完全一致的开局或地图，挑战打破对方纪录，并可把新战绩再发回去 |
| **双人接力测试题** | 题套或玩法 ID + A 的选择编码（回传时附带 B 的编码） | B 点开进入专属答题或接力流程，完成后生成新卡片回传给 A，双方均可查看对比结果 |
| **轻量创作 / 关卡互传** | 压缩后的谜题、图案或参数短码 | 好友直接试玩、解密或查看发起方创作的内容 |
| **指定状态直达** | 章节、主题或入口标识 | 点开卡片直接切入对应场景，无需从首页层层寻找 |

设计这类带参分享玩法时，务必守住 4 条边界：

1. **纯 ASCII 紧凑编码与容错回退**：题库、关卡模板、预设选项等固定内容全放本地代码，`query` 只传短键名、版本号、短 ID 与紧凑字符/数字编码（可附短校验位），严禁塞入大段中文文本或原始 JSON；参数缺失、损坏或校验不通过时安全回退默认首页，不能白屏或报错。
2. **明确平台能力边界**：无云端存储故不做跨多人汇总榜单，玩法聚焦 1v1 传卡与互传回执；外层转发卡片默认沿用作品自身的名称与图标，对方信息与专属挑战须在**好友点开后的首屏**立刻呈现。
3. **`onShow` 去重防宿主重放**：冷启动（`getLaunchOptionsSync`）与热切新卡片（`onShow`）都要承接，但须记录当前已消费的 `query` 签名——忽略锁屏切回、紧跟冷启动或从分享面板/达人主页返回时宿主重放的旧 `query`，防止误重置玩家当前进度。
4. **动态被动分享与低版本退路**：`tt.onShareAppMessage` 应按用户当前所在页面动态构造最优 `query`；遇到不支持分享的老版本抖音，除按第 2 节弹出自绘提示外，可按题材提供同屏当面接力或直接跳过等体验退路。

---

## 4. 常见排查与真机验收提醒

| 现象 / 错误码 | 常见原因 | 处理方式 |
| :--- | :--- | :--- |
| `tt.canIUse` 始终不生效 | 误传对象 `{ schema: '...' }` | 改为直接传字符串，如 `tt.canIUse('showFavoriteGuide')`，返回值直接为布尔值 |
| 收藏报 `21000` | 从 Feed 启动时传了 `type: 'tip'`，或收藏功能不可用 | 默认改传 `type: 'bar', position: 'bottom'`；仍报 `21000` 时走低版本/不可用降级放行 |
| 分享报 `21102` | `tt.shareAppMessage` 放在了 `setTimeout` / `await` 之后 | 移回用户点击事件同步调用栈内直接触发 |
| 分享报 `20000` | 传了 `channel: 'video'` 或 `channel: 'picture'` | 删除 `channel` 参数，使用默认转发面板 |
| 取消分享却误解锁 | 未识别 `fail` 中的 `10502` 取消错误码 | 在 `fail` 回调中拦截 `10502` / `cancel`，不得触发解锁 |
| 从分享面板或主页返回后被重置回旧卡片 | 宿主在 `onShow` 中重放了启动时的旧 `query` | 对已处理的 `query` 签名去重，忽略系统面板返回或紧跟冷启动的同签名重放 |
| 关注报 `21102` | 作品草稿尚未绑定达人抖音号 | 识别为未绑号测试态，避免阻塞本地或草稿验收 |
| 作者本人自测关注一直返回 `hasFollowed: false` | 抖音不允许账号关注自己，接口不会报错但状态固定为 `false` | 验收关注功能请使用其他抖音账号扫码测试 |
| 老版本抖音点击无反应或报 `10301` | 客户端基础库低于 `4.42.0.0` | 按第 2 节落实 `canUseApi` + `isDouyinHost` 探测与自绘低版本弹窗降级 |

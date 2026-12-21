---
name: "interactive-space"
description: >-
  抖音互动空间（Interactive Space）创作、改造、合规校验与一键上传发布全流程技能。
  支持从零生成或升级零联网离线 H5 互动作品（单文件 index.html 或 .zip，支持接入 tt.* 平台 AI 对话/生图/生视频，以及收藏/关注/分享/启动参数/媒体/白名单网络等开放能力与低版本兼容设计）、使用内置 h5-validator 做离线扫描、自动分析包体并生成 300×300 图标，以及通过 interative_content_mcp 一键上传、创建、更新和提审作品。
  当用户安装完成本 Skill、询问“怎么开始 / 能做什么 / 怎么用”、要求制作或改造互动空间 / 离线 H5 作品、接入收藏/关注/分享等 tt.* 开放能力及低版本兼容、或者要求上传/发布/更新/提审互动空间作品时触发。
---

# 抖音互动空间全流程技能（创作 · 校验 · 发布）

将抖音互动空间的**离线 H5 创作/改写、合规自检打包、MCP 上传与提审**整合一体的创作全流程技能

## 1. 首次安装与新手引导（优先响应）

只要命中以下任意场景，**先读取并按 [references/onboarding.md](references/onboarding.md) 执行**：

- 用户刚刚安装完本 Skill（或安装口令来到最终回执环节）
- 用户问“这个 skill 能做什么 / 怎么开始 / 装好了下一步干嘛 / 帮我看看现在能做啥”
- 用户想使用互动空间，但只说了一句模糊需求、还不确定从零做还是发已有包

核心原则：**不要只丢一串文件安装路径和哈希**；安装或初次对话时直接给出“清晰的能力菜单 + 3 个可复制开局示例 + 轻量环境自检（工作区/Node/MCP 就绪情况）”，引导用户选一条路立刻开工。

---

## 2. 按任务阶段路由（按需读取对应参考）

根据用户当前所处环节读取对应文档，不要一次把无关阶段文档全塞入上下文：

| 用户当前阶段 / 诉求 | 下一步动作与必读文档 |
| :--- | :--- |
| 安装完成后的迎新引导 / 问怎么开始 | 读 [references/onboarding.md](references/onboarding.md)，做工作区与 MCP 轻量预检并输出创作者起步卡片 |
| **创作或改写阶段**：从零生成互动 H5、把已有网页/Three.js 项目改造成互动空间离线包、补全移动端与 Web 端双端操作/自绘弹层 | 读 [references/creation.md](references/creation.md)，按 Step 1~5 开发与打包 |
| **平台开放能力 · AI 生成**：作品需要调用 `tt.callAIChatCompletion`、`tt.callAIGenerateImage`、`tt.callAIGenerateVideo` | **除 `creation.md` 外必须同步读取** [references/tt-ai-apis.md](references/tt-ai-apis.md)，缺失模型 ID 时先按模板追问，严禁臆造默认模型 |
| **平台开放能力 · 社交 / 环境 / 媒体 / 网络**：作品需要接入收藏、关注、分享（含通过 `query` 实现同种子挑战、双人接力测试题、关卡互传等带参分享玩法）、启动参数、系统信息、媒体选择/录制或白名单网络通信 | **必须同步读取** [references/tt-open-apis-guide.md](references/tt-open-apis-guide.md)（落实强制低版本兼容设计与 Canvas 自绘提示），按需查阅 [references/tt-open-apis-reference.md](references/tt-open-apis-reference.md) 核对完整入参、返回值与错误码 |
| **离线包合规校验**：检查目录或 `.zip` 是否满足上传标准 | 必须执行 `node "<SKILL_DIR>/scripts/h5-validator" --required index.html --max-size 8388608 <产物目录或zip>`，详见 [references/creation.md](references/creation.md#step-4自动化扫描) |
| **上传 / 创建 / 更新 / 查状态 / 提审** | 读 [references/publish.md](references/publish.md) 与 [references/api.md](references/api.md)，按 Step 1~6 顺序执行 |
| **全流程“做好并发布上去”** | 先按 `creation.md` + `h5-validator` 做好并校验 `.zip` 与 `300×300` 图标，再携带已知名称/描述/方向直接衔接 `publish.md`，不重复向用户追问已确定的信息 |

发布流程收尾时，按 [发布回执](references/publish.md#step-6询问是否提交审核与返回体验入口) 回查本次版本，向用户返回体验二维码和平台链接，并说明实际审核状态。

### 浏览器打开方式

需要打开网页时，只使用操作系统的外部浏览器。授权、报名、作品管理和本地预览都适用。禁止调用 Agent 或 IDE 的内置浏览器及嵌入式网页面板。环境无法打开外部浏览器时，给出可复制的地址，请用户在外部浏览器打开。

### 排除场景（通常不调用本 Skill）

- 纯企业官网、内容资讯站、普通营销落地页
- 依赖自建后端接口、实时联网、多人联机的 Web 应用
- 原生 iOS、Android、桌面端应用

---

## 3. 创作与发布共用红线

无论处于开发、改造还是提审前检查阶段，都必须同时守住以下平台红线；冲突时按优先级：**平台红线 > 本 Skill 规范 > 用户明确需求 > 默认实现**：

1. **纯离线与打包铁律**：只能产出单个 `index.html` 或解压根直接可见 `index.html` 的 `.zip`（总大小 `<= 8MB`，文件/目录名仅用英文/数字/下划线或连字符，如 `spring_garden_match.zip`）；零 CDN / 外部图片字体 / `fetch` / `XMLHttpRequest` / `WebSocket` / `SSE` / `<iframe>` / `window.open` / `location.href` 跳转（使用 Vite 等打包工具时，须禁用 `modulePreload` 并改输出经典外置 `<script defer src="...">`，避免残留 `fetch()` polyfill 与 `type="module"`）。仅当业务明确具备平台白名单域名时，方可通过 `tt.request` / `tt.connectSocket` 通信，严禁手写浏览器原生网络请求。
2. **平台审核文字与标题一致性（极高频拒审点）**：
   - **全文禁用“游戏”二字**：作品名、页面标题、按钮、提示语、结算文案与发布简介中一律改用“互动”“挑战”“体验”“关卡”“内容”等中性表达。
   - **纯简体中文**：互动空间过审要求作品内与发布元信息不得出现复杂英文和其他外文（如日文假名、`VS`、`HITS`、`STAGE` 等），面向用户的 UI、装饰招牌与图标文案应统一使用简体中文。
   - **标题三处严格一致**：HTML `<title>`、主界面显式标题，以及发布时提交的互动空间 `name` 必须严格保持一致。
3. **双端体验与代码安全**：只选一种目标方向（未指定默认竖屏），无横向或异常滚动条；兼顾移动端触控与 Web 端鼠标/键盘体验并处理安全区；全部提示/确认/输入/暂停/结算改用自绘弹层，禁止 `alert`/`confirm`/`prompt`/`print`；严禁 `eval`/`new Function`/字符串 `setTimeout` 与 `Service Worker`（满足 CSP 及沙箱隔离要求），避开 `innerHTML`/`outerHTML`/`document.write` 与 `onXXX=` 内联事件。
4. **内容安全与开放能力合规红线**：拒绝涉政、涉恐、涉暴、赌博、欺诈、低俗色情、邪教、未授权 IP/商标/肖像/音乐、强制或欺骗诱导分享关注下载、广告二维码导流等一切违规内容；合规的收藏、关注、分享引导必须由用户自愿触发且保留退出路径，严禁强迫拦截。
5. **交互与执行门禁**：
   - 使用平台 AI（`tt.callAI*`）而缺 `model` / Endpoint 时，先暂停并引导至火山方舟挑选后填入，不得使用占位符或臆造默认值。
   - 使用收藏、关注、分享、启动参数、媒体或白名单网络等 `tt.*` 开放能力时，**必须完成低版本抖音兼容设计**（`typeof` + `tt.canIUse` 探测、错误码兜底与自绘降级提示），严禁裸调或在低版本下卡死用户。
   - `.zip` 产成后必须用内置 `scripts/h5-validator` 扫过零 block 错误才算可交付。
   - 发布前必须核验 `interative_content_mcp` 可用，且创建/更新（`modify_game_app`）和提审（`submit_audit_game_app`）前均须经过用户明确确认，按要求给出清晰选项与输入方式说明。

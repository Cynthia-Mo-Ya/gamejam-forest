# 互动空间上传、创建与提审指南

实现互动空间从本地 `.zip` 包和图标到上传、创建/更新及提审的完整流程。核心理念：**尽量减少用户输入**，优先沿用前一步创作或工作区中已确认的文件、标题与屏幕方向，自动完成校验与分析后交用户确认。

详细 MCP 工具参数见 [api.md](api.md)。

---

## 交互原则

每次向用户提问或需要用户输入时，必须明确告知用户**具体在哪里输入、怎么输入**（适配 Trae、Cursor、Codex、Antigravity 等不同 IDE）：

- 当提供多个选项时，给出清晰编号列表，自然引导用户按编号或对应文字回复即可，不必生硬堆砌括号提示
- 需要路径、ID 等具体内容时，明确说“请直接输入 xxx”或“请将路径粘贴到输入框”
- 既有预设选项又允许自定义输入时，同时给出编号选项与自定义修改示例
- 避免模糊的开放式提问，每个问题给出明确的回复方式

---

## MCP 服务器信息

- **名称**：`interative_content_mcp`
- **地址**：`https://vcreate.douyin.com/mgplatform/api/apps/interact_content/mcp`
- **传输协议**：Streamable HTTP
- **鉴权**：OAuth 2.1，由当前 Agent 发起，授权页面只在系统外部浏览器打开。

---

## 执行流程

> ⚠️ **严格顺序执行**：必须从 Step 1 开始逐步推进。Step 1 为阻塞性前置检查，未通过前禁止执行任何写操作。

### Step 1：安装并验证发布 MCP

首次发布前，必须为**当前 Agent** 配置 `interative_content_mcp`，确认授权和工具可用后才进入 Step 2。业务接口通过 MCP 调用，文件上传按 Step 4 使用 MCP 返回的一次性凭证。

#### 1.1 检查配置和工具

1. 检查当前 Agent 是否已配置 `interative_content_mcp`（地址 `https://vcreate.douyin.com/mgplatform/api/apps/interact_content/mcp`，协议 Streamable HTTP）。
2. 检查当前会话能否调用 `get_upload_token`、`modify_game_app`、`submit_audit_game_app`、`query_game_app_list`。四个工具齐全时，执行只读检查：
   `query_game_app_list({"biz_id": 3, "biz_platform_type": 1, "page_num": 1, "page_size": 1})`
   返回正常后进入 Step 2。
3. 缺少配置或工具时执行 1.2；遇到登录或授权错误时，引导用户完成当前 Agent 发起的 OAuth 授权，接着按 1.3 复查。

#### 1.2 由 AI 为当前 Agent 安装 MCP

优先使用当前 Agent 的原生 MCP 安装方式。Codex 可使用：

```bash
codex mcp get interative_content_mcp
codex mcp add interative_content_mcp --url https://vcreate.douyin.com/mgplatform/api/apps/interact_content/mcp
```

其他 Agent 按其当前版本的官方方式添加 Streamable HTTP 服务。正确配置直接复用；发现同名配置指向其他地址时，说明冲突，确认后再修正。只有当前 Agent 的 MCP 配置属于本步骤修改范围。

若 Codex 提示需要 OAuth，可通过终端的 `codex mcp login interative_content_mcp` 发起授权。其他 Agent 选择使用系统外部浏览器的原生授权方式。如果原生入口只会打开内置浏览器，改用能取得授权链接的方式，并请用户复制链接到外部浏览器完成授权。没有可用链接时暂停并说明情况。

#### 1.3 安装后复查与失败提示

重新连接 MCP，并按 1.1 检查工具与只读调用。需要重启 Agent 或开启新会话才能加载配置时，明确告知用户操作步骤。

如果自动安装失败，或配置已写入但重新连接后工具仍不可用，说明当前错误并暂停发布，提示用户把下面整段话粘贴到能管理**当前 Agent** 配置的 AI 对话中让其处理：

> 请帮我安装或修复互动空间发布 MCP `interative_content_mcp`。它使用 Streamable HTTP，地址是 https://vcreate.douyin.com/mgplatform/api/apps/interact_content/mcp 。请只修改当前 Agent 的 MCP 配置。安装后重新连接并确认互动空间发布工具已加载。如果需要我完成 OAuth 授权或开启新会话，请告诉我具体怎么操作。

用户完成安装或授权后，再按 1.1 复查。

---

### Step 2：查询已有作品（权限校验 + 数量检查）

调用 `query_game_app_list`：

```json
{
  "biz_id": 3,
  "biz_platform_type": 1,
  "page_num": 1,
  "page_size": 20
}
```

**根据返回结果判断：**

- **a) 调用成功** → 记录 `MaxCount / max_num` 与当前作品列表，继续 Step 3。
- **b) 返回权限错误** → 说明尚未报名。先检查错误信息中是否包含 `http://` 或 `https://` 报名链接；若没有，使用默认报名链接：`https://bytedance.larkoffice.com/share/base/form/shrcnEyRfMORxiHJj2BReaBF0Ys`。提示用户：
  > ⚠️ 你还没有互动空间的权限，请先前往报名页面完成报名：
  > [互动空间报名页](对应报名链接)
  > 报名审核通过后再执行后续步骤。
- **c) 作品数量已达上限** → 提示用户选择：
  > ⚠️ 你的互动空间数量已达上限（<当前数量>/<上限>），无法新建。你可以选择：
  > 1. **修改已有作品** — 在现有互动空间上更新内容
  > 2. **删除旧作品** — 删除一个旧的后再新建
  > 请提供要操作的 AppID，或回复"帮我查"查看你的作品列表。
  - 若回复“帮我查”，以表格展示（AppID / 名称 / 状态 / 更新时间）。选定修改则在 Step 5 设 `action: 2` 并传入 `app_id`；选定删除则提示到管理后台手动删除后回来告知并重查。

仅当用户明确要更换已有作品的内容，并按 AppID 查到该作品处于 `2`（审核中）时，提示用户可前往[互动空间作品管理](https://vcreate.douyin.com/console/interaction/)，找到该作品并点击「撤回」。

---

### Step 3：收集与校验发布资料（防拒审核对）

发布互动空间需要两样文件：**离线 `.zip` 包**（需先过内置 `h5-validator`）和 **图标文件（`300×300`，JPG/PNG）**。

#### 3.1 发现与补全素材

1. 若前面制作阶段已产包并验证过 `.zip` 与图标，直接沿用，不再重复询问或重查。
2. 否则先检查对话上下文，再在当前工作区搜索：`*.zip` 与 `.png/.jpg/.jpeg`；找到候选时列出请用户确认；若只有 `.zip` 缺 `300×300` 图标，可在用户同意或有实机画面时为其生成/裁剪，并展示给用户核对。

#### 3.2 分析包体并执行过审一致性复核

拿到 `.zip` 后检查包结构（`unzip -l` 确认根目录直接有 `index.html`），并从 `<title>`、主画面文案、工作区说明提取或推断：

1. **名称**：优先取 `<title>` 与主菜单标题（建议简洁中文）。
2. **描述**：结合核心文件在 50 字内概括玩法/互动体验。
3. **屏幕方向**：从页面布局 / viewport / CSS 推断竖屏（`1`）或横屏（`2`）。
4. **过审前置核对**（如发现不符合，建议先回 [creation.md](creation.md) 清理并重打包再上传）：
   - 名称、描述、页面 `<title>`、UI 文案中**不能包含“游戏”字样**
   - 页面内与发布元信息**均为纯简体中文**，无复杂英文及其他外文混合
   - 页面 `<title>` 与主标题应和拟发布的 `name` **完全一致**

展示分析结果并请用户确认：

> 我分析了你的 zip 包，以下是建议的发布信息：
>
> - 包文件：`<zip文件名>`（<文件大小>）
> - 包结构：`<主要文件列表>`
> - 名称：`<推断的名称>`
> - 描述：`<生成的描述>`
> - 图标：`<图标文件名>`（300×300）
> - 体验方式：`<竖屏/横屏>`
> - 产物来源：`<当前AI工具名称>`（最多 20 字；无法确定可留空）
>
> 是否需要修改？
> - 确认无误 → 回复“确认”
> - 需要修改 → 直接输入修改内容，如“名称改成 xxx”、“描述改成 xxx”或“改成横屏”

---

### Step 4：执行上传

> **上传凭证只通过 MCP 工具 `get_upload_token` 自动获取，禁止让用户去网页或后台找 token，禁止打开浏览器获取凭证。每个 `upload_token` 一次性使用，上传 zip 和图标需分别调用一次 `get_upload_token`。**

1. **上传 zip 包**：调用 `get_upload_token` → 执行：
   ```bash
   curl -X POST '<upload_url>' \
     -H 'Authorization: UploadToken <upload_token>' \
     -F 'file=@<zip文件路径>'
   ```
   提取返回 JSON 的 `data.uri` 作为 `package_uri`。
2. **上传图标**：再次调用 `get_upload_token` → 用同格式 `curl` 上传图标文件，提取 `data.uri` 作为 `icon_uri`。

---

### Step 5：创建 / 更新互动空间

调用 MCP 工具 `modify_game_app`：

```json
{
  "action": 1,
  "biz_id": 3,
  "biz_platform_type": 1,
  "name": "<确认后的名称>",
  "desc": "<确认后的描述>",
  "icon_uri": "<Step 4 上传的图标 URI>",
  "screen_direction": 1,
  "package_uri": "<Step 4 上传的 zip URI>",
  "package_type": 1,
  "package_desc": "<确认后的产物来源>"
}
```

- 新建 `action = 1`；更新 `action = 2` 并附带 `app_id`。
- 提取返回的 `AppID`。

---

### Step 6：询问是否提交审核与返回体验入口

创建/更新成功后询问用户：

> 互动空间作品已成功保存，AppID 为 `<app_id>`。
>
> 是否需要立即提交审核？
> 1. 提审 — 立即提交，进入审核流程
> 2. 不用 — 保持草稿状态，后续可手动提审

- 选择 **1（提审）** → 调用 `submit_audit_game_app({"biz_id": 3, "biz_platform_type": 1, "app_id": "<AppID>"})`。成功后回查实际状态。只有查到状态 `4`，且线上包匹配本次上传时，才可称本次版本已上线。
- 选择 **2（不用）** → 结束写入步骤并回查实际状态。新建且未提审的版本标注为草稿，更新已有作品时报告本次版本的状态。

**回查并输出回执**

1. 调用 `query_game_app_list({"biz_id": 3, "biz_platform_type": 1, "app_id": "<AppID>", "page_num": 1, "page_size": 1})`。核对 `GameApp.AppID`，再从 `GameAppPackageMap` 中选择 `PackageURI` 与 Step 4 本次上传结果相同的包。已上线且匹配时用 `3`（线上），其余情况优先用 `1`（最新体验包），其次用响应已返回的 `2`（审核包）。标明所选版本，不能用旧上线包的二维码替代。
2. **体验二维码**。`QRCodeURL` 是官方图片时直接展示，若为 `data:image/png;base64` 则解码为本地 PNG 再展示。只有 `Schema` 时，按平台扫码测试的方式用内置脚本在本地编码。将官方返回的完整 `Schema` 保存到临时文本文件，用标准输入传入，返回生成的图片。若首选通道没有扫码字段，可用 `PackageURI` 同样匹配的其他通道，并注明体验版本。宿主无法内嵌时，提供二维码图片链接或本地文件路径。查询暂缺本次包或扫码字段时，可稍候回查一次；仍缺失或本地编码失败时，说明原因并请用户在平台找到该 AppID，点击「扫码测试」。包下载地址和平台首页不能用来生成体验码。

   ```bash
   node "<SKILL_DIR>/scripts/experience-qr.cjs" "<输出目录>/experience-qr.gif" < "<临时文件>/schema.txt"
   ```

3. **平台链接**。返回 [抖音虚拟创作平台 · 互动空间作品管理](https://vcreate.douyin.com/console/interaction/) 及 AppID，方便用户定位作品。需要打开页面时使用外部浏览器。

| 项目 | 内容 |
| :--- | :--- |
| 作品包 | `<zip文件名>` → `package_uri` |
| 图标 | `<icon文件名>` → `icon_uri` |
| AppID | `<app_id>` |
| 名称 | `<name>` |
| 描述 | `<desc>` |
| 屏幕方向 | 竖屏 / 横屏 |
| 当前状态 | `<实际状态及对应版本>` |
| 体验二维码 | `<二维码图片或图片文件链接，注明体验／审核／线上版本>` |
| 平台链接 | [互动空间作品管理](https://vcreate.douyin.com/console/interaction/) |

若回查未确认状态或二维码，逐项说明尚未取得的信息，仍返回平台链接及 AppID。审核中时提示等待审核结果，未提审时提示可后续提审。

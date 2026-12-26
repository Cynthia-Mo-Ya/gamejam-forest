# 抖音版 · 一腚要发柴

这个目录维护横屏单人版。普通版不读取这里的任何文件。抖音版构建读取上一级项目当前工作区的源码、场景、素材和依赖，包括尚未提交的改动。请将本目录保留在仓库内。

## 构建和验证

在仓库根目录安装一次依赖（已有 `node_modules` 可跳过），需要 Node.js 22.18+、npm 和 Python 3。

```sh
npm ci
npm --prefix 抖音版 run build
npm --prefix 抖音版 run validate
npm --prefix 抖音版 run test:browser
```

构建成功会更新本目录内的 [离线预览](TimberValley.html)、[作品包](TimberValley.zip) 和 [图标](icon.png)。ZIP 仅包含根目录的 `index.html`。开发和测试的中间文件在本目录的 `.work/` 中，历史发布记录见 [发布资料](发布资料.md)。

| 在仓库根目录运行 | 检查范围 |
| --- | --- |
| `npm --prefix 抖音版 run test:release` | 依次构建、按项目上限扫描、运行 Chrome 横屏测试 |
| `npm --prefix 抖音版 run validate -- --strict` | 按本地 interactive-space 技能默认的 8 MiB 上限复扫 |
| `npm --prefix 抖音版 run test:ios -- --full` | 用 Xcode 新建临时 iOS 模拟器，验证完整开场和进入林场 |
| `npm --prefix 抖音版 run bench:startup -- --mobile --rounds 3` | Chrome 手机横屏首开与刷新，报告在 `.work/browser/` |

校验器位于本目录的 `.agents/skills/interactive-space/`。默认按项目约定的 50,000,000 字节检查 HTML 和 ZIP，并分别扫描临时目录和压缩包。报告在 `.work/reports/`，严格模式报告在 `.work/strict/`。当前完整包超过 8 MiB，项目校验通过不代表平台允许上传。

## 维护

[平台入口](src/entry.ts)把弹窗、返回标题、重新开局和单局清理交给[共用启动流程](../play/main.ts)。横屏容器使用单线程模拟，游戏规则、Rapier、角色制作、渲染和单人存档与网页共用。多人大厅和服务器连接没有打入抖音包。

- 容器 DOM 兼容性改 [compat.ts](src/compat.ts) 和 [space.css](src/space.css)。生命周期清理见 [session.ts](../play/runtime/session.ts)。
- 构建从 [run.py](run.py) 调用根目录的 [package.py](../tools/package.py)，通过 `--douyin` 选择平台入口与[页面打包](src/package_space.py)。构建成功后才更新本目录的预览和 ZIP。
- 修改玩法时直接编辑 [packages](../packages/) 下的共享模块。修改网页专属能力时保持在 [web-platform.js](../play/runtime/web-platform.ts)。后续适配平台联机时可从入口注入平台连接方式，复用输入协议和房间规则。
- 同时改到共用启动、UI 或渲染时，分别运行根目录和抖音版的发布回归，检查连续重开、存储受限、触控与画面恢复。

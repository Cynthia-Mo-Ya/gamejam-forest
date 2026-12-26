# 抖音版 · 一腚要发柴

这个目录维护横屏单人版。普通版不读取这里的任何文件。抖音版构建读取上一级项目当前工作区的源码、场景、素材和依赖，包括尚未提交的改动。请将本目录保留在仓库内。

## 构建和验证

在仓库根目录安装一次依赖（已有 `node_modules` 可跳过），需要 Node.js 22.18+、Python 3、Git 和支持符号链接的文件系统。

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

[抖音版入口](src/tools/douyin/entry.js)通过 `platform` 把引擎选择、弹窗、返回标题、重新开局和单局清理交给[共用启动流程](../play/main.js)。启动、游戏循环、场景销毁和单人自动保存直接复用共享实现。改动其余适配时，补丁和 `src/` 内的导入路径按[主项目目录](../ARCHITECTURE.md)组织。

- 新增文件放在 `src/` 下，路径对应主项目目录。入口、样式、兼容代码、图标原图和页面处理在 `src/tools/douyin/`，弹窗和单局资源清理在 `src/play/`。
- 共享文件上的差异保存在 `patches/`。构建只对临时副本应用 `play.patch` 和 `build.patch`。iOS 测试和启动基准分别只使用 `ios.patch` 和 `startup.patch`。
- 更新主项目后重新构建即可。若主项目改到了相同代码，构建会停止并标出冲突文件，保留上一次的成品。

要改共享文件的抖音版逻辑，进入本目录，在副本中编辑。下面以 `play` 为例，也可以换成 `build`、`ios` 或 `startup`。

```sh
cd 抖音版
python3 edit.py play
# 修改 .work/edit-play/b/play/ 下的对应源码
python3 edit.py play --save
npm run build
```

若出现冲突，参照 `.rej` 把仍需保留的逻辑合进同名源码，处理完删除对应的 `.rej`，再执行保存。保存会核对主项目和原补丁是否变化，验证新补丁后才替换。构建读取已保存的补丁。编辑期间请保留 `.work/edit-play/`。

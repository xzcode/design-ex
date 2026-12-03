# EX Design 0.16.0-rc.3 — 公开测试候选版

**仅用于发布准备，尚未公开发布。** 公开测试版须获得明确发布授权，并完成剩余验收审查。
源代码固定为 [6a6592d](https://github.com/xzcode/ex-design/commit/6a6592d1284b33230646104f63082c867db7d46b)。
当前不是 1.0 正式稳定版。

## 功能范围

EX Design 是本地优先的设计与图像编辑软件，支持可编辑矢量和像素图层、路径与图形、文字、填充与描边、组件和变量、自动布局、原型预览、图像调整、蒙版和修图功能。包括游戏精灵图及图集导出、外部格式显式转换、带审查授权的 JSON 自动化及声明式插件、可选的版本提交式协作服务，以及支持 IndexedDB 本地项目库和离线缓存的独立 Web 版。

统一采用 EX Design 名称及中央批准的 EX Brand V2.4 图标。RC3 修正 PWA 图片尺寸、Windows 安装升级标识及版本顺序，并增加 Linux 旧包替换关系。EXDESIGN Schema 11、应用标识、本地存储键和协议标记保持兼容。

## 发布文件规划

| 文件 | 适用平台 |
|---|---|
| ex-design-0.16.0-rc.3-windows-x64.msi | Windows x64 MSI |
| ex-design-0.16.0-rc.3-windows-x64-setup.exe | Windows x64 NSIS 安装包 |
| ex-design-0.16.0-rc.3-linux-x64.deb | Debian / Ubuntu 系 Linux x64 |
| ex-design-0.16.0-rc.3-linux-x64.AppImage | Linux x64 AppImage |
| ex-design-0.16.0-rc.3-macos-arm64.dmg | Apple Silicon |
| ex-design-0.16.0-rc.3-macos-x64.dmg | Intel Mac |
| ex-design-0.16.0-rc.3-web.zip | 静态 Web 版 |
| ex-design-0.16.0-rc.3-collaboration.zip | 可选 Node.js 24 协作服务 |

以上是待交付文件命名规划，不表示已存在 GitHub Release。只有两个固定源码 CI 全部通过，且安装包真实字节与原始校验清单一致，才生成 `SHA256SUMS` 及发布清单。

## 安装及数据保护

请先备份重要 EXDESIGN 文件。Windows 更名前的 Design EX RC1 MSI 属于不同安装系列，需要明确卸载旧预览后再安装 EX Design。RC2 至 RC3 使用固定的 EX Design MSI 升级标识；已安装 MSI 时优先继续使用 MSI，暂不声称 NSIS 与 MSI 之间的跨安装器升级兼容。RC3 MSI 内部 ProductVersion 为 0.16.1。

Linux DEB 增加旧 design-ex 包替换关系。macOS 按芯片架构选择 DMG，明确替换原应用，保留应用数据目录。全新安装、启动与原地升级分别验收。

Web 版部署在专用 HTTPS 域名根目录，按 Web 产品规范配置 CSP、MIME 和缓存。协作服务使用 Node.js 24 与私有数据目录；远程连接须通过可信 HTTPS 反向代理。浏览器存储和自动恢复不是永久备份，请下载重要作品。

## 测试版限制

原生安装包签名、macOS 公证、完整原生依赖许可审查及真实设备交互和 GPU 性能仍属于发布审查门槛。SHA-256 不是数字签名。本版本不宣称完全替代 Photoshop 或 Figma、无限制 PSD/PDF 往返、CMYK 编辑、实时 CRDT 或 MCP 直接控制运行中的编辑器。Phaser 以外的游戏引擎导入仍需实际引擎验收。

验收：[完整功能与浏览器 CI](https://github.com/xzcode/ex-design/actions/runs/47085574072)，
[桌面构建与升级 CI](https://github.com/xzcode/ex-design/actions/runs/47085573930)。
实际状态及产物由发布准备流程核验记录。

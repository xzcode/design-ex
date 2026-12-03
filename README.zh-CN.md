# EX Design

原 Design EX 已统一更名为 EX Design，正式仓库为 [xzcode/ex-design](https://github.com/xzcode/ex-design)。既有 EXDESIGN 文档保持兼容。

<img src="assets/ex-brand/icon.png" width="80" height="80" alt="EX Design logo" />

**本地优先的图形与 UI 设计软件。**

[English](README.md) · 简体中文

EX Design 使用 Vue、TypeScript、Rust、Tauri 和 Skia CanvasKit 开发。M1 在
共用的文档、命令和渲染基础上加入日常矢量排版与组织能力，核心编辑无需账号、服务端
或运行时 CDN。

> **M15 发布候选版 · 0.16.0-rc.3。** 详见 [M15 验收记录](docs/milestones/M15_ACCEPTANCE.md) 与[正式发布门槛](docs/specifications/RELEASE_GATES.md)。尚非正式稳定版。
> [M14](docs/milestones/M14_ACCEPTANCE.md) 及[Web 产品规范](docs/specifications/WEB_PRODUCT.md)保留历史证据。
> [M13](docs/milestones/M13_ACCEPTANCE.md) 及[协作规范](docs/specifications/COLLABORATION.md)保留历史证据。
> [M12](docs/milestones/M12_ACCEPTANCE.md) 及[自动化规范](docs/specifications/AUTOMATION.md)保留历史证据。
> [M11](docs/milestones/M11_ACCEPTANCE.md) 及[游戏资源规范](docs/specifications/GAME_ASSETS.md)保留历史证据。
> [M10](docs/milestones/M10_ACCEPTANCE.md) 及[格式能力矩阵](docs/specifications/INTERCHANGE.md)保留历史证据。
> [M9](docs/milestones/M9_ACCEPTANCE.md)、[M8](docs/milestones/M8_ACCEPTANCE.md) 保留历史验收证据。
> [M7](docs/milestones/M7_ACCEPTANCE.md)、[M6](docs/milestones/M6_ACCEPTANCE.md)、[M5](docs/milestones/M5_ACCEPTANCE.md)、[M4](docs/milestones/M4_ACCEPTANCE.md)、[M3](docs/milestones/M3_ACCEPTANCE.md)、
> [M2](docs/milestones/M2_ACCEPTANCE.md)、[M1](docs/milestones/M1_ACCEPTANCE.md)
> 与 [M0](docs/milestones/M0_ACCEPTANCE.md) 保留历史证据。

## M15 新增能力

- 普通矢量图形的保守快速绘制路径与几何计算优化，复杂混合仍使用原路径。
- 大文档图层列表按视口渲染，保留选择、搜索、重命名、拖动及撤销能力。
- 撤销至已保存状态后清除旧恢复草稿，改进文件替换可靠性与弹窗键盘焦点。
- 版本与资源完整性审查、运行时许可清单、安装包校验和，以及 Firefox/WebKit 兼容性 CI。

具体性能实测与未完成的发布门槛见[M15 验收记录](docs/milestones/M15_ACCEPTANCE.md)。

## M14 新增能力

- 独立浏览器产品：项目库、带版本校验的 IndexedDB 原子保存、独立恢复草稿、EXDESIGN 导入及下载。
- PWA 安装清单、版本化离线资源、浏览器存储用量与持久存储权限控制，支持断网刷新、编辑与保存。
- 复用已有设计编辑器、Schema 11、可选协作及 13 种界面语言；本地编辑无需账号或必需的服务端。

运行 `pnpm web:build` 和 `pnpm web:serve`（本地端口 1424）。独立静态部署目录为
`apps/web/dist/`，部署在专用 HTTPS 域名根目录。详见[部署及支持边界](docs/specifications/WEB_PRODUCT.md)。
浏览器存储不是永久备份，重要文档请下载保存。

## M13 新增能力

- 可选的自部署协作服务及桌面共享文档工作台。
- 所有者、编辑者、查看者权限，独立成员密钥、访问撤销、不可变版本历史。
- 版本冲突检测、普通独立图层修改的三方合并、本地副本保护、历史版本下载。
- 核心编辑仍支持完全离线；共享提交与本地文件保存相互独立。

详见[部署与能力限制](docs/specifications/COLLABORATION.md)。
当前为版本提交式协作，不是实时 CRDT 编辑或托管云服务。

## M12 新增能力

- 本地自动化工作台：导入 JSON 命令计划，预演实际设计与变更范围，
  独立授权后一次性应用，可撤销重做。
- 安装、管理和复用声明式插件清单，不运行任意第三方脚本。
- 本地 stdio MCP Server：返回可直接导入的命令计划或插件 JSON，
  详见[接入说明](docs/specifications/AUTOMATION.md#mcp-connection-source-checkout)。
- 可显式复制当前可见页面上下文用于外部 AI 客户端；不会自动联网或上传。
- 保留 Schema 11 和既有文档功能。

MCP 当前是命令计划准备服务，尚不直接控制运行中的桌面应用；
用户在编辑器内预演与授权。源码方式启动服务需要 Node.js，
不内置第三方模型 API 或任意脚本运行环境。

## M11 新增能力

- 游戏资源工作台：选取可编辑设计对象，登记命名精灵、等分网格切片、设置裁剪区域与九宫格边界，预览拉伸结果。
- 确定性纹理图集打包、透明边裁剪、间隔、边缘扩展、像素去重及通用模式旋转；支持 1×/2×/3× PNG 图集、清单及可选独立图片 ZIP 导出。
- 帧动画排序、帧率、循环播放与定位预览；可编辑的按钮、血条及背包网格预设。
- Phaser 图集和动画 JSON、Godot 4 资源、Unity 运行时导入助手、Cocos plist、Unreal Paper2D 描述文件。已独立验证 Phaser 3.90 实际加载及动画播放，其余引擎实际导入仍待验证。
- 文档结构 11 保存精灵及动画配置，支持历史回退、引用清理及 1–10 迁移。

详细边界见[游戏资源规范](docs/specifications/GAME_ASSETS.md)。

## M10 新增能力

- PSD v1 RGB8 与 OpenRaster 导入导出：可编辑像素图层、名称、位置、显隐、不透明度、支持的混合模式及转换报告。PSD 导入保留支持的分组；复杂 Photoshop 外观使用文件内保存的合成图。导出时矢量及照片效果会栅格化。
- PDF 按页码范围和所选分辨率导入，单页/多页图像 PDF 导出，保持物理页面大小。PDF 文字和矢量转为像素；解析器、工作线程、字体、字符映射、色彩配置和图像解码资源均离线打包。
- sRGB 工作与导出色彩空间，受限 ICC v2/v4 RGB 矩阵/TRC 转换；可将未标记的 PSD/ORA 像素按 Display P3 或 Adobe RGB 解释，保留源配置来源；不支持的配置需要明确选择按 sRGB 解释。
- 组/画板隔离混合贯穿原生文档、组件与 SVG；文档结构 10 严格迁移 1–9，保留已有照片图层与嵌入源。
- 原生有界读取、文件对话框和原子导出；外部文件导入为新的未保存文档，源文件不被覆盖。完整编辑结构请保存为 EXDESIGN。

详细范围见 [M10 计划](docs/milestones/M10_PLAN.md)。仓库包含由 GIMP 实际生成的互通样本；Adobe Photoshop 应用实测仍是独立验收项。M10 不包含 CMYK/高位深编辑、印刷软打样、PDF 文字矢量对象编辑，以及 Photoshop 智能对象和调整层内部结构保留。

## M9 新增能力

- 独立照片调整图层：命名、隐藏、透明度、排序、实时预览和应用/取消，每层具备 M8 完整调整能力。
- 嵌入式可编辑栅格源对象：保留原始像素，可恢复、释放及替换 PNG/JPEG 源图，保留场景变换、蒙版、效果与修复图层。
- 仿制图章、取样修复画笔与独立稀疏修复图层，从原图及可见修复层合并取样。
- 统一分块处理与预乘透明度混合，已提交效果支持 PNG、SVG 输出。文档结构 9 严格迁移 1–8。
- 调整和修复仅作用于所属照片对象；不代表保留原始编码文件、嵌套矢量智能文档、全局背景调整、自动内容识别填充或 Photoshop 智能对象兼容。

## M8 新增能力

- 非破坏式图像调整：亮度、对比度、曝光、色相/饱和度、RGB 平衡、输入/输出色阶、伽马和可编辑曲线。
- 灰度、反色、高斯模糊、锐化，滤镜读取相邻分块。
- 独立图层蒙版：显示/隐藏、从选区创建、反转、浓度、启停、画笔/橡皮擦编辑。
- 16 种图层混合模式、实时预览、对比、应用/取消、分块缓存和一致的 PNG/SVG 已提交效果输出。
- 文档结构 8 严格迁移 1–7，保留源像素；导入图片转换为可编辑像素后可使用图像调整。

## M7 新增能力

- 256 × 256 稀疏 PNG 分块像素图层、矢量直接栅格化、导入图片和旧位图转换。
- 画笔、铅笔、橡皮擦，颜色、大小、硬度、不透明度，实时笔画预览与一步撤销。
- 矩形、椭圆及套索选区；移动、清除、复制为图层、裁剪及系统剪贴板复制/剪切/粘贴。
- 内容寻址分块资源、可见分块渲染、历史记录、复制、文档保存及恢复。
- 文档结构 7 严格迁移 1–6，无新增运行时依赖。8K 验收和内存边界见验收记录。

## M6 新增能力

- 在画布上拖动图层连接点至其他顶级画板，建立原型交互。
- 支持点击/轻触、悬停及画板延时触发；跳转、返回、立即切换、淡入及滑入转场。
- 从起始画板或指定画板演示，支持返回、重新开始；预览不改变文档与撤销历史。
- 检查实际几何与样式属性，复制 CSS 片段及 JSON。
- 文档结构 6，从结构 1–5 严格迁移；连接感知的复制、删除及撤销/重做，无新增运行时依赖。

## M5 新增能力

- 可编辑主组件和关联实例，源组件属性及图层结构自动同步。
- 实例局部属性覆盖、单项/全部重置、解除关联及命名变体切换。
- 可搜索的文档设计库，颜色变量、数值变量和共享文字样式。
- 属性绑定及跨页面更新，整次同步进入撤销历史。
- 文档结构 5，从结构 1–4 严格迁移；剪贴板/SVG 传输已解析的图形。

## M4 新增能力

- 8 种画板预设、自定义和嵌套画板。
- 横向/纵向自动布局、间距、四边内边距、对齐与分布。
- 固定、适应内容、填充容器尺寸，最小/最大尺寸与绝对定位、响应式约束。
- Shift+A 将相邻选中图层包裹为自动布局；在画布拖动子对象调整顺序。
- 文档结构 4，从结构 1–3 严格校验后迁移。布局和实际几何尺寸共享撤销历史。

## M3 新增能力

- 富文本字符范围样式、内置字体选择、段落对齐与方向、行高及字词间距。
- 线性、径向渐变，色标及画布控制柄编辑。
- 安全受限 SVG 导入导出，矢量对象保持可编辑，支持内嵌 PNG/JPEG。
- 文档结构 3，从结构 1/2 严格校验后迁移；旧版拒绝读取新文档。

## M2 新增能力

- 自由钢笔：点击创建角点、拖动创建贝塞尔控制柄、开放与闭合路径、取消草稿。
- 节点编辑：锚点及控制柄拖动、平滑/角点转换、插点、删除、键盘微调及开闭路径。
- 矩形和椭圆转路径；同容器相邻闭合矢量对象的合并、减去、相交、排除。
- 布尔结果保留为可编辑路径，一步撤销；沿用文档结构 2，无新增运行时依赖。

## M1 新增能力

- 直线、箭头、三角形、多边形、星形与曲线预设。Shift 约束比例或角度，Alt 从中心绘制；
  多边形边数与星形顶点数在创建前设置。完整钢笔和节点编辑已在 M2 提供。
- 多选整体缩放和旋转、Alt 拖动复制、六种对齐、等间距分布、翻转与批量图层排序；一次操作对应一次撤销。
- 标尺与页面参考线，支持数值定位、锁定、删除和撤销；对象、参考线、网格吸附，Ctrl/Meta 临时绕过。
- 复制、剪切、粘贴、原位粘贴，保留层级及图片原始数据。仅在用户操作时访问剪贴板；
  浏览器回退到窗口内副本时会提示，系统写入失败时剪切保留原对象。
- 页面重命名、复制、排序和删除；图层搜索、行内重命名、跨容器拖放，并保持世界坐标位置。
- 编辑／视图／右键菜单、多选尺寸和外观面板、持久化视图设置；13 种界面语言完整覆盖新增键，可跟随系统。
- 文档结构升级为版本 2，严格校验后迁移真实 M0 文件；EXDESIGN ZIP 容器仍为版本 1。
  M0 程序不能打开新保存的版本 2 文档。

## 保留的基础能力

- 图层、属性、工具、缩放和平移组成的编辑工作台。
- 同一文档内的画板、分组、矩形、椭圆、路径、文字、PNG/JPEG 图片及最小位图资源节点。
- 仿射变换、显示/锁定、填充/描边、透明度及基础混合模式。
- 命令与手势事务、撤销/重做、保存版本追踪。
- `.exdesign` ZIP 文件、资源校验、验证后重新打开。
- 使用同一场景渲染器导出 PNG，排除网格及选择框。
- 本地打包 WASM 和字体、软件渲染回退及诊断信息。
- 原生文件对话框、精确路径授权、原子保存、外部修改检测及恢复快照。
- 纯黑、灰色、白色、柔和白主题，以及可持久化的语言和面板设置。

功能实现与验证结果分别记录；不能用浏览器测试通过代替原生桌面运行验收。

本预览版的 **macOS 原生“自动”模式使用 CanvasKit 软件渲染**，GPU 选项保留供
后续真机验证。Mac 的软件画布显示与 Linux 的 GPU 编辑流程已有各自的原生验证记录。

## 工作台预览

![中文界面的可编辑 M1 工作台](docs/screenshots/m1-workbench-zh-CN.png)

这是运行中的编辑器与示例文档。可从“文件 → 打开示例”开始试用。

## 开发运行

使用 Node 24（最低 22.13）、`package.json` 固定的 pnpm 版本。桌面开发还需要
Rust stable ≥1.90，以及对应系统的
[Tauri 依赖](https://v2.tauri.app/start/prerequisites/)。

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

浏览器开发工作台：`http://127.0.0.1:1420`。启动原生桌面程序：

```sh
pnpm desktop:dev
```

依赖在安装阶段下载；构建产物包含离线所需的 WASM 和字体。字体来源与许可证
保存在 `assets/fonts/`。

## 验证与打包

```sh
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
cargo test --locked -p design-ex-native-services
cargo fmt --all -- --check
pnpm desktop:build
```

**CI** 工作流执行便携代码与原生持久化检查。里程碑分支推送或手动运行 **Desktop build** 可构建
Windows x64、macOS ARM64/Intel 和 Linux x64 安装包，产物保存为工作流附件，
不会自动发布 Release。构建通过、原生启动、GPU 加速、签名和干净系统安装是
不同的验收项。

## 架构

| 目录 | 职责 |
|---|---|
| `packages/document-model` | 文档结构、验证、坐标与命中检测 |
| `packages/editor-core` | 命令、事务、历史记录 |
| `packages/file-format` | EXDESIGN 容器与资源验证 |
| `packages/render-engine` | 只读 CanvasKit 渲染与导出 |
| `apps/desktop` | Vue 工作台和 Tauri 宿主 |
| `crates/native-services` | 有边界的原子文件读写与恢复 |

TypeScript 编辑器是唯一文档数据源；Vue 负责界面，Rust 负责原生文件操作。
高频鼠标事件不通过原生 IPC 往返。

## 后续阶段

M3–M5 加入富文本、SVG、自动布局及设计系统；M6 加入原型；M7–M9 加入专业位图和照片编辑；M10 加入受限格式互通和色彩配置。
后续推进格式兼容、游戏资源、插件/MCP 和多人协作。
PSD、CMYK/高色深以及实时协作仍属于后续阶段。

详见 [开发路线](docs/milestones/ROADMAP.md)、
[产品规范](docs/specifications/PRODUCT_SPEC.md)、
[架构](docs/architecture/ARCHITECTURE.md)、
[文件格式](docs/specifications/FILE_FORMAT.md)、
[交接文档](docs/HANDOFF.md) 与 [贡献规范](CONTRIBUTING.md)。

## 许可证与品牌

项目采用 [Apache-2.0](LICENSE)，第三方依赖保留各自许可证，见
[第三方声明](THIRD_PARTY_NOTICES.md)。使用已确认的 EX Brand V2.4 固定品牌资源，校验信息见
[assets/ex-brand/source.json](assets/ex-brand/source.json)。原生打包验收独立记录。

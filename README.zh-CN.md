# Design EX

**本地优先的图形与 UI 设计软件。**

[English](README.md) · 简体中文

Design EX 使用 Vue、TypeScript、Rust、Tauri 和 Skia CanvasKit 开发。M1 在
共用的文档、命令和渲染基础上加入日常矢量排版与组织能力，核心编辑无需账号、服务端
或运行时 CDN。

> **M6 预览版 · 0.7.0-alpha.1。** 详见 [M6 验收记录](docs/milestones/M6_ACCEPTANCE.md)。
> [M5](docs/milestones/M5_ACCEPTANCE.md)、[M4](docs/milestones/M4_ACCEPTANCE.md)、[M3](docs/milestones/M3_ACCEPTANCE.md)、
> [M2](docs/milestones/M2_ACCEPTANCE.md)、[M1](docs/milestones/M1_ACCEPTANCE.md)
> 与 [M0](docs/milestones/M0_ACCEPTANCE.md) 保留历史证据。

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

使用 Node 24（最低 22.12）、`package.json` 固定的 pnpm 版本。桌面开发还需要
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

M3 加入富文本、渐变与 SVG 交换。M4 已加入自动布局，M5 已加入文档组件及设计系统、组件、
原型、专业位图处理、格式兼容、游戏资源、插件/MCP 和多人协作。
PSD、CMYK/高色深以及实时协作仍属于后续阶段。

详见 [开发路线](docs/milestones/ROADMAP.md)、
[产品规范](docs/specifications/PRODUCT_SPEC.md)、
[架构](docs/architecture/ARCHITECTURE.md)、
[文件格式](docs/specifications/FILE_FORMAT.md)、
[交接文档](docs/HANDOFF.md) 与 [贡献规范](CONTRIBUTING.md)。

## 许可证与品牌

项目采用 [Apache-2.0](LICENSE)，第三方依赖保留各自许可证，见
[第三方声明](THIRD_PARTY_NOTICES.md)。当前打包图标只是中性开发占位，正式发布前
需要导入已确认的 EX 品牌资源，不将占位图标视为新的系列设计。

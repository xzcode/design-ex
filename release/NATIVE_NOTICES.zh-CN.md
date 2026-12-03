# EX Design RC3 — 原生第三方声明及源码伴随包

固定候选提交：6a6592d1284b33230646104f63082c867db7d46b。
本文件包补充已经验收并归档的 RC3 产物，不修改安装包，不构成法律合规结论或发布授权。

original/ 保留四平台原始 Cargo 依赖清单和原始许可文件。
supplemental/ 补充经 Cargo.lock 校验的 crate 所记录的精确上游提交中的许可声明，并记录来源与哈希。
selectors 的 crate 源码具有 MPL 许可头，但省略了完整许可文本，因此另附标准 MPL-2.0 文本、对应源码及来源。

## MPL 源码提供

mpl-source/ 包含 cssparser 0.37.0、cssparser-macros 0.7.1、dtoa-short 0.3.5、option-ext 0.2.0、selectors 0.38.0 五个未修改的原始 crate 源码包，SHA-256 与 Cargo.lock 一致。其源码保持 MPL-2.0 许可，不改为 EX Design 的项目许可。可直接从伴随包获取，也可使用 source-manifest.json 中的准确地址。
分发对应二进制时应同步提供伴随包及获取方式，保留原始许可和源码声明。参见 Mozilla MPL-2.0 第 3.1、3.2 节。

## 尚需核实的范围

objc2 上游许可声明明确列出 Apple SDK 派生绑定的许可疑问，不能仅据 Rust 包许可证认定 Apple SDK 分发授权。
WebView2 Rust 绑定的 MIT 声明与 Microsoft WebView2 Loader 静态链接库及 SDK 条款不同。
LLVM 许可例外组件保留原始声明。Linux AppImage 随包分发的系统原生库及实际链接代码仍需另行核对许可证、源码和适用的重新链接义务。
本包仅为技术审查证据，不是法律意见，不表示所有分发义务均已满足。

尚未进行签名、公证、公开 Release、部署或合并 master。

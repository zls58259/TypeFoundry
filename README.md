# Type Foundry｜铸字工场

**免费开源的 Windows 和 macOS 字体编辑器**，支持中英文字库、轮廓编辑、多主控字重插值和字距调整。编辑时，Type Foundry 在后台编译 TTF，预览和导出共用同一份字体数据。

An open-source font editor for Windows and macOS with live TrueType previews, CJK character sets and multi-master interpolation.

## 免费下载 · 0.15.0 预览版

[![下载 Windows x64 安装包](https://img.shields.io/badge/Windows_x64-下载_EXE-0067B8?style=for-the-badge)](https://github.com/zls58259/TypeFoundry/releases/download/v0.15.0/TypeFoundry-0.15.0-Setup-x64.exe)
[![下载 macOS Apple Silicon 版](https://img.shields.io/badge/macOS_Apple_Silicon-下载_ZIP-121210?style=for-the-badge)](https://github.com/zls58259/TypeFoundry/releases/download/v0.15.0/TypeFoundry-0.15.0-mac-arm64.zip)

**Windows 10 / 11（x64）** · [下载安装程序（97.5 MiB）](https://github.com/zls58259/TypeFoundry/releases/download/v0.15.0/TypeFoundry-0.15.0-Setup-x64.exe)。双击 `TypeFoundry-0.15.0-Setup-x64.exe`，按中文向导安装。此预览版尚未签名，未在 Windows 实机验证，请先核对发布页的 SHA-256。

**macOS（Apple Silicon）** · [下载应用（约 117 MiB）](https://github.com/zls58259/TypeFoundry/releases/download/v0.15.0/TypeFoundry-0.15.0-mac-arm64.zip) · [发布说明](https://github.com/zls58259/TypeFoundry/releases/tag/v0.15.0) · [macOS SHA-256 校验文件](https://github.com/zls58259/TypeFoundry/releases/download/v0.15.0/TypeFoundry-0.15.0-mac-arm64.zip.sha256) · [历史版本](https://github.com/zls58259/TypeFoundry/releases)

适用于搭载 Apple 芯片的 Mac，建议使用 macOS 14 或更高版本。解压 `TypeFoundry-0.15.0-mac-arm64.zip` 后，在独立文件夹内打开 `Type Foundry.app`。如已安装其他版本，请保留两者各自的文件夹。

![项目主页](docs/images/home.png)

macOS 预览版使用本地临时签名，尚未经过 Apple 公证。若 macOS 提示无法验证开发者，请先核对来源和文件完整性，并参阅 [Apple 的安全说明](https://support.apple.com/zh-cn/102445)。

[从源码运行](#快速开始) · [快捷键](docs/SHORTCUTS.md) · [测试](docs/TESTING.md) · [MIT 许可证](LICENSE) · [反馈问题](https://github.com/zls58259/TypeFoundry/issues)

![Type Foundry 编辑器](docs/images/editor-dark.png)

## 首页和工作区

单击项目可切换右侧矢量样张，双击或回车打开。点击编辑器顶部的 T 图标返回首页，再点「继续编辑」即可恢复选区、撤销历史和视图。首次体验可直接选择内置示例。要管理旧文件，请在「管理项目库」中添加本地项目。

顶部选择正在编辑的主控，底部「预览字重」只影响插值。预览高度达到 168 px 时显示小字对照。用 `⌘P` 开关预览、`⇧⌘F` 进入或退出专注模式。拖动面板边缘可调整尺寸，双击恢复默认。右侧属性栏随选择显示节点、路径及布尔工具。顶部「⋯」可调整辅助线、外观与布局。

运行 `npm ci` 和 `npm run build` 后可用 `npm start` 启动。仅生成本地签名应用可运行 `npm run package -- --app-only`。保留旧项目副本时请使用“另存为”。

性能对比可在构建后运行 `node scripts/perf.mjs dist`。使用 `node scripts/smoke-app.mjs "release/Type Foundry-darwin-arm64/Type Foundry.app"` 检查打包后的 Worker、保存、预览与字体释放。

## 为什么不一样

| 传统流程 | Type Foundry |
|---|---|
| 编辑 → 导出 → 安装/刷新 → 看效果 | 编辑 → 停顿 85–180ms 后后台编译 → 预览自动换字 |
| 预览是模拟描边，导出后可能不一致 | 预览与导出使用**同一份字节**，端到端断言 SHA-256 一致 |
| 看插值要新建实例、导出 | 拖动滑杆 400–700，实时编译任意位置 |
| 检查全字体节奏要逐个打开 | 概览热图按同类字形侧边距中位数着色 |
| 中文字库要自己整理字符集 | 内置 GB2312 / 常用字 / ASCII / 拉丁扩展预设，一键生成完整字符映射 |
| 先学软件再导入 | 直接把现成 TTF 拉进来改轮廓 |

## 功能

- **新建字库**：`⌘N` 打开向导，生成英文字库（ASCII 95 字符 / 拉丁扩展 432 字符）或中文字库（GB2312 完整 7540 字符 / 一级常用 4532 字符），也可输入字符或 `U+4E00-U+9FFF` 范围创建自定义字符集。
- **可编辑的标准字符库**：英文字库可带入 Roboto Regular/Bold 双主控；中文字库默认带入 Noto Sans SC 的约 28 个示例字/标点与空格轮廓，其余为全角空白字形，可直接开始设计；也可选择导入全部轮廓（项目文件较大）。
- **字库管理**：汉字分类、覆盖率统计、缺失字符补齐、按字符添加、仅显示未绘制、跳到下一个未绘制；新增「已编辑 / 未编辑」状态分类与数量。旧项目也可以关联一个预设字符集。
- **字体标准框线**：画布显示字身框（字宽 × ascender/descender），汉字额外显示 UPM 字面方框；可在工具栏或右侧「画布辅助」关闭。
- **标准字低透明参考层**：当前字形下方垫入 Noto Sans SC（中文）或 Roboto（拉丁）轮廓，默认 14% 不透明度；支持自动/指定来源、透明度调节，参考层不参与编辑、编译和导出。
- **AI 批量风格设计**：接入 OpenAI 兼容 API，AI 只规划风格参数，App 用标准字参考本地生成矢量轮廓；支持范围选择、AI 方案、滑杆调整、应用前预览、一次撤销，最多 60 字形/批；不向 AI 上传轮廓，API Key 默认仅本次会话，可选本机钥匙串加密。
- **从已设计字形学习**：选择 1–6 个你画过的字形，本机提取字重、字宽、字高、字距、基线指标，再由 AI 结合指标和可选示例图片总结统一样式；支持本地测量方案回退、排除样本、批量补全剩余字形、自动预览和一次撤销。
- **项目库**：`⌥⌘O` 打开独立项目库，把已保存项目或磁盘上的 `.typefoundry` 加进来；可以打开、在 Finder 中显示、从库中移除，或把项目文件移到废纸篓。项目库跨启动保留，移除项目库条目不会删除文件。
- **大字体可用**：侧栏与概览均为窗口化虚拟列表；4533 字形的中文字库仍可流畅滚动、搜索和编辑。字形编码按图层对象缓存，实时预览的重复编译只重算改动字形。
- **真实 TTF 编译**：内置 TypeScript 编译器，输出 `glyf`、`cmap`（format 4 + 12；超大 CJK 字符集自动回退到 format 12）、`hmtx`、`head/hhea/maxp`、`name`、`OS/2`、`post`、`GDEF`、`GPOS` 字距（PairPos）和 legacy `kern`。
- **自动实时预览**：编辑、切主控、拖插值、改字距、AI 批量应用后自动编译；预览条默认自动跟随当前字形/最近 AI 批次，也可切回自定义文本。预览条、字距视图、导出摘要都使用 `FontFace` 加载的真实字体。中文预览输入支持 IME。
- **多主控插值**：重量轴多主控、实例、兼容性报告；结构不兼容时回退最近主控并明确告警。
- **完整轮廓编辑**：选择/钢笔/锚点/组件工具、节点与手柄拖动、插入/删除节点、平滑/直角/直线、开闭轮廓、反转、设起点、对齐/分布、框选、Shift 约束、吸附与参考线、数字微调、撤销/重做、复制粘贴。
- **钢笔增强**：点击开放轮廓末端继续绘制；Shift 按 45° 约束；新节点自动吸附其他节点、锚点、度量线与字宽线；绘制中 `Delete` 删除最后一个节点。
- **矢量锚点工具（A，参考 Figma / Sketch）**：单击路径选中；拖动线段弯曲曲线；拖动闭合路径内部移动整条路径；双击线段精准加点；拖节点/手柄；Shift 多选、空白处框选、整组拖动；双击锚点切换平滑/直角；方向键微调、`Delete` 删除节点或路径；`Esc` 退出。
- **可调圆角**：选中尖角后可拖动角点上的圆角手柄，或按住 `⌥` 拖动角点；支持任意夹角和凹角，圆角随源角点继续可调；Inspector 可输入数值并应用到本路径全部角；自动限制在相邻边 45% 内。
- **画布工具栏**位于画布左侧，提供选择、锚点、钢笔、组件、标记锚点以及形状工具。选择对象后，右侧属性栏提供相应操作。
- **形状与布尔路径**：拖拽创建矩形、椭圆、多边形和可填充线条；合并、减去、交集、排除基于 Clipper，结果可继续编辑并可撤销。
- **路径级编辑**：轮廓可单击选中、Shift 多选、整条移动/删除、开/闭、反转、断开；右侧路径操作区与选中高亮同步。
- **标记锚点（M）**：点击放置 GPOS 标记锚点并拖动；自动吸附；标准名称预设（top / bottom / center / ogonek / caret / entry / exit…）；选择工具可多选并对齐/分布；名称唯一校验。
- **字距**：字偶间距实时编辑与 Canvas 轮廓预览；数字输入、滑块、±10 步进、归零、表格内联编辑和一次撤销分组；按主控插值，导出到 GPOS + kern。
- **字体概览**：缩略图网格与节奏热图；双击回到画布；中文空白字形以浅色字符占位，一眼区分「未绘制」。
- **导入 / 导出**：TTF（glyf）导入为新项目或第二主控；导出任意实例或当前插值位置为静态 TTF。
- **工作流**：⌘K 命令面板、原生菜单与文件对话框、自动保存与崩溃恢复、最近项目、明暗主题、中文界面；文本输入框保留系统原生撤销/重做/剪切/复制/粘贴/全选，画布快捷键仅在焦点离开输入框时生效。
- **工具栏悬停提示**：鼠标悬停或键盘聚焦工具时显示名称、快捷键和作用简介；提示卡自动避开窗口边缘，不遮挡点击。
- **示例字体**：内置 Type Foundry Sample（Roboto Regular/Bold 双主控，基本拉丁 95 字符，96/96 结构兼容）。

| 新建字库 | 中文字库与覆盖统计 | 矢量锚点工具 |
|---|---|---|
| ![新建字库](docs/images/library-dialog.png) | ![中文字库](docs/images/library-cn.png) | ![矢量锚点](docs/images/vector-anchor.png) |

| 路径选择与操作 | 标准字参考与字体框线 |
|---|---|
| ![路径编辑](docs/images/path-editing.png) | ![标准字参考](docs/images/canvas-reference.png) |

| 已编辑 / 未编辑分类 | AI 批量风格设计 |
|---|---|
| ![编辑状态分类](docs/images/edited-filter.png) | ![AI 批量设计](docs/images/ai-batch.png) |

| 工具栏悬停提示 | 从已设计字形学习 | 拖动角点生成圆角 | 画布工具栏 | 实时字偶间距 |
|---|---|---|---|---|
| ![工具栏提示](docs/images/tooltips.png) | ![AI 学习已设计字形](docs/images/ai-learn.png) | ![圆角](docs/images/corner-radius.png) | ![画布工具栏](docs/images/editor-rails.png) | ![实时字偶间距](docs/images/kerning-live.png) |

| 项目库 | 虚拟化字体概览 | 概览与节奏热图 |
|---|---|---|
| ![项目库](docs/images/project-library.png) | ![中文字库概览](docs/images/library-overview.png) | ![概览](docs/images/overview.png) |

| 实时插值 | 浅色主题 | 字距 |
|---|---|---|
| ![插值](docs/images/interpolation.png) | ![浅色](docs/images/light.png) | ![字距](docs/images/kerning.png) |

## 官网

仓库内包含一个零依赖暗色静态官网：黑/炭灰 + 荧光绿，主背景为「永」字钢笔锚点 SVG 图纸，使用本地深色产品截图和下载产物：

```bash
npm run site       # http://127.0.0.1:4173/website/
npm run check:site
```

官网源码在 [`website/`](website/)，部署前修改 [`website/site-config.js`](website/site-config.js) 中的下载地址和站点 URL。更多说明见 [website/README.md](website/README.md)。

![Type Foundry 官网](docs/images/website.png)

## 快速开始

### 从源码运行

推荐使用 Apple Silicon Mac、macOS 14 或更高版本、Node.js 24 和 npm 11。已下载源码压缩包时，在解压后的项目根目录从 `npm ci` 开始执行。

```bash
git clone https://github.com/zls58259/TypeFoundry.git
cd TypeFoundry
npm ci
npm run build
npm start
```

初次安装需要联网下载依赖和 Electron。日常编辑、编译、预览和导出可离线使用。可选的在线 AI 功能需要自行配置服务，提供商可能收取费用。

启动后进入项目主页。0.15.0 使用独立目录 `~/Library/Application Support/Type Foundry Preview 0.15`，不会自动迁移旧版数据。打开旧项目后如需保留原文件，请先按 `⇧⌘S` 另存副本。

使用 `npm run dev` 启动开发版，或按下节说明在本机生成应用。

### 打包

```bash
npm run package
```

产物在 `release/`：`.app`、zip、dmg。打包脚本包含 ad-hoc 签名，并写入 `.typefoundry` 文件关联、应用分类与图标。

## 使用说明

1. **新建字库**：`⌘N` 选择英文/中文/空白预设。中文可选示例轮廓或全部轮廓；英文可选双主控。`⌥⌘N` 新建空白项目。
2. **编辑**：左侧选字形；`P` 钢笔点击加点，拖拽出弧线；点击开放轮廓末端可继续；点回起点闭合；`Enter` 结束。`V` 选择并拖节点，双击路径进入锚点编辑，拖动字宽线调整宽度。
3. **矢量锚点**：`A` 单击路径选中；拖动线段弯曲曲线，拖动闭合路径内部移动整条路径；双击线段加点；拖节点/手柄；Shift 多选、空白框选；双击锚点切换平滑/直角；`Delete` 删除节点或路径；`Esc` 退出。标记锚点使用 `M`。
4. **路径操作**：右侧轮廓列表单击选中路径、Shift 多选；可开/闭、反转、断开、删除。
5. **画布辅助**：顶部「⋯」可开关网格、字体框线和标准字参考。右侧「画布辅助」选择自动/Noto/Roboto，并调整参考透明度。
6. **编辑状态分类**：侧栏「已编辑 / 未编辑」可按用户是否改过轮廓、字宽、锚点或组件筛选；字库页同步显示数量。新字库和内置示例带入的标准轮廓默认未编辑，首次修改后转为已编辑。
7. **中文字库**：右侧「字库」页查看覆盖率；「补齐缺失字符」创建缺失映射；「下一个未绘制」跳到空白字形；在侧栏切换「未绘制」筛选。
8. **项目库**：`⌥⌘O` 或从顶部「⋯」打开；保存后可「添加当前项目」，也可从磁盘添加多个项目；支持打开、Finder 显示、从库移除、移到废纸篓。
9. **多主控**：右上选择主控进行编辑；拖动「预览字重」滑杆预览任意位置。`⌘2` 概览，双击字形回到画布。
10. **AI 批量设计**：`⌘I` 打开 AI 面板；配置 OpenAI 兼容 API 后，选择「未绘制/未编辑/当前筛选/自定义」范围，输入风格描述，生成方案、调整滑杆、预览并应用；整批一次撤销。AI 不会上传轮廓。也可以切到「学习已设计字形」，选择 1–6 个已画好的字，先查看本机测量指标，再让 AI 识别风格或直接使用本地测量方案补全剩余字形。
11. **自动实时预览**：底部预览条默认「自动」，跟随当前字形和最近 AI 批次；手动输入文本会切到自定义，「自动」按钮可恢复。编辑和 AI 应用后自动编译，无需手动刷新。
12. **字距**：`⌘3` 字距视图，选择左右字形、输入数值；预览立即生效。
13. **导出**：`⌘E` 选择实例/当前插值位置、字族名与样式名，导出 TTF；默认在 Finder 中显示。
14. **导入**：项目主页或菜单「导入 TTF 字体…」；支持新建项目或按字形匹配作为第二主控。
15. **保存与恢复**：`⌘S`；编辑后自动保存到应用数据目录，异常退出后启动时会提示恢复。

完整快捷键：[docs/SHORTCUTS.md](docs/SHORTCUTS.md)。

### AI 服务配置

- 支持任何 OpenAI 兼容的 `chat/completions` 服务：DeepSeek、OpenAI、Ollama/LM Studio 或自定义 base URL。
- API Key 默认只保留在本次会话；勾选「在本机钥匙串记住 Key」后才通过 Electron `safeStorage` 加密保存。不写入 `.typefoundry`、自动保存或日志。
- 只发送目标字符列表、类别、UPM、字族名和风格描述，不发送字体轮廓。
- 生成方案会产生 API 费用；应用前可预览，不自动重复请求。
- 生成的是「AI 风格参数 + 本地标准字矢量化」结果，不是 AI 自由手绘整字；生成轮廓受 Noto/Roboto 的 OFL 约束，导出需保留许可，不要使用 Noto/Source/Roboto 作为衍生字体名。

## 验证

```bash
npm test                        # 核心单元测试：几何、插值、TTF、项目、字库、编辑状态、锚点、路径、参考字体、AI 风格、样本学习、圆角、形状、布尔、字距布局、工具提示、store
npm run e2e                     # Electron 端到端用例，含中文字库、参考字体、编辑分类、AI 批量设计、AI 样本学习、圆角、画布工具栏、形状/布尔、字距实时预览、工具栏提示、路径编辑、项目库、保存打开
npm run ct-validate -- <font.ttf>   # macOS CoreText 独立加载校验（编译于本机）
.venv/bin/python scripts/validate-font.py <font.ttf>  # fontTools 表/cmap/轮廓校验（自动识别 CJK）
```

可用 `node scripts/home-check.mjs` 检查首页导航、恢复和最近项目缓存。`node scripts/ui-check.mjs` 检查四种尺寸及明暗布局。详细说明见 [测试与验收](docs/TESTING.md)。

`npm run e2e` 会重新生成 `artifacts/e2e/` 下的全部界面截图；`docs/images/` 是精选产品截图。

## 项目文件格式

`.typefoundry` 是可读 JSON：三次贝塞尔轮廓、每主控图层、组件、锚点、字距、字体信息、可选的 `meta.library` 字符集元数据。字段说明见 [docs/FORMAT.md](docs/FORMAT.md)。旧版 `.fontclub` 与 `.glyphforge` 项目仍可直接打开；保存时会升级为 Type Foundry 的新 schema，并在原文件旁保留 `.bak` 备份。

## 已知限制

- 仅支持 TrueType（glyf）导入；OTF/CFF 会给出明确错误。导出为静态 TTF，不支持可变字体（fvar/gvar）、CFF/OTF、彩色字体和 hinting。
- 插值为单重量轴；主控结构不兼容时按最近主控回退，不会自动修复节点。
- 锚点与组件会参与插值；导出时组件拍平，锚点暂不生成 GPOS mark 特性（后续项）。
- 导入 TTF 时读取 legacy `kern`；不解析源字体的 GPOS 字距/其他 OpenType 特性。
- **中文字库默认只带入约 28 个常用示例字/标点/空格的字形轮廓**，其余字符是完整映射的空白全角字形。若要完整轮廓，可在新建时选择「全部轮廓」（项目约 80–130MB，保存/自动保存较慢），或导入现成中文 TTF。
- 中文字库的 ASCII/拉丁字符默认为空白（种子只覆盖示例字与中文字符集符号）；英文内容请使用英文字库预设或自行绘制。
- 大字体概览和侧栏采用虚拟列表，拖动结束后更新筛选索引。预览与保存共享后台线程，大型保存可能延迟下一次预览。
- 标准参考层固定使用内置 Noto Sans SC / Roboto，不支持导入任意参考字体、偏移/旋转/独立缩放。
- AI 只生成风格参数并在本地基于标准字生成轮廓；不做 AI 自由手绘、图像生成/描摹、多主控 AI 或 AI 字距；每批最多 60 字。
- AI 服务由用户自备 API Key，应用不内置 Key，也不接入云端账户系统。
- 开放路径支持断开、闭合、反转和删除。布尔运算需要至少两条闭合轮廓。
- 项目库保存的是**文件引用**而不是项目副本；移动/重命名项目文件后需要重新添加（条目会显示「文件缺失」）。
- 应用为 Electron 桌面程序（原生窗口、菜单、文件对话框，Web 渲染层）。详见[架构说明](docs/ARCHITECTURE.md)。

## 许可与署名

- 应用代码：MIT，见 [LICENSE](LICENSE)。
- AI 轮廓偏移使用 `clipper-lib`（BSL-1.0）；第三方声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 示例字体 **Type Foundry Sample** 的轮廓来自 **Roboto**，Copyright 2011 The Roboto Project Authors，依据 **SIL Open Font License 1.1** 使用（见 [assets/sample/OFL-Roboto.txt](assets/sample/OFL-Roboto.txt) 与 [assets/sample/NOTICE.md](assets/sample/NOTICE.md)）。示例字体族名已改为 Type Foundry Sample，不主张 Roboto 名称相关权利。
- 中文字库种子 **Type Foundry CN Seed** 由 **Noto Sans SC Regular** 子集化并重命名而来，Copyright 2014–2021 Adobe（Reserved Font Name “Source”），依据 **SIL Open Font License 1.1** 使用（见 [assets/seed/OFL-NotoSansSC.txt](assets/seed/OFL-NotoSansSC.txt) 与 [assets/seed/NOTICE.md](assets/seed/NOTICE.md)）。种子字体仅用于新建可编辑字库的初始轮廓；生成字库的字族名由用户指定，不应使用 Noto/Source 名称。
- 依赖与版本：Electron 43.3.0、React 19.3、Immer 11、esbuild 0.28、TypeScript 5.9。

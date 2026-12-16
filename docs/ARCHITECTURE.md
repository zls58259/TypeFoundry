# 架构说明

## 1. 技术栈与决策

- 平台：macOS arm64（在 macOS 27.0.1 验证），Electron 43.3.0。
- UI：React 19 + TypeScript + 手写 CSS；构建：esbuild。
- 状态：自定义 store + Immer；撤销使用结构共享的项目快照。
- 字体引擎：纯 TypeScript（无系统字体库依赖），读写 TTF `glyf` 轮廓。
- 验证：Node 内置测试、Electron e2e、fontTools、macOS CoreText。

**为什么不是 SwiftUI**：本机只有 Command Line Tools（无 Xcode），`swiftc` 同时报 `SwiftBridging` 模块重复定义与 SDK/编译器版本不匹配（SDK 由 `swiftlang-6.0.3.1.5` 构建，编译器为 `6.0.3.1.10`），无法构建 SwiftUI。Electron 缓存与打包、FontFace 真实字体预览、CoreGraphics 截图均已在本机验证。原生 ObjC/AppKit 可行但成本高；当前选择优先保证可运行、可验证的完整闭环。详见仓库根 README。

## 2. 进程与数据流

```
字体编辑在 renderer，实时编译和保存序列化在 Web Worker
  store.dispatch
    → Immer 产生新 project（结构共享）
    → CompileController（85ms、超过 1500 字形 115ms、超过 5000 字形 180ms）
    → ProjectTasks（新会话完整快照，同会话传递变化字段和字形）
    → interpolate(location) → compileProject（按 Layer 缓存 quadratic 编码）→ TTF bytes
    → FontFace(unique family) → CSS var --preview-font
    → 预览条/字距视图/导出摘要重绘

项目持久化（main）
  serializeProject → IPC → 原子写(tmp→rename) + .bak
  自动保存 → userData/autosave.json
  打开/导入/导出 → 原生对话框（或 e2e 环境变量覆盖）
```

所有文件系统操作在 main；renderer 只通过 preload 暴露的 `window.typefoundry` 调用。`contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`。

## 3. 代码地图

```
src/shared/types.ts        数据结构与编译类型
src/shared/ipc.ts          IPC 契约、preload API 类型
src/core/model.ts          项目/字形/主控工厂、重命名/删除引用、UPM 缩放
src/core/charsets.ts       英文/GB2312 字符集、预设与自定义范围解析（生成文件）
src/core/library.ts        新字库构建、种子轮廓导入、覆盖率与补字
src/core/names.ts          导入/新建共用的字形命名与去重
src/core/geometry.ts       贝塞尔、包围盒、命中、方向、组件展开
src/core/aiStyle.ts        AI 风格方案解析/约束、参考轮廓仿射生成、目标选择、自动预览文本
src/core/outlineOffset.ts  clipper-lib 轮廓偏移（AI 字重）
src/shared/ai.ts           AI 请求/方案/配置类型
src/main/ai.ts             OpenAI 兼容请求、base URL 校验、safeStorage Key、取消/超时
src/core/interpolate.ts    主控区间、图层插值、兼容性、字距插值
src/core/project.ts        导入/序列化/反序列化、TTF → Project、第二主控导入
src/core/sample.ts         用 Roboto 两份 TTF 构建示例项目
assets/seed/               Type Foundry CN Seed（Noto Sans SC 的 GB2312+ASCII 子集，OFL）
src/core/compile.ts        项目 → 实例 → TTF（组件展开、三次→二次）
src/core/ttf/writer.ts     SFNT 组装、校验和、head 校验和修正
src/core/ttf/tables.ts     head/hhea/maxp/hmtx/name/OS2/post/cmap/GDEF
src/core/ttf/glyf.ts       三次→二次自适应转换、glyf 简单字形编码
src/core/ttf/gpos.ts       GPOS PairPos + legacy kern
src/core/ttf/parser.ts     TTF 解析（simple/composite、cmap 4/12/6、kern）
src/main/*                 窗口、菜单、文件对话框、原子写、自动保存、最近项目
src/preload/preload.ts     contextBridge API
src/renderer/store.ts      状态、事务、撤销、选择、所有编辑动作
src/renderer/compiler.ts   实时编译调度、FontFace、哈希
src/renderer/canvas/*      Canvas2D 渲染、指针事件、工具、吸附、字体框线
src/renderer/referenceFont.ts  内置标准字加载/缓存、参考字形选择与缩放
src/renderer/aiBatch.ts        批量 AI 预览的参考字/风格生成本地流程
src/renderer/components/AiBatchDialog.tsx  AI 连接、范围、风格、预览和应用 UI
src/renderer/components/*  React UI（虚拟侧栏、虚拟概览、检查器、字库向导、项目库、预览、对话框）
src/renderer/projectLibrary.ts  项目库元数据与预览字符辅助
```

## 4. 字体编译管线

1. `layerAt(glyph, masters, location)`：按重量轴找相邻主控，结构一致时逐点/手柄/组件/锚点线性插值；不一致时按最近主控回退并产生 warning。
2. 组件展开：递归解析引用图层，应用 2×3 变换，检测循环引用。
3. 轮廓转换：编辑器使用三次贝塞尔；`glyf.ts` 自适应细分，把每段 cubic 近似为多个 quadratic，误差阈值 0.35 字体单位；线段保持直线。
4. 编码：`encodeSimpleGlyph` 生成 `endPtsOfContours`、flags（含 RLE）、x/y 增量与 bbox；空字形产生合法空 glyph。
5. 指标：字宽取自图层 `width`，LSB = bbox.xMin；`hhea` 的 minLSB/minRSB/xMaxExtent 由所有字形计算。
6. 字形顺序：`.notdef` 固定为 0；其余按项目的 `glyphOrder`，`export=false` 的字形不进入字体，但仍可作为组件被展开。
7. cmap：format 4（BMP）+ format 12（全 Unicode）；当 format 4 超过 16 位长度上限（超大 CJK 字符集）时只写 format 12。重复 codepoint 取先出现者并告警。
8. 字距：按当前插值位置计算；写 GPOS PairPos format 1 与 legacy `kern` format 0；两侧字形的 glyph ID 必须存在。
9. SFNT：按 tag 排序写目录、每表 4 字节对齐、表校验和；最后回填 `head.checkSumAdjustment = 0xB1B0AFBA - fontChecksum`。
10. 校验：项目结构检查 → 编译错误尽量给出字形/原因；失败保留上一份可预览字体，导出禁用。

关键不变量：所有字形都含每个主控的图层；所有输出字形按顺序有唯一 glyph ID；`.notdef` 永不为空。

## 5. TTF 导入

- 支持 sfnt TTF（`glyf/loca`），拒绝 `OTTO`（CFF）与 TTC，并给出中文错误。
- 解析 `head/hhea/maxp/hmtx/loca/glyf/cmap/name/OS/2/post/kern`。
- simple glyph 的二次点序列 → 精确 cubic（每段一个 cubic，控制点 P0+2/3(Q-P0) 与 P2+2/3(Q-P2)）；连续 off-curve 用隐含中点展开。
- composite glyph 递归展开并应用 F2Dot14 变换，保留轮廓但拍平组件。
- 字形名：ASCII 使用 `A`、`space`、`percent` 等，其他 `uniXXXX`；无 Unicode 的用 `glyphNNN`；冲突自动去重。
- 导入范围：基本拉丁 / 拉丁+标点 / 全部；默认基本拉丁。全量导入支持（Roboto Bold 1326 字形约 28ms 编译）。
- 作为第二主控：先 UPM 必须一致；按 Unicode 匹配，其次按名字匹配；缺失字形生成空图层并触发兼容性告警。

## 5.1 新建字库与种子字体

- 字符集数据在 `src/core/charsets.ts` 中由 `scripts/build-charsets.py` 生成：ASCII 95、拉丁扩展 432、GB2312 全部 7445（汉字 6763 + 符号 682）、一级常用汉字 3755；中文字库预设分别组合为 7540 / 4532 字符（含 ASCII）。
- `assets/seed/TypeFoundryCNSSeed-Regular.ttf` 是从 Noto Sans SC Regular 子集化（GB2312 + ASCII，UPM 1000，7543 glyphs）并重命名为 Type Foundry CN Seed 的种子，携带 OFL 许可。选择「示例轮廓」时只复制约 28 个示例字/标点/空格的轮廓；「全部轮廓」复制整个字符集，项目文件很大。
- 英文字库使用内置 Roboto Regular/Bold（OFL）作为双主控种子；中文字库默认单主控，也可复制出第二主控。
- 新建字库时种子字形、空白字形和内置示例写入可选 `Glyph.edited=false`；任何 `updateCurrentLayer` 几何/字宽/锚点/组件编辑会置为 true。旧项目/导入字体缺少字段时回退到 `isDrawn` 判定，避免兼容性问题。
- 所有新项目都生成 `.notdef`、按 Unicode 排序的完整字符映射、汉字全角字宽（UPM）和汉字分类 `Han`。
- 种子读取仅通过 main 的白名单 IPC `library:seed`（english-regular / english-bold / chinese-regular），renderer 不直接访问文件系统；打包时 `assets/seed` 一并进入 asar。

## 5.2 覆盖率与大字体

- `libraryCoverage` 以项目 `meta.library` 的预设/customCodepoints 为分母，统计存在、已绘制与缺失；空格/全角空格按非零字宽视为已设计。
- 侧栏列表按 43px 行高窗口化；概览按固定卡片宽高计算列数，只渲染可见行；缩略图仍由 IntersectionObserver 懒绘制。
- `addCharacters` 一次性补齐缺失映射；空白汉字默认全角宽度，并进入同一撤销记录。

## 5.3 项目库

- 主进程在 `userData/project-library.json` 保存项目引用列表，条目含 `path/name/familyName/glyphCount/masterCount/sampleText/addedAt/lastOpenedAt/modifiedAt`；列表刷新时用 `stat` 更新 `exists/modifiedAt`。
- `project-library:*` IPC：`list/add/update/touch/remove/pick`。添加当前项目或从磁盘多选 `.typefoundry`（兼容旧版 `.fontclub` / `.glyphforge`）；`update` 在保存已有库项目时刷新元数据；打开项目后 `touch` 更新打开时间。
- 移除有两种：只从库中移除（保留文件），或调用 `shell.trashItem` 把文件移到废纸篓。文件引用不会复制项目内容；文件移动/删除后条目显示「文件缺失」，可移除或重新添加。
- e2e 通过 `GF_PROJECT_LIBRARY_PICK_PATH` 跳过原生多选对话框，并验证跨实例持久化。

## 6. 状态与撤销

- `Store` 持有 `{project, ui, history}`；`project` 为 Immer 不可变树。
- 每次提交编辑将旧 project 推入 past（最多 120），future 清空。
- 锚点选择与节点共用 `Selection`；框选同时选择节点与锚点，Shift 点击增量切换。锚点组拖动使用一个事务；对齐/分布/微调/删除走同一撤销栈。
- 拖动/滑杆使用事务：`beginTransaction` 记录快照，期间 `history:false` 高频更新，`commitTransaction` 只产生一条撤销记录。
- UI 状态（当前字形、主控、选择、缩放、弹窗、编译状态）不进撤销栈，也不写入项目文件。
- 编译由 `CompileController` 订阅 project/location 自动调度，UI 状态变化不会触发重编译。

## 7. 画布与交互

- Canvas2D + devicePixelRatio；坐标 y-up；渲染函数纯函数式读取状态，控制器负责事件与临时拖拽。
- 世界→屏幕：`x = ox + world.x * scale`，`y = oy - world.y * scale`；适配视图按字形内容包围盒留 78px 边距。
- 绘制层级：网格 → 标准字参考层（低透明）→ 字体框线 → 度量线/字宽 → 轮廓填充 → 组件（虚线）→ 轮廓描边 → 节点/手柄 → 锚点 → 钢笔预览 → 框选/吸附线。
- 字体框线：字身框为 `0..layer.width × descender..ascender`；汉字额外绘制 `0..UPM × 0..UPM` 字面框。框线只渲染，不进入 hitTest，可由 `showFontBox` 关闭。
- 标准字参考层：`referenceFont.ts` 按当前字形 Unicode 从内置 Noto Sans SC / Roboto 选择轮廓，按 `project.upm / seed.upm` 缩放，基线对齐并按当前字宽居中；异步加载、Promise/字形索引缓存、切字取消；不写项目、不参与编译/导出。参考不透明度默认 14%，来源 auto/noto/roboto 可选。
- 命中顺序：手柄 → 节点 → 锚点 → 组件 → 字宽线 → 线段；屏幕阈值 6–8px。
- 吸附：拖动节点时优先吸附其他节点、锚点、度量线（基线/x-height/cap/ascender/descender）和字宽线；显示粉色参考线；不默认吸附网格以避免阻滞。钢笔与标记锚点工具共用 `snapWorld`。
- 钢笔：第一次点击创建开放轮廓；拖动定义对称手柄（Alt 断为直角）；点击已有开放轮廓的末端继续；Shift 按 45° 约束新节点；点回起点闭合；Enter/Escape 结束；绘制中 Delete 删除最后一个节点。
- 路径选择：闭合轮廓按包含关系从内到外命中；线段先于路径内部命中；选中路径只写 `selection.contourIds`，不自动选择全部节点。节点选择会同步其所属路径 ID。
- 矢量锚点工具（A）：单击线段/路径内部选中路径；拖动线段通过 `bendContourSegment` 调整相邻手柄并保持平滑节点共线；拖动闭合路径内部整条移动；双击线段用 `addNodeOnSegment` 精确插点；双击锚点切换平滑/直角并自动生成切线手柄；Shift 点击多选/框选；拖动中 Shift 约束轴向；2px 以下抖动不写几何，避免双击误变形；Esc 回到选择工具。
- 路径移动：`contours` 拖动保存所有节点原始坐标，一次事务移动整条路径；选择工具也可拖动路径/线段，闭合路径按内部命中。方向键在路径选择下移动全部节点。
- 路径删除/断开：`deleteSelectedContours` 明确删除路径；`deleteSelection` 优先级为节点→路径；`breakSelectedPath` 对闭合路径在锚点处打开，对开放路径中间锚点拆成两条。
- 标记锚点工具（M）：点击放置 mark 锚点并拖动；自动命名 top/bottom/center 并避开重名；标准名称预设、基线对齐、水平居中；选择工具可框选/Shift 多选、对齐/分布/删除；名称在图层内唯一。矢量锚点模式下隐藏标记锚点并忽略其命中，避免两套锚点互相干扰。
- 选择工具保留节点直接编辑：点击节点/手柄、Shift 多选、框选节点与标记锚点、拖动、方向键、Delete；双击路径进入 A 工具。
- 双击线段用 de Casteljau 精确分割；双击组件跳转引用字形。

## 7.1 AI 批量风格设计

- AI 采用 OpenAI 兼容 `chat/completions`；主进程负责请求，渲染进程只通过 IPC 传入字符列表、类别、UPM、字族、风格描述、本机测量指标和可选的示例渲染图。**不发送字体轮廓或字体文件**。
- API 配置保存在 `userData/ai-config.json`；API Key 默认只保留在内存；用户显式勾选「在本机钥匙串记住 Key」后才通过 Electron `safeStorage` 加密保存，渲染进程只能拿到 `hasKey`，不会读回明文。safeStorage 不可用时只保留在内存。
- Base URL 只允许 HTTPS，或 localhost/127.0.0.1/::1 的 HTTP；拒绝 URL 凭据和重定向；60s 超时、取消、一次 429/5xx 重试。
- AI 返回严格 JSON 风格方案：
  `weight`（0..1，0.5=参考）、`width`（0.85..1.15）、`slant`、`verticalScale`、`baselineShift`、`tracking`；全部 clamp，非法字段拒绝应用。
- 本地生成：
  - 从 `referenceFont` 取 Noto/Roboto 参考轮廓；
  - `clipper-lib` 做字重 offset（正负 delta，闭合孔洞）；
  - 仿射宽度/倾斜/纵向/基线，按目标 advance 居中；
  - 结果预览只存在内存，应用时一次 `updateProject` 事务：替换 contours/width、清空 components/anchors、`edited=true`，并记录 `meta.ai`。
- 目标范围：未绘制/未编辑/当前筛选/自定义；`.notdef`、空格、无参考字跳过；最多 60；默认不覆盖已有轮廓，覆盖需确认；仅当前主控。
- 样本学习：
  - 从当前主控选择 1–6 个已绘制字形；默认优先已编辑字形/当前字形，最多 24 个候选展示。
  - `styleAnalyzer` 用样本与 Noto/Roboto 参考的净面积、周长估计笔画，聚合宽/高/advance/基线比例中位数；纯几何，不依赖 DOM。
  - `metricsToStylePlan` 生成本地兜底方案；无 Key 或 AI 失败时仍可应用，样本目标会自动排除。
  - 可选把样本渲染为 1024×512 白字黑底 PNG montage；默认关闭，只有用户勾选才发送。OpenAI 兼容服务拒绝图片时主进程自动回退纯指标请求。
  - AI 请求携带 `mode:"examples"`、`metrics`、`exampleLabels`，图片为 data URL；仍然只接收字符/指标/图像，不上传轮廓。
  - 应用记录 `meta.ai.learnedFrom` 与 `metrics`；应用后自动预览和一次撤销，许可归属沿用 Noto/Roboto OFL。
- 由于参考轮廓来自 OFL 字体，应用时补全 `font.copyright/license` 归属；用户导出时仍受 OFL 和保留名约束。
- AI 方案 API 费用由用户账户承担；应用不自动重复调用。`GF_AI_MOCK=1` 仅供 e2e，生产不启用。

### 自动实时预览

- `CompileController` 继续对 project/location 变化做 85/115/180ms 自动编译，不提供手动编译按钮。
- UI 新增 `previewMode: auto|custom` 和 `lastAiChars`：
  - auto 文本优先最近 AI 批次字符，否则当前字形字符，再拼项目示例文本；
  - 手动输入切换 custom，点击「自动」恢复；
  - AI 应用后设置 auto + `lastAiChars`，并由 App 调度 `schedule(0)` 立即刷新；
  - 自动文本仅改 UI，不触发额外编译；项目变化仍按原调度编译。

### 字偶间距实时预览

- `KerningView` 的数字输入、滑块和表格输入共享 `KerningValueInput`；合法输入立即调用 `setKerning(..., {history:false})`。
- 聚焦/拖动开始一个历史事务，失焦/释放提交；一次调整只产生一个撤销步骤。
- `KerningPairPreview` 使用 `resolvedContours` 和 `effectiveContours` 直接绘制当前主控的真实轮廓，按字宽/kerning 放置右字形，并显示基线、advance 与 kerning 区间；不依赖浏览器字体加载。
- 底部实时预览条仍使用现有真实 TTF 编译路径；两者使用同一项目数据。
- 项目 schema、GPOS/kern 导出和主控插值不变。

## 8. 持久化 / IPC

- `project:new/open/open-path/save/load-sample`、`font:import/export`、`library:seed`（白名单种子字体，参考层复用）、`ai:config:get/save`、`ai:test`、`ai:generate`、`ai:cancel`、`project-library:list/add/update/touch/remove/pick`、`autosave:write/read/clear`、`recent:*`、`app:reveal`、`window:set-title`。
- 项目库索引：`userData/project-library.json`；移除只删索引，除非显式使用「移到废纸篓」。
- 保存：`tmp → rename`，旧文件写 `.bak`；返回新路径与时间。
- 自动保存：项目变化后 1.8s 写 `userData/autosave.json`（>1500 字形 3.5s，>5000 字形 7s；含 sourcePath、savedAt、projectName）；显式保存后清除；启动时读取并显示恢复横幅。
- e2e 用 `GF_USER_DATA` 隔离数据目录，`GF_IMPORT_PATH` / `GF_EXPORT_PATH` / `GF_SAVE_PATH` / `GF_OPEN_PATH` 跳过原生对话框；`GF_SHOT_JS` 在截图前执行断言脚本。
- 菜单通过 `menu:command` 发送到 renderer；最近项目在菜单动态生成；文件关联写入 Info.plist，`open-file` 事件打开路径。

## 9. 性能与验证

- 示例 96 字形编译 3–10ms；1326 字形约 28ms；中文字库 4533 字形（28 个示例轮廓）约 20–25ms；完整 GB2312 7540 字符约 250ms（本机 Apple Silicon）。
- 单主控的 `Layer` 对象使用 WeakMap 缓存三次→二次编码；未编辑字形的重复编译不重复转换。多主控插值产生新图层，按最近主控回退时仍可命中缓存。
- 侧栏按行窗口化、概览按行窗口化；缩略图懒绘制（IntersectionObserver）；画布 requestAnimationFrame 脏标记绘制。4533/7540 字形项目仍可滚动、搜索和编辑。
- 单元测试覆盖几何/插值/TTF/项目/字库/编辑状态/参考字体选择/AI 风格方案与偏移/样本测量/圆角/形状/布尔/锚点/路径编辑；e2e 覆盖真实预览、导出、保存/打开、导入、拖拽撤销、主题、自动保存、标准字参考/字体框线、已编辑/未编辑筛选、AI 批量设计与样本学习（mock provider）、圆角、画布工具栏、形状/布尔、路径选择/线段弯曲/路径删除、锚点组编辑与项目库。
- 独立校验：fontTools（表、cmap、字距、所有 glyf 反编译）、CoreText（CTFontManager 加载）、Chromium FontFace。
- 导出与预览共享同一个 `compileProject` 调用路径；e2e 断言预览字体字节与导出字节来自同一编译结果。

## 10. 已知技术债 / 后续

- GPOS mark-to-base（锚点导出）、GPOS 字距导入、可变字体导出未实现。
- 全量轮廓 CJK 项目初次克隆和大文件 IPC 仍有成本。手动保存保留缩进，自动保存使用紧凑 JSON。
- 兼容性报告缓存不可变字形的逐项结果，汇总仍需遍历字序。
- 撤销快照在极大项目上内存增长；可切换为命令式撤销。
- 项目库缓存文件引用、摘要和小型矢量样张。
- 可增加 UPM 变更时的全局缩放（已有）、字偶类对（ClassDef）、插件/脚本系统。
- 当前为 Electron 壳；若未来 Swift 工具链恢复，可复用 TS 字体引擎，用 AppKit 重写外层窗口/菜单。


## 11. 0.13.0 任务生命周期

项目替换会递增会话编号。后台任务按序执行，以最后成功同步的快照为差分基准。预览与保存共享一份镜像，避免常驻两份大字库。预览返回 TTF 可转移缓冲区和 SHA-256。渲染进程在加载 FontFace 前后检查会话、版本、项目引用和插值位置。导出保持同步 API。

线程错误、响应不匹配或超时会重建一次并发送全量快照，连续失败时回退本地计算。业务错误由界面报告。手动保存完成仅清除同一会话、同一快照的脏标记。不同预览版各自使用独立目录，测试时 GF_USER_DATA 优先。


## 12. 0.14.0 工作区

外观偏好、左右栏宽度、预览高度及各面板可见性保存在当前用户目录下的 localStorage（gf.workspace）。专注模式只临时隐藏面板。分隔条通过指针捕获与动画帧合并更新，画布监听容器变化并补偿中心偏移。组件样式在 studio.css 中统一。

项目库索引可包含 specimen 字段，保存首个主控的简化 SVG 路径。无轮廓或旧记录使用文字样本。项目文件 schema 保持不变。运行 node scripts/ui-check.mjs 检查布局和工作区操作。


## 13. 0.15.0 项目主页与编辑器

普通启动进入项目主页。App 分别管理首次启动、工作区和从工作区返回首页三种状态。返回时工作区仍然挂载，通过 inert 暂停输入。继续编辑复用现有会话。替换项目递增会话号，重新建立画布控制器。文件打开按序号丢弃晚到的结果，自动恢复流程优先于 Finder 传来的待打开路径。

主进程在成功打开或保存后接收项目摘要。在 prefs.json 的 recent 数组中，specimen、familyName、glyphCount 和 masterCount 可缺省。首页只读取索引，项目库按需检查文件是否存在。样张取首个主控的实际轮廓，使用非零环绕填充，路径过长时回退到文字。独立数据目录为 Type Foundry Preview 0.15。

theme.ts 同时供 Canvas、缩略图和样式表使用。home.css 负责首页，studio.css 负责编辑器、工具与弹窗。工作区在 52 px 顶栏下使用 44 px 工具栏，工具参数与路径操作由右侧属性栏承载。隐藏属性栏后按需浮动显示。

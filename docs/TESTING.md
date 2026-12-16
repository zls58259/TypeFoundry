# 测试与验收

## 一键命令

```bash
npm ci
npm run build
npm test          # 核心单元测试（Node 直接执行 TS）
npm run typecheck # tsc --noEmit
npm run e2e       # Electron 端到端 + 截图 + fontTools 校验
node scripts/home-check.mjs        # 首页、导航、备份、缓存和隔离目录
node scripts/ui-check.mjs          # 布局、专注、面板、预览及键盘
node scripts/check-kerning-fill.mjs # 字偶叠印与字腔
node scripts/perf.mjs dist          # 三种字库的拖动、预览与自动保存
npm run ct-validate -- <font.ttf>   # CoreText 独立校验
```

fontTools 校验需要项目内 `.venv`：

```bash
python3 -m venv .venv
.venv/bin/pip install fonttools
.venv/bin/python scripts/validate-font.py <font.ttf>
```

## 单元测试覆盖

| 文件 | 覆盖 |
|---|---|
| `tests/geometry.test.ts` | 三次分割、包围盒、方向/面积、最近点、插入节点、二次近似误差、变换 |
| `tests/interpolate.test.ts` | 主控区间、图层插值、兼容回退、兼容性报告、字距插值 |
| `tests/project.test.ts` | Roboto 解析、示例双主控 96/96 兼容、确定性编译、表清单、序列化往返、第二主控导入 |
| `tests/model.test.ts` | 重命名/删除引用、UPM 缩放 |
| `tests/library.test.ts` | 字符集数量/解析、中英文字库创建、Noto/Roboto 种子、覆盖率、自定义字符集、项目体积与 cmap |
| `tests/store-library.test.ts` | 批量补字、按字符添加/选中、关联预设、起始字形选择 |
| `tests/anchor.test.ts` | 标记锚点组微调、对齐、分布、全选、删除与选择清理 |
| `tests/path-editing.test.ts` | 线段弯曲/平滑手柄、闭合尾段、断开路径、路径移动/删除/反转、节点类型切换 |
| `tests/canvas-aids.test.ts` | 新库/示例种子未编辑状态、图层编辑标记、撤销恢复、旧项目回退判定 |
| `tests/reference-font.test.ts` | Noto/Roboto 自动选择、参考轮廓与宽度缩放、无编码/缺字返回空 |
| `tests/ai-style.test.ts` | AI JSON 解析/clamp、偏移/仿射生成、孔洞、目标选择、自动预览文本、批量撤销/许可归属 |
| `tests/tooltip.test.ts` | 提示卡下方/上方翻转、水平 clamp、极小视口、工具栏文案完整性 |
| `tests/style-analyzer.test.ts` | 样本笔画/宽高/字距/基线测量、多样本中位数、无参考跳过、本地方案范围 |
| `tests/corner-rounding.test.ts` | 直角/锐角/钝角/凹角圆角、45% 限制、弯曲相邻段/端点跳过、半径插值、项目取整 |
| `tests/shapes.test.ts` | 矩形/圆角矩形、椭圆、多边形边数、线条厚度、拖拽归一化 |
| `tests/boolean-ops.test.ts` | 合并/减去/交集/排除、开放路径/数量错误、圆角形状布尔 |
| `tests/kerning-layout.test.ts` | 正/负字偶位移、画布边界、零宽/空字形布局 |

## e2e 用例（`scripts/e2e.mjs`）

当前共 36 个 `runCase`，截图输出到 `artifacts/e2e/`。按功能分组如下：

1. 启动、示例加载、实时预览字体已加载、SHA-256 存在。
2. 拖动插值到 700，实时编译为 Bold。
3. 概览 / 字距视图截图。
4. 导出 TTF，fontTools 校验（96 字形、95 cmap、12 字距对）；同时断言预览哈希 == 同参数重新编译哈希。
5. 保存 → 新实例打开，项目路径与字族名一致。
6. 导入 Roboto Bold 为新项目：96 字形、1 主控、编译成功。
7. 导出对话框、命令面板、浅色主题、新建字库对话框截图。
8. Canvas 合成指针拖动节点 → 位置改变 → 撤销恢复。
9. 自动保存写入 → 新实例启动出现恢复横幅截图。
10. 通过 UI 新建中文常用字库：4533 字形、3755 汉字、示例轮廓 ≥20、活动字形「永」、编译 ok。
11. 中文字库概览：虚拟列表只渲染可见卡片（<200 个 DOM 卡片，而项目 4533 字形）。
12. 中文字库导出：fontTools 通过（3755 个汉字 codepoint、全部 glyf 可反编译）、CoreText 加载字族 `E2E CN Library`。
13. 中文字库保存 → 新实例打开：字库元数据、示例轮廓、当前字形与编译状态恢复。
14. 钢笔：点击开放轮廓末端继续，`Delete` 删除最后节点，标记锚点工具（M）点击+拖动创建锚点。
15. 矢量锚点：`A` 单击路径只选中不插点；拖动线段改变手柄；双击线段加点；双击锚点切换平滑/直角。
16. 路径编辑：选择工具选中路径并整条移动；双击路径进入 A；Delete 删除路径；撤销恢复；Inspector 路径操作按钮。
17. 画布辅助：中文空白字显示 UPM 方框与 Noto 参考轮廓；切换框线/透明度，状态 ready。
18. 编辑分类：新库 0 已编辑；改字宽后 1 已编辑；筛选只剩目标字；撤销恢复 0。
19. AI 批量设计（mock provider）：打开弹窗 → 生成方案 → 预览 → 应用 → 自动预览/编译 → 撤销。
20. 工具栏提示：悬停选择/钢笔/锚点显示名称、快捷键和简介；离开/Esc 隐藏。
21. AI 学习补全（mock provider）：选择样本 → 查看本地指标 → 可选示例图片 → AI 方案 → 补全空白字 → 样本不覆盖 → 自动预览/撤销。
22. 圆角：选中尖角 → 拖动圆角手柄 → 数值/全路径范围 → 编译/导出 → `⌥` 拖动角点 → 撤销。
23. 画布工具栏：左侧选择/锚点/钢笔/形状/布尔；顶部参数栏；右侧路径/锚点操作。
24. 形状与布尔：拖拽矩形/椭圆/多边形/线条，选两条路径合并/交集/减去，撤销。
25. 实时字距：输入/滑块/表格内联编辑 → Canvas 预览 → 编译 → 撤销。
26. 标记锚点组编辑：选择工具拖动已选标记锚点移动整组、Shift 点击加选、画布框选、多选水平居中。
27. 项目库：保存项目 → 添加当前项目 → 退出重开 → 从项目库打开；从磁盘添加第二个项目 → 移除库条目，确认文件仍保留。

e2e 使用隔离的 `GF_USER_DATA`，通过 `GF_IMPORT_PATH` / `GF_EXPORT_PATH` / `GF_SAVE_PATH` / `GF_OPEN_PATH` / `GF_PROJECT_LIBRARY_PICK_PATH` 跳过原生对话框；AI 用例使用 `GF_AI_MOCK=1` 返回固定方案，不发起真实网络请求；截图输出到 `artifacts/e2e/`。中文字库用例通过 main 的 `library:seed` 读取内置 Type Foundry CN Seed 与 Roboto 种子。

## 独立字体校验

- **fontTools**：解析全部表、cmap、GPOS/kern 字距数量、所有 glyf 字形反编译；`scripts/validate-font.py` 在失败时退出非零。汉字 codepoint ≥100 时自动按 CJK 规则检查（抽查「永/一/世」轮廓，不要求拉丁 A 或字距）。
- **macOS CoreText**：`tools/ct_validate.m` 用 `CTFontManagerCreateFontDescriptorsFromData` 加载；`tools/run-ct-validate.sh` 本机编译运行。
- **Chromium / Electron**：预览与导出后字体均由 `FontFace(ArrayBuffer)` 加载；e2e 断言 `document.fonts` 中 `GFPreview*` 状态为 `loaded`。
- 示例导出已验证：Type Foundry Sample Regular / Bold 在 fontTools、CoreText 与 Chromium 中均正常。
- 中文字库验证：4533 字形、3755 汉字、cmap format 12 覆盖 4532 字符；导出 158KB；fontTools 与 CoreText 均通过。完整 GB2312 7540 字符（示例轮廓）编译约 250ms，fontTools 通过。

## 手工验收清单

- [ ] 双击 `.app` 启动；首次加载 Type Foundry Sample，标题显示示例标签。
- [ ] 画布拖节点、缩放/平移、双击线段插点；`⌘Z` 撤销。
- [ ] 用钢笔画一个开放轮廓，点开放末端继续一笔，Shift 点击测试 45° 约束；绘制中 Delete 删除最后一点；点回起点闭合。
- [ ] `A` 单击路径线段只选中路径；拖动线段弯曲；拖动闭合路径内部移动整条路径；双击线段加点；双击锚点切换平滑/直角。
- [ ] 选中路径后 Delete 删除，撤销恢复；右侧路径操作开/闭、反转、断开、删除可用。
- [ ] `V` 单击路径选中并拖动；双击路径进入 A；`M` 标记锚点工具点击并拖动放置锚点，检查自动吸附、top/bottom/center 命名与名称预设。
- [ ] 选择工具 Shift 点击多个标记锚点、在空白处框选，拖动其中一个锚点检查整组移动；拖动中按 Shift 检查水平/垂直约束。
- [ ] 多选标记锚点后检查左/中/右、上/中/下对齐与水平/垂直分布；方向键微调、Delete 删除。
- [ ] 保存项目后 `⌥⌘O` 添加当前项目；退出重开项目库仍在；从磁盘添加第二个项目、移除条目，确认文件没有删除。
- [ ] `⌘N` 新建中文常用字库；检查 4533 字形、3755 汉字、覆盖率 28/4532 左右；概览虚拟滚动流畅。
- [ ] 在字库页补齐缺失字符、按字符添加、跳到下一个未绘制、切换「仅显示未绘制」。
- [ ] 空白汉字画布显示字身框、UPM 字面框和 Noto 低透明参考字；调节参考来源/透明度，关闭再打开框线。
- [ ] 新库种子字形「已编辑 0」；修改一个字的字宽/轮廓后变为「已编辑 1」，撤销恢复；侧栏与字库页筛选结果一致。
- [ ] AI 服务配置：填写 OpenAI 兼容 base URL/模型/Key，测试连接；Key 文件为密文，项目 JSON 中不含 Key。
- [ ] AI 批量设计：选未绘制中文，输入风格，生成方案，预览 1–5 个字，应用到字库；预览自动显示生成字符，编译 ok，⌘Z 整批撤销。
- [ ] 自动实时预览：编辑字形/切字后预览自动更新；手动输入切 custom，点「自动」恢复跟随。
- [ ] 文本输入：在搜索框、字族名、AI Key/模型、预览文本中输入；用系统 `⌘C/⌘V/⌘A/⌘Z/Delete` 编辑文本，不误触画布复制/粘贴/全选/撤销/删除。
- [ ] 依次悬停绘图工具、AI、视图、主控/插值、网格/框线/参考层、主题、预览、缩放、项目库、导入/导出，检查名称+快捷键+简介；键盘聚焦工具也应显示，Esc 隐藏。
- [ ] 学习模式：画 1–3 个汉字，打开 AI →「学习已设计字形」，查看样本/指标；无 Key 时应用本地测量方案；有 Key 时生成 AI 方案，补全空白字，样本不被覆盖。
- [ ] 圆角：选中直角/锐角/钝角/凹角，拖动圆角手柄或 `⌥` 拖动角点；输入数值，点「本路径全部角」；确认画布、预览、导出均为圆角，撤销可恢复。
- [ ] 画布工具栏：左侧工具选择、顶部参数栏、右侧路径操作；AI 显示英文；创建矩形/椭圆/多边形/线条并做布尔运算。
- [ ] 实时字距：输入不按 Enter 预览立即变化；拖动滑块连续变化；表格同步；撤销一次恢复整次调整。
- [ ] 中文字库导出 TTF，用 fontTools 与 CoreText 校验；保存后重新打开，字库元数据与示例轮廓保留。
- [ ] 插值滑杆从 400 到 700，预览字形逐渐变粗；编译状态始终 ok。
- [ ] 概览热图中字母/数字有节奏值；双击卡片回到画布。
- [ ] 字距视图拖动数值，预览 AV 字距变化；导出后字距生效。
- [ ] `⌘S` 另存为；关闭后重新打开，数据一致。
- [ ] 导入 Roboto Regular 为新项目；再导入 Bold 作为第二主控（UPM 一致时）。
- [ ] `⌘E` 选择 Regular/Bold/当前插值位置导出；在 Font Book 中可安装，浏览器可预览。
- [ ] 工具栏主题切换；浅色主题下画布与面板可读。
- [ ] 强退应用后再次启动，出现自动保存恢复横幅。
- [ ] `npm test`、`npm run e2e` 全绿。

## 已知未覆盖

- 无自动化 Windows/Linux（目标平台为 macOS）。
- 未覆盖全量轮廓 CJK 的交互性能、数万字形、CFF/OTF、可变字体。
- 路径编辑未覆盖布尔运算、路径连接/合并、vector network。
- 标准参考层固定 Noto/Roboto，不支持导入任意参考字体或参考偏移/旋转/独立缩放。
- AI 测试只覆盖 mock provider；真实供应商的网络、模型 JSON 兼容、配额/计费和限流需另行联调。
- AI 结果不保证设计质量；仅提供风格参数和基于标准字的可编辑矢量，不是自由手绘。
- 项目库只做文件引用；文件移动/重命名后需要重新添加；未自动生成项目缩略图。
- 中文字库默认只带约 28 个示例字/标点轮廓；完整轮廓模式的项目体积/自动保存延迟未做压力基准。
- 未做 Apple 公证；Gatekeeper 首次打开可能需要右键。


## 0.15 本地回归

使用 `GF_TEST_PYTHON` 可指定安装了 fontTools 的 Python。应用打包后，可以把 .app 路径作为 `scripts/smoke-app.mjs`、`scripts/home-check.mjs` 和 `scripts/check-kerning-fill.mjs` 的参数。测试在临时用户目录中执行。隐藏窗口的键盘测试通过 Chromium 模拟焦点，发送 Tab 并检查焦点轮廓。AI 回归使用本地测试响应。

用 `node scripts/review-shots.mjs <0.14 的 dist 路径>` 在同一台 Mac 测量新旧画布尺寸。用 `node scripts/perf.mjs <dist 路径>` 运行单次拖动基准，统计 100 次合成指针移动对应的动画帧间隔。预览耗时取放开指针后编译哈希变化的时间。maxGap 取自动保存预计触发时间前 200 毫秒至其后 4500 毫秒间的最长帧间隔，包含系统调度。自动化结果受刷新率、负载和缓存影响。

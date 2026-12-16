# 项目文件格式（`.typefoundry` v1）

UTF-8、可读 JSON，两个空格缩进。项目不内嵌二进制资源；直接保存轮廓与元数据。

## 顶层

```jsonc
{
  "schema": "typefoundry/project",
  "version": 1,
  "meta": {
    "name": "Type Foundry Sample",
    "createdAt": "2026-11-26T09:23:41.580Z",
    "modifiedAt": "2026-11-26T09:23:41.580Z",
    "appVersion": "0.12.0",
    "sampleText": "Hamburgefontsiv",
    "isSample": true,
    "library": {
      "presetId": "chinese-common",
      "presetLabel": "中文常用字库（一级字）",
      "charsetCount": 4532,
      "seed": "noto-sample",
      "createdAt": "2026-11-26T09:23:41.580Z"
    },
    "ai": {
      "styleName": "Modern Screen",
      "description": "AI 辅助批量风格",
      "plan": {
        "weight": 0.62,
        "width": 1.02,
        "slant": 0,
        "verticalScale": 1,
        "baselineShift": 0,
        "tracking": 0
      },
      "model": "deepseek-chat",
      "source": "noto",
      "glyphCount": 24,
      "appliedAt": "2026-11-27T00:00:00.000Z",
      "learnedFrom": ["永", "国"],
      "metrics": {
        "count": 2,
        "strokeRatio": 1.08,
        "widthRatio": 1.02,
        "heightRatio": 1.01,
        "advanceRatio": 1.02,
        "baselineDelta": 0,
        "categories": ["Han"],
        "sources": ["noto"]
      }
    }
  },
  "font": {
    "familyName": "Type Foundry Sample",
    "styleName": "Regular",
    "version": "Version 3.015; 2026",
    "copyright": "…",
    "designer": "…",
    "license": "SIL OFL 1.1 …",
    "unitsPerEm": 2048,
    "ascender": 1900,
    "descender": -500,
    "capHeight": 1456,
    "xHeight": 1082,
    "italicAngle": 0
  },
  "masters": [
    { "id": "m_xxx", "name": "Regular", "weight": 400 },
    { "id": "m_yyy", "name": "Bold", "weight": 700 }
  ],
  "instances": [
    { "id": "i_xxx", "name": "Regular", "styleName": "Regular", "weight": 400 },
    { "id": "i_yyy", "name": "Medium", "styleName": "Medium", "weight": 550 }
  ],
  "glyphOrder": [".notdef", "space", "A", "B"],
  "glyphs": {
    "A": {
      "name": "A",
      "unicodes": [65],
      "category": "Letter",
      "export": true,
      "edited": true,
      "layers": {
        "m_xxx": {
          "width": 1336,
          "contours": [
            {
              "id": "ct_xxx",
              "closed": true,
              "nodes": [
                { "x": 100, "y": 0, "inX": 0, "inY": 0, "outX": 30, "outY": -10, "type": "corner" }
              ]
            }
          ],
          "components": [
            {
              "id": "cp_xxx",
              "ref": "acutecomb",
              "a": 1, "b": 0, "c": 0, "d": 1, "e": 120, "f": 1440
            }
          ],
          "anchors": [
            { "id": "an_xxx", "name": "top", "x": 520, "y": 1200 }
          ]
        }
      }
    }
  },
  "kerning": [
    {
      "left": "A",
      "right": "V",
      "values": { "m_xxx": -96, "m_yyy": -110 }
    }
  ]
}
```

## 规则

- **坐标系**：字体单位，y 向上，基线 `y=0`；`unitsPerEm` 通常 1000 或 2048。
- **节点**：on-curve 点 `(x, y)`；`inX/inY`、`outX/outY` 是相对该点的手柄偏移。若相邻两个节点的out/in手柄均为零，则线段为直线，否则为三次贝塞尔。
- **段**：第 `i` 节点到第 `i+1` 节点；闭合轮廓的最后节点与第一个节点之间也有一条段。开放轮廓没有该闭合段。
- **轮廓**：`closed` 表示是否闭合；节点数建议 ≥2。导出时外侧轮廓顺时针、洞逆时针（非零填充）。
- **图层**：每个字形必须包含每个主控 ID 的图层；缺失层在加载时自动补空层。字宽 `width` 是 advance width（≥0）。
- **组件**：`ref` 是字形名（必须存在）；`a,b,c,d,e,f` 是 2×3 仿射：
  `x' = a*x + c*y + e`，`y' = b*x + d*y + f`。循环引用在编译时被检测并跳过。
- **锚点**：名称在插值中用于匹配；不同主控名称集合不一致会降低兼容性。
- **unicode**：十进制 codepoint 数组，0..0x10FFFF，不含代理区；同一 codepoint 在导出时只保留先出现字形。
- **category**：`Han`（CJK 统一表意文字）、`Letter`、`Number`、`Punctuation`、`Symbol`、`Mark`、`Separator`、`Other`。
- **meta.ai**（可选）：最近一次 AI 批量应用的来源记录。只保存风格方案、模型名、参考来源、数量、字体许可归属，以及样本学习时使用的 `learnedFrom` 和本机测量 `metrics`；**不保存 API Key、完整 prompt、示例图片或供应商响应**。`learnedFrom/metrics` 是可选的，旧项目无需迁移。
- **meta.library**（可选）：字库字符集元数据。`presetId` 指向内置预设（`english-basic` / `english-extended` / `chinese-gb2312` / `chinese-common` / `blank`）；`seed` 可为 `none`、`custom`、`roboto`、`noto-sample`、`noto-full`。自定义字符集用 `customCodepoints` 保存完整 codepoint 数组（预设字符集从代码推导，不重复写入）。
- **kerning**：每条对每条主控一个整数；缺失主控值按 0 处理；导出前按当前插值位置混合。
- **glyphOrder**：导出 glyph ID 顺序；`.notdef` 总在最前；`export=false` 不写入字体。
- **edited**：可选布尔值。新字库的种子/空白字形写 `false`，用户修改轮廓、字宽、锚点或组件后置 `true`；旧文件缺失时按是否有内容回退，不影响打开/导出。
- **形状/布尔**：矩形、椭圆、多边形、线条都写入普通 `Contour`；布尔结果也是普通闭合轮廓。没有新增项目字段或 schema 版本；开放路径、形状默认参数属于 UI 状态。
- **Node.cornerRadius**（可选）：字体单位的尖角圆角内缩值；0/缺失表示尖角。仅对类型为 `corner` 且两侧相邻段都是直线的节点生效；渲染、插值和 TTF 导出使用圆角后的临时轮廓。保存时取 3 位小数。
- **坐标精度**：保存时四舍五入到 3 位小数；TTF 导出时坐标取整。
- **UPM 变更**：UI 修改 `unitsPerEm` 时会把所有坐标、手柄、锚点、字宽、组件位移、字距与垂直度量按比例缩放，保持视觉大小。
- **未知字段**：当前版本忽略未知字段；`version` 不为 1 时拒绝打开，留作迁移入口。

## 自动保存

自动保存写在本机应用数据目录（不在项目旁边）：

```
~/Library/Application Support/Type Foundry/autosave.json
```

结构：

```jsonc
{
  "json": "<完整项目 JSON 字符串>",
  "sourcePath": "/path/to/project.typefoundry"  // 或 null
  "savedAt": 1795685331539,
  "projectName": "Type Foundry Sample"
}
```

启动时优先显示「恢复上次编辑」。选择继续编辑后保留待保存状态。忽略备份或成功保存对应快照后才清除恢复文件。最近项目与项目库中的矢量样张仅写入本机应用数据目录。

## 兼容性 / 迁移

- 新文件扩展名为 `.typefoundry`，schema 为 `typefoundry/project`。
- 旧版 `.fontclub`（schema `fontclub/project`）和 `.glyphforge`（schema `glyphforge/project`）可以直接打开；加载时会规范化为新 schema，保存时以新 schema 写回，并在覆盖前生成 `.bak`。旧版应用不能读取升级后的项目。
- 版本 1 是首个公开格式；`meta.library` 是 v0.2 增量字段，旧项目没有它也能打开，只是没有覆盖率面板。
- 中文字库默认只把示例字/标点的种子轮廓复制进项目；完整 GB2312 的空白字形也逐字保存，以保证字符映射与字宽可移植。种子字体本身不内嵌在 `.typefoundry` 中。
- 超大 CJK 字符集导出时，若 cmap format 4 超过 16 位长度上限，TTF 只写 format 12；Chromium、CoreText、fontTools 均支持。
- 导入 TTF 得到的是本项目格式（三次曲线），不是 UFO/`.glyphs`。
- 导出的 TTF 是快照，不包含项目中的组件结构、锚点或主控（除非以后实现 mark 特性）。

export type ToolInfo = {
  label: string;
  shortcut?: string;
  description: string;
};

export const TOOL_INFO: Record<string, ToolInfo> = {
  select: {
    label: "选择",
    shortcut: "V",
    description: "选择并移动节点、路径和组件；拖动字宽线调整宽度；双击路径进入锚点编辑。",
  },
  pen: {
    label: "钢笔",
    shortcut: "P",
    description: "点击加点、拖拽出弧线；点击开放轮廓末端继续；点回起点闭合。",
  },
  anchor: {
    label: "锚点",
    shortcut: "A",
    description: "单击路径选中；拖线段弯曲；拖节点/手柄编辑；选中角点后拖圆角手柄，或按住 ⌥ 拖动角点。",
  },
  mark: {
    label: "标记锚点",
    shortcut: "M",
    description: "放置 GPOS 标记锚点并拖动；自动吸附，Shift 可多选。",
  },
  component: {
    label: "组件",
    shortcut: "C",
    description: "放置引用其他字形的组件；双击组件打开被引用的字形。",
  },
  ai: {
    label: "AI 批量设计",
    shortcut: "⌘I",
    description: "配置 OpenAI 兼容接口，批量生成可编辑的标准字风格字形。",
  },
  rectangle: {
    label: "矩形",
    shortcut: "R",
    description: "拖拽创建矩形；按住 Shift 等比，按住 ⌥ 从中心绘制。在参数栏设置圆角。",
  },
  ellipse: {
    label: "椭圆",
    shortcut: "E",
    description: "拖拽创建椭圆；按住 Shift 创建正圆，按住 ⌥ 从中心绘制。",
  },
  polygon: {
    label: "多边形",
    shortcut: "G",
    description: "拖拽创建多边形；参数栏设置 3–24 条边。",
  },
  line: {
    label: "线条",
    shortcut: "L",
    description: "拖拽创建可填充的线宽矩形；参数栏设置厚度。",
  },
};

export const TOOLBAR_INFO: Record<string, ToolInfo> = {
  editor: { label: "编辑", shortcut: "⌘1", description: "在当前字形的画布中编辑轮廓。" },
  overview: { label: "概览", shortcut: "⌘2", description: "以虚拟网格查看字库和节奏热图。" },
  kerning: { label: "字距", shortcut: "⌘3", description: "编辑字偶对和字距预览。" },
  master: { label: "编辑主控", description: "选择当前编辑的主控；插值只影响预览位置。" },
  interp: { label: "插值", description: "在多个主控之间预览字体重量；不改变当前编辑主控。" },
  grid: { label: "网格", description: "显示或隐藏画布网格。" },
  frame: { label: "字体框线", description: "显示字身框和汉字 UPM 字面框。" },
  reference: { label: "标准字参考", description: "在字形下方显示低透明度 Noto/Roboto 参考轮廓。" },
  theme: { label: "主题", description: "切换深色或浅色界面。" },
  preview: { label: "自动预览", shortcut: "⌘P", description: "显示或隐藏自动实时预览条。" },
  "zoom-out": { label: "缩小", shortcut: "⌘-", description: "缩小画布。" },
  "zoom-in": { label: "放大", shortcut: "⌘+", description: "放大画布。" },
  fit: { label: "适配", shortcut: "0", description: "让当前字形适配画布。" },
  "project-library": {
    label: "项目库",
    shortcut: "⌥⌘O",
    description: "打开项目库，管理已保存项目和磁盘上的项目。",
  },
  import: { label: "导入 TTF", description: "导入 TTF 作为新项目或第二主控。" },
  export: { label: "导出 TTF", shortcut: "⌘E", description: "导出当前实例或插值位置为 TTF。" },
  command: { label: "命令面板", shortcut: "⌘K", description: "搜索并执行字库、编辑、视图命令。" },
};

export function info(id: string): ToolInfo {
  return TOOL_INFO[id] ?? TOOLBAR_INFO[id] ?? { label: id, description: "" };
}

export type BooleanInfo = {
  label: string;
  description: string;
};

export const BOOLEAN_INFO: Record<string, BooleanInfo> = {
  union: { label: "合并", description: "把两条或多条闭合路径合并为一条外轮廓。" },
  subtract: { label: "减去", description: "以第一条选中路径为底，减去其余路径。" },
  intersect: { label: "交集", description: "保留所有选中路径共同覆盖的区域。" },
  exclude: { label: "排除", description: "保留只被奇数条路径覆盖的区域（XOR）。" },
};

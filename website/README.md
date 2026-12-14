# Type Foundry 官网

纯静态暗色官网，无构建依赖，无外部 CDN、字体或追踪脚本。视觉为黑/炭灰 + 荧光绿，
主背景使用「永」字轮廓、钢笔锚点和控制手柄组成的 SVG 图纸。

## 本地预览

在项目根目录：

```bash
npm run site
```

打开 <http://127.0.0.1:4173/website/>。

默认下载地址指向 `../release/` 中的 v0.14.0 产物。发布到静态托管前，请修改
[`site-config.js`](site-config.js) 中的 `downloadDmg`、`downloadZip`、`checksum` 和 `siteUrl`。

## 检查

```bash
npm run check:site
```

检查本地图片/脚本/样式、必备 section、下载按钮、SEO 元数据和外部资源。

## 部署

把 `website/` 和 `release/` 中的下载文件部署到同一个站点根目录，或把
`site-config.js` 中的下载 URL 替换为 CDN 地址。网站必须通过 HTTPS 提供服务。

需要保留 `assets/` 目录；`og.jpg` 为 1200×630 分享图。

## 设计与版权

- 页面使用 Type Foundry 自己的深色产品截图和图标。
- 深色截图由应用自身截图生成，没有用户项目数据。
- `assets/yong-blueprint.svg` 从 `assets/seed/TypeFoundryCNSSeed-Regular.ttf` 的
  `U+6C38` 提取轮廓和钢笔锚点，字体参考来自 Noto Sans SC / SIL OFL 1.1；
  可用 `.venv/bin/python scripts/make-yong-blueprint.py` 重新生成。
- 页面不使用 Canva / Affinity 的品牌资产、页面截图、字体或文案；页面仅参考编辑式产品展示布局。
- 页面不显示 Canva / Affinity 关联说明或页脚许可文案；素材来源仅记录在本 README 中。
- 字体全部使用系统字体，不下载 Web Font。

## 深色截图

`assets/` 中的编辑器、字距、AI、圆角、工具栏提示和插值截图均在应用深色主题下重新截取。
替换截图时保持 1440×900，可避免版式变化。

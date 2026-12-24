# Range Rush 在 MAKEGAME 上的展示

![Range Rush 横版分享图](range-rush-share.jpg)

## 打包

在游戏仓库根目录运行以下命令。普通静态站继续用 `npm run build`。两个构建都可以直接从源码重建，无需重新生成图片。

```sh
npm ci
npm test
npm run build:makegame
```

`dist-makegame/` 中的路径相对于主站根目录。只发布其中的增量文件，保留旧文件供缓存中的入口使用。先传图片、CSS 和脚本，确认资源可达后再更新游戏入口和各语言的详情页。沿用主站现有的统计注入和索引设置。

| 位置 | 发布路径 | 用途 |
| --- | --- | --- |
| 游戏 | `game/range-rush/` | 横屏和竖屏菜单、96 像素标签页图标、游戏资源 |
| 首页和推荐位 | `static/images/gallery/icons/range-rush.webp` | 384 × 384 图标，沿用站点的圆角 |
| 详情页 | `static/images/gameplay/range-rush/<lang>.webp` | 第 9 关实机画面，1008 × 672。每页只引入一种语言 |
| 分享卡片 | `static/images/gameplay/range-rush-share.jpg` | 1200 × 630，供 Open Graph 和 Twitter 使用 |
| 兼容旧入口 | `static/images/gameplay/range-rush-20261205.webp` | 540 × 960 中文触屏实机图 |

## 详情页

如果主站使用模板生成页面，请在 Range Rush 的输出中按下表设置字段，保持其他游戏不变。截图语言代码与 [游戏语言列表](../i18n.js) 一致。默认中文页使用 `zh`，菲律宾语页使用 `fil`。卡片与结构化数据使用绝对网址。

| 字段 | 值 |
| --- | --- |
| `.game-screenshot img` | 对应语言的实机图，宽 1008 高 672，替代文字使用当地语言的游戏名及“真实游戏画面” |
| `og:image`、`twitter:image`、`VideoGame.image` | 横版分享图 |
| `og:image:width`、`og:image:height`、`og:image:alt` | 1200、630、当地语言的游戏名 |
| `VideoGame.screenshot` | 与详情页相同的本地化实机图 |

如需升级仍引用旧竖图的静态导出，可用仓库自带的转换工具。将第一条路径换成包含 `games/range-rush/index.html` 和 `en/games/range-rush/index.html` 等文件的主站导出根目录。第二条路径是新建的暂存目录。

```sh
node tools/makegame-pages.mjs ../site-export ../range-rush-pages
```

该命令只读取主站导出的 21 个详情页，在新目录中写入同路径文件。会检查页面地址和旧版图片字段，若模板已经变化，请直接对照上表更新模板。发布前对比差异，确认保留主站其他改动。发布后检查首页图标、详情截图、分享图片和播放按钮，在手机旋转屏幕后确认菜单封面切换正常。

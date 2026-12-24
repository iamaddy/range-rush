# 王牌靶场 · Range Rush

[中文](#中文) · [English](#english) · [MIT](LICENSE)

![Range Rush gameplay](screenshot.jpg)

## 中文

在沙色院落里挑战 30 关，或在 60 秒内冲击最高分。身体命中 4 枪、爆头 1 枪。3 秒内连续击倒靶人，击杀奖励最多翻到 4 倍。连射后坐力有固定轨迹，可以练习压枪。

- 三章分别是训练场、移动靶和精英考核。每关分三档星级，一星即可解锁下一关。
- 有限时得分、有限弹药和限时清场，后续加入多靶、横移、远距、会躲的靶、重甲和仅限爆头。误伤蓝色人质扣 150 分。
- 闯关、挑战和每日奖励都可以赚金币。商店有 8 款枪皮肤，只改外观。
- 存档保存在当前浏览器、当前站点的 `gd:range:v2` 下。兼容旧进度。浏览器禁用存储时仍可游玩，关闭页面后无法保留新进度。

### 操作

| 操作 | 电脑键鼠 | 触屏 |
| --- | --- | --- |
| 瞄准 | 移动鼠标。未锁定时拖动，或用方向键，按住 Shift 可微调 | 拖动场景 |
| 开火 | 左键，或空格 / F。按住连射 | 轻触打一发，按住开火按钮连射 |
| 开镜 | 按住右键，或用 A / E 切换 | 点开镜按钮 |
| 换弹 | R | 点换弹按钮 |
| 暂停与继续 | Esc 暂停，P 暂停或继续 | 右上角暂停 |
| 全屏 | G 或首页全屏按钮，需浏览器支持 | 首页全屏按钮，需浏览器支持 |

鼠标锁定需要浏览器允许。切出页面或失去锁定时游戏暂停。设置内可更改灵敏度、辅助瞄准、音乐、音效、震动和画质。触屏默认开辅助瞄准。自动画质只动态缩放 3D 画布，准星与界面独立渲染。

### 本地运行与部署

仓库已带可直接运行的静态资源和本地 Three.js 引擎。请使用 HTTP 服务，ES 模块无法通过直接双击 HTML 正常加载。

```sh
python3 -m http.server 8000
```

打开 [localhost:8000](http://localhost:8000/)。浏览器需要支持 WebGL、WebAssembly 和 ES 模块。无需 Node.js 即可游玩。发布时建议用 Node.js 22.12+ 或 24 和 npm 生成精简目录。

```sh
npm ci
npm run build
python3 -m http.server 8000 --directory dist
```

部署 `dist/` 内的文件即可，必须保留相对目录和许可证。也可从仓库根目录直接托管源码。服务端为 JS、CSS、JSON、HTML 开启 Brotli 或 gzip。带哈希的文件可长期缓存，`index.html`、未带哈希的脚本与语言表应重新验证。

横屏和竖屏菜单使用独立构图。浏览器按当前比例和解码能力挑选一张 AVIF 或 WebP。主站的图标、21 种语言的实机截图和分享卡片由 `npm run build:makegame` 单独打包，详见 [MAKEGAME 发布说明](makegame/README.md)。

| 参数 | 用途 |
| --- | --- |
| `?lang=en` | 强制语言。缺省依次尝试浏览器语言和英语，中文用 `zh` |
| `?cdn=0` | 所有资源都从当前站点加载，适合本地或禁止外部资源的宿主 |
| `?cdn=1` | 在 HTTP 环境也测试固定版本的 jsDelivr 资源 |
| `?q=1` | 固定原生像素密度，单边上限 4096。小数可指定相对密度 |

嵌入时让 iframe 占满可用区域，原生适配窗口大小和横竖屏。允许全屏。若使用 sandbox，并且需要鼠标锁定，请在宿主明确允许 `allow-pointer-lock`。当前 MAKEGAME 旧版同源播放器会固定成 9:16，`viewport.js` 只对匹配该游戏路径和结构的旧版播放器应用兼容样式。宿主改为自适应后可移除兼容逻辑。

### 实现

| 文件 | 负责的部分 |
| --- | --- |
| `index.html`、`shell.css` | 可独立显示的菜单、弹窗、触屏操作和载入提示 |
| `game.js`、`shared.js` | 关卡、计分、出靶、射速、后坐力和主循环。新增关卡可扩展 `STAGE_ROWS`，星级取自 `STAR_TABLE` 或 `autoStars()` |
| `range.js`、`courtyard.js` | 三章光照、雾、天空、地形、靶场、骨骼动画、射线命中与反馈 |
| `armory.js`、`skins.js`、`effects.js` | 第一人称枪械、换弹、装备、烟雾与弹壳 |
| `hands.js`、`glove-cloth.js` | 第一人称手部模型、握持姿势、腕部与袖口、接触阴影和手套纹理 |
| `controls.js`、`viewport.js`、`hud.js` | 输入、分辨率与瞄准界面 |
| `delivery.js`、`scene-assets.js`、`packed.js` | 版本固定、文件校验、同源回退、核心与可选素材分批解码 |
| `sound.js`、`shell.js` | 事件音效、Web Audio 混音、存档、震动和页面切换 |
| `i18n.js`、`lang/*.json` | 21 种语言。中文原文是翻译键，新增文字需保留变量名 |

可选的激励广告接口为 `window.GameAds = { rewarded: () => Promise<boolean> }`。仅在宿主提供接口、当局有奖励时显示翻倍按钮。

### 验证与素材维护

```sh
npm test
npx playwright install chromium
npm run test:browser
npm run test:layout
npm run check:cdn
```

手部回归测试直接读取打包后的枪模，检查手掌和五指与护木、握把、弹匣的距离，以及换弹过程中的手腕转动和弹匣跟随。更换枪模时，请同步核对 `hands.js` 中以毫米为单位的手型和接触位置。

浏览器测试可通过 `CHROMIUM` 指定现有可执行文件。先构建再设置 `WEB_ROOT=dist`，可验收发布目录。测试覆盖 30 关、挑战模式、连射资源上限、触屏横竖屏、鼠标锁定和降级、声音、加载中取消、CDN 回退以及 WebGL 错误。布局测试覆盖 21 种语言的 5 个菜单和 12 种窗口大小。CDN 检查单独运行，需要 curl 和网络。

若要比较旧版，先在另一目录检出 `c581bee`，然后运行 `npm run benchmark -- /path/to/old-checkout 3`。使用相同的 Chromium 软件渲染和本地 gzip 服务，关闭缓存与音频，模拟下行 10 Mbps、延迟 60 ms。旧版 Three.js 由相同 npm 版本镜像，新版使用 `dist/` 与 `?cdn=0`。结果反映此测试条件下菜单可操作和首帧提交的时间。真实网络与 GPU 会有差异。

在浏览器性能面板中查看本地时间标记。游戏不上传这些数据。

- 加载与回退包括 `range:menu`、`range:renderer`、`range:core`、`range:decoded`、`range:ready`、`range:details` 和 `range:cdn-fallback`。
- 每局记录点击开始 `range:start-request`、开始模拟 `range:play`、首帧提交 `range:first-frame`、首次有效开火 `range:first-shot` 和结算 `range:result`。只保留最近一局。取消等待、放弃本局或没有开枪时会缺少相应步骤。

发布版内置默认英文表，省去一次网络往返。其他语言加载失败或超时会回退到内置英文，未构建的源码回退到中文字串。更新翻译后请重新构建。

调试时可查看 `window.app`、`window.game` 和 `window.STAGES`。

原始 CC0 模型、贴图和天空保留在仓库。打包产物包含 6 个 Meshopt GLB、9 张 WebP 和低分辨率 HDR 光照探针。总计 1,875,734 字节，开局所需的 6 个文件为 938,928 字节。其余细节随后补齐，节省流量模式会跳过部分装饰。数字仅指 3D 资源。

- `npm run engine` 重新打包 `vendor/engine.js` 与相邻许可证。
- `npm run assets` 重新生成 `assets/packed/`、`packed.js` 与字体。更改源文件后，清理工作树中已不在清单内的旧哈希文件。重新构建前确认目标平台的字节数和哈希。
- HTTPS 默认从 jsDelivr 的完整提交 SHA 读取数据文件。当前版本固定在 [6c25a3e](https://github.com/iamaddy/range-rush/commit/6c25a3eca369e9d3c3e0520717887a27f4e94e2d)。文件长度或可用时的 SHA-256 前 12 位十六进制校验不符、失败或超时都会回退同源。
- 更新素材需先让包含新素材的提交可访问，再将其 40 位 SHA 写入 `delivery.js`，执行 `npm run check:cdn`。若合并方式改写了提交历史，发布前重新确认固定地址可解析。不要把 CDN 指向浮动分支。

## English

Range Rush is a static, first-person target game in a sandstone courtyard. Play 30 campaign levels or race the 60-second clock. Four torso hits or one headshot drop a standard target. Chain kills within three seconds for a multiplier up to ×4. Avoid blue hostages. The eight weapon finishes are cosmetic. Progress stays in local storage.

### Play and run

- First-person gloves use a shared procedural material. Both hands change pose during the reload. The geometry tests check contact against the shipped weapon mesh.
- Desktop supports mouse look, left-button fire, right-button sights, R to reload, Esc to pause, P to pause or resume and G for fullscreen. If pointer lock is unavailable, drag or use the arrow keys, hold Shift for precision, fire with Space or F, and toggle sights with A or E.
- On a touchscreen, drag to aim, tap for one shot or hold Fire. Aim and reload have separate buttons. Aim assist, sensitivity and quality are adjustable.
- Serve the checkout over HTTP with `python3 -m http.server 8000`. The runtime is checked in. Use `npm ci` and `npm run build` to publish only the contents of `dist/` under any static URL prefix.
- HTTPS requests the versioned 3D data from jsDelivr and falls back to matching local files. Use `?lang=en&cdn=0` to stay entirely on the current origin. The game code, Three.js, audio and fonts are local. The menu is available while the first six assets and shaders load.
- Run `npm test`, `npm run test:browser`, `npm run test:layout` and optionally `npm run check:cdn`. The browser tests need Chromium. The Chinese section above lists build, benchmark and release instructions.

### 素材与许可证 · Credits and licenses

- Code is [MIT](LICENSE). Models and source textures are CC0. The soldier is **Low Poly Modern Soldier** by erik90mx. The soldier and AK-47 are from [OpenGameArt](https://opengameart.org/). Crates, barrel, jerrycan, wall and floor textures and HDR source are from [Poly Haven](https://polyhaven.com/).
- The original music and recordings in `assets/sfx/` were generated with ElevenLabs. The mixer adds synthesized event cues. The icon, menu art and social card were generated with OpenAI image generation. Gameplay screenshots were captured in the running game.
- Three.js r160 and meshoptimizer are distributed under their [Three.js](vendor/three-LICENSE.txt) and [meshoptimizer](vendor/meshoptimizer-LICENSE.txt) MIT licenses. [Teko](assets/fonts/teko-LICENSE.txt) and [Barlow Condensed](assets/fonts/barlow-condensed-LICENSE.txt) are distributed under the SIL Open Font License.

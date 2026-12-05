# 🎯 60 秒靶场 · Range Rush

[中文](#中文) · [English](#english)

<p align="center"><img src="screenshot.jpg" width="300" alt="60 秒靶场"></p>

---

## 中文

“游戏拆解”短视频里拆过的一个游戏，做成了能玩的网页小游戏。整个游戏就是一个 `index.html`，用 [Three.js](https://threejs.org/) r160 渲染；物理、碰撞、手感反馈和音效都是手写的，没有物理引擎，也没有构建步骤。

**玩法**：第一人称打靶。身体 4 枪、爆头 1 枪，连杀翻倍。靶人会越来越远、开始横移。

**操作**：手机竖屏：拖动瞄准，屏幕按钮开火 / 开镜 / 换弹。电脑：点开始后锁定鼠标，移动鼠标瞄准、左键开火、右键开镜、`R` 换弹、`Esc` 暂停；如果浏览器不让锁定鼠标，就拖动画面瞄准，`空格` / `F` 开火，`A` 开镜。最高分保存在浏览器本地（localStorage）。

**里面拆到的零件**：射线判定、固定弹道后坐力（可以压枪）、连射散布、分部位碰撞盒、命中提示、击杀停顿。

### 本地运行

用到了 ES Module 和 import map，要通过 HTTP 打开，直接双击 HTML 不行：

```bash
python3 -m http.server 8000
```

然后打开 <http://localhost:8000/>。Three.js 从 jsDelivr CDN 加载，第一次打开需要联网。URL 加 `?q=1` 强制满分辨率渲染（默认按屏幕大小自动降分辨率）。

### 代码结构

`index.html` 只有一个文件，样式和菜单在前，脚本按编号分成 10 段，每段开头有 `═══ N. … ═══` 分隔注释：

1. 外壳（画质、最高分、暂停 / 静音）
2. 常量
3. WebAudio 合成音效
4. 程序化贴图
5. 粒子
6. 靶人
7. 靶场（射线检测、后坐力、准星）
8. 游戏规则和难度表 `LEVELS`
9. 画面叠加（得分、计时、换弹圈）
10. 输入和主循环

调试时可以在控制台里用 `window.app` 和 `window.game` 查看状态。

想调难度，改 `LEVELS`（距离、横移速度、散布）和 `PTS`（各部位得分）。

### 部署

纯静态文件，放到 GitHub Pages、Netlify、Vercel 或任何静态托管都可以。

### 许可证

[MIT](LICENSE)

---

## English

A game from a Chinese short-video series that breaks down how games are made, rebuilt as a playable browser game. The whole game is one `index.html` rendered with [Three.js](https://threejs.org/) r160. Physics, collision, game feel and sound are hand-written: no physics engine, no build step.

**How to play**: First-person target range. 4 body shots or 1 headshot; chained kills multiply. Targets move farther away and start strafing.

**Controls**: Phone (portrait): drag to aim, on-screen buttons to fire / aim down sights / reload. Desktop: after Start the mouse is locked; move to aim, left click to fire, right click to aim down sights, `R` to reload, `Esc` to pause. If pointer lock isn't available, drag to aim and use `Space` / `F` to fire, `A` to aim down sights. Best scores are stored in your browser (localStorage).

**What's inside**: hitscan rays, a fixed recoil pattern you can control, spray bloom, per-part hitboxes, hit markers, kill hit-stop.

### Run locally

It uses ES modules and an import map, so serve it over HTTP (opening the file directly won't work):

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. Three.js loads from the jsDelivr CDN, so the first load needs a network connection. Add `?q=1` to force full-resolution rendering (by default it scales with the screen).

### Code layout

Everything is in `index.html`: styles and menus first, then a script split into 10 numbered sections, each opened by a `═══ N. … ═══` divider comment:

1. shell (render quality, best score, pause / mute)
2. constants
3. WebAudio synthesized sounds
4. procedural textures
5. particles
6. target dummies
7. range (raycast hits, recoil, crosshair)
8. game rules and the `LEVELS` difficulty table
9. HUD overlay (score, timer, reload ring)
10. input and main loop

In the console, `window.app` and `window.game` expose the live state for debugging.

To tune difficulty, edit `LEVELS` (distance, strafe speed, bloom) and `PTS` (points per body part).

### Deploy

Static files only: GitHub Pages, Netlify, Vercel or any static host.

### License

[MIT](LICENSE)

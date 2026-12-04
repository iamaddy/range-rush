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

`index.html` 从上到下：样式 → 菜单 → 外壳（画质、最高分、暂停 / 静音）→ 常量 → 物理（不依赖渲染，可以无头模拟）→ WebAudio 合成音效 → 程序化贴图 → 粒子 → 场景 → 游戏规则和难度表 → 输入 → 主循环。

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

`index.html` reads top to bottom: styles → menus → shell (render quality, best score, pause / mute) → constants → physics (render-independent, can run headless) → WebAudio synthesized sounds → procedural textures → particles → scene → game rules and difficulty table → input → main loop.

To tune difficulty, edit `LEVELS` (distance, strafe speed, bloom) and `PTS` (points per body part).

### Deploy

Static files only: GitHub Pages, Netlify, Vercel or any static host.

### License

[MIT](LICENSE)

# 🎯 王牌靶场 · Range Rush

[中文](#中文) · [English](#english)

<p align="center"><img src="screenshot.jpg" width="300" alt="王牌靶场"></p>

---

## 中文

“游戏拆解”短视频里拆过的一个射击游戏，做成了完整的网页小游戏。用 [Three.js](https://threejs.org/) r160 渲染；射线判定、后坐力、受击反馈都是手写的，没有构建步骤。场景和视频里一样：沙色院落训练场、士兵靶人、第一人称 AK，模型和贴图都是 CC0 素材，放在 `assets/` 里。

**玩法**：第一人称打靶。身体 4 枪、爆头 1 枪（头盔会被打飞），3 秒内连续击杀分数翻倍（双杀、三杀……最多 ×4）。

**内容**

- **闯关**：30 关分 3 章（训练场 / 移动靶 / 精英考核），每关 3 星目标，过关解锁下一关。关卡类型有限时得分、子弹有限、限时清场三种，难点逐步加入：
  - 同时出 2~3 个靶人，画面外的用屏幕边上的箭头指出来
  - 横移、远距离、连射散布
  - 会躲的靶：头上有倒计时条，没打倒就缩回去了
  - 人质：穿蓝衣服，打中扣分
  - 重甲（打身体只有一半伤害）、只算爆头
- **60 秒挑战**：最早的玩法，60 秒内越来越远、越来越快，挑战最高分。
- **金币和皮肤**：闯关和挑战都能赚金币，商店里 8 款枪皮肤（迷彩、赤龙、霓虹、黄金……只改外观）。每日登录奖励，连续登录奖励更多。
- **手感**：命中“×”、伤害数字、击杀停顿、头盔飞出、镜头抖动、弹壳、手机震动。触屏有辅助瞄准（准星压在敌人身上会变“粘”、并跟着横移），设置里可关，灵敏度三档可调。
- **音效和音乐**：真实录音质感的枪声、弹壳、换弹、命中、爆头音效和背景音乐，设置里可分别开关。
- 每章一种光线：白天、黄昏、傍晚。

**操作**：手机竖屏：拖动瞄准，轻点打一发，右下角按住连射，开镜 / 换弹按钮。电脑：开始后锁定鼠标，移动鼠标瞄准、左键开火、右键开镜、`R` 换弹、`Esc` 暂停；如果浏览器不让锁定鼠标，就拖动画面瞄准，`空格` / `F` 开火，`A` 开镜。进度保存在浏览器本地（localStorage）。

**里面拆到的技巧**：射线判定、固定弹道后坐力（可以压枪）、连射散布、分部位碰撞盒、命中提示、击杀停顿。

### 本地运行

用到了 ES Module 和 import map，要通过 HTTP 打开，直接双击 HTML 不行：

```bash
python3 -m http.server 8000
```

然后打开 <http://localhost:8000/>。Three.js 从 jsDelivr CDN 加载，第一次打开需要联网。URL 加 `?q=1` 强制满分辨率渲染（默认按屏幕大小自动降分辨率）。

### 代码结构

- `shell.js`：这个系列几个游戏共用的部分，包括存档、音频播放（音效 + 背景音乐 + 闪避）、震动、激励广告接口、页面切换。
- `i18n.js` + `lang/*.json`：多语言（21 种，与 makegame.store 一致）。中文原文就是键，`tr('第 {n} 关', { n })` 查表并替换占位符；静态标签写 `data-t`。语言按 `?lang=` → 浏览器语言 → 英文的顺序选择。加一句文案时，在各个 `lang/<代码>.json` 里补上同样的键即可，缺的键会直接显示中文。
- `shell.css`：共用的页面样式（首页、选关、结算、商店、设置）。
- `index.html`：游戏本身，脚本按编号分成 11 段，每段开头有 `═══ N. … ═══` 分隔注释：
  1. 外壳（画质、存档字段）
  2. 常量（弹匣、射速、部位伤害、弹道路线 `PATTERN`）
  3. 音效（`assets/sfx/` 里的音频，按事件挑选）
  4. 贴图和模型（canvas 画的靶纸 / 弹孔 / 火光、枪皮肤，加载 `assets/` 里的素材，给士兵上色摆姿势）
  5. 粒子
  6. 靶人（士兵模型 + 看不见的分部位碰撞盒，人质换色，缩回去的动画）
  7. 靶场（院落场景、第一人称枪、射线检测、准星、靶人头上的标记）
  8. 关卡表 `STAGE_ROWS`、星级 `STAR_TABLE`、60 秒挑战难度表 `CHALLENGE`、开火、后坐力、出靶、辅助瞄准
  9. 画面叠加（得分、星级进度、计时、击杀飘字）
  10. 页面（首页、选关、关卡说明、结算、商店、设置、每日奖励）
  11. 输入和主循环

调试时可以在控制台里用 `window.app`、`window.game`、`window.STAGES` 查看状态。

想加关卡，往 `STAGE_ROWS` 里加一行；星级门槛不在 `STAR_TABLE` 里的话由 `autoStars()` 按难度估算。现有 30 关的星级是用一个自动瞄准机器人每关跑 5 次校准的。

### 接入广告（可选）

宿主页面（小程序壳、App WebView）提供 `window.GameAds = { rewarded: () => Promise<boolean> }`，结算页就会出现“看广告 · 奖励翻倍”按钮。没有这个对象时按钮不显示，游戏完全一样。

### 部署

纯静态文件，放到 GitHub Pages、Netlify、Vercel 或任何静态托管都可以。

### 素材

`assets/` 里的模型和贴图都是 CC0（公有领域），可以随意使用：

- 士兵：“Low Poly Modern Soldier”，作者 erik90mx，来自 [OpenGameArt](https://opengameart.org/)
- AK-47 高模：来自 [OpenGameArt](https://opengameart.org/)
- 木箱、军用木箱、油桶、油罐、墙面 / 地面贴图、HDR 天空：来自 [Poly Haven](https://polyhaven.com/)

士兵的迷彩、头盔、持枪姿势是代码里加的（`prepSoldier()`）。

音效和背景音乐（`assets/sfx/`）用 ElevenLabs 生成。

### 许可证

代码：[MIT](LICENSE)。模型和贴图：CC0，见上。

---

## English

A shooting game from a Chinese short-video series that breaks down how games are made, rebuilt as a complete browser game. Rendered with [Three.js](https://threejs.org/) r160; hitscan, recoil and hit feedback are hand-written, no build step. The scene matches the video: a sandstone courtyard range, soldier targets and a first-person AK, built from CC0 models and textures in `assets/`.

**How to play**: First-person target range. 4 body shots or 1 headshot (which knocks the helmet off); kills within 3 seconds chain into a multiplier (double kill, triple kill… up to ×4).

**What's in it**

- **Campaign**: 30 levels in 3 chapters, 3 stars each, unlocked in order. Timed, limited-ammo and clear-the-range levels, adding as you go: 2–3 targets at once (edge arrows point to off-screen ones), strafing, distance, spray bloom, targets that duck away when their timer runs out, blue-shirted hostages that cost points, heavy armor and headshot-only rounds.
- **60-second challenge**: the original mode; targets get farther and faster. Chase a high score.
- **Coins and skins**: earn coins in both modes, spend them on 8 cosmetic gun skins. Daily login reward with a streak bonus.
- **Feel**: hit markers, damage numbers, kill hit-stop, flying helmets, screen shake, shell casings, haptics. Touch aim assist (sticky crosshair that follows strafing targets) can be turned off; three sensitivity levels.
- **Sound**: recorded-style gunshots, casings, reloads, hits, headshots and a music loop, each with its own toggle.
- One lighting mood per chapter: day, golden hour, dusk.

**Controls**: Phone (portrait): drag to aim, tap for a single shot, hold the fire button for full auto, plus aim and reload buttons. Desktop: the mouse locks after Start; move to aim, left click to fire, right click to aim down sights, `R` to reload, `Esc` to pause. Without pointer lock, drag to aim and use `Space` / `F` to fire, `A` to aim. Progress is stored in your browser (localStorage).

### Run locally

It uses ES modules and an import map, so serve it over HTTP:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/>. Add `?q=1` to force full-resolution rendering.

### Code layout

`shell.js` / `shell.css` are shared across the games in this series (save data, audio, haptics, rewarded-ad hook, screens). `index.html` is the game itself in 11 numbered sections. Add a level by adding a row to `STAGE_ROWS`; star targets come from `STAR_TABLE` (calibrated with an aim bot, 5 runs per level) or default to `autoStars()`.

The game speaks 21 languages (the same set as makegame.store). The Chinese text is the key: `tr('第 {n} 关', { n })` looks it up in `lang/<code>.json` and fills the placeholders, and static markup uses `data-t`. The language comes from `?lang=`, then the browser, then English. To add a line of text, add the same key to each `lang/<code>.json`; a missing key shows the Chinese.

### Ads (optional)

If the host page provides `window.GameAds = { rewarded: () => Promise<boolean> }`, the result screen shows a "watch an ad to double the reward" button. Without it the button is hidden.

### Assets

Models and textures in `assets/` are CC0: the soldier ("Low Poly Modern Soldier" by erik90mx) and AK-47 from [OpenGameArt](https://opengameart.org/); crates, barrel, jerrycan, wall / ground textures and the HDR sky from [Poly Haven](https://polyhaven.com/). Sound effects and music in `assets/sfx/` were generated with ElevenLabs.

### License

Code: [MIT](LICENSE). Models and textures: CC0, see above.

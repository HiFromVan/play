# play · 协作规则

## 用途
`play.vmadethis.com`：v 做的小游戏和小玩具（2026-12-05 前叫 vmadethis、占用主域名，现主域名是单独的入口页仓库 `vmadethis`，旧路径由那边 301 跳转过来）。纯静态站，用 Cloudflare Workers 的静态资源托管（即新版 Cloudflare Pages）。

## 约定
- 和用户沟通、写文档用简体中文；页面文案用英文（网站对外以英文为主，见上层 ../AGENTS.md）。作品英文名和 home/public/projects.json 保持一致。
- 网站文件只放 `public/`。每个东西一个目录，自带 `index.html`，不依赖构建工具，打开就能跑；共用样式只放 `shared.css`。
- 新加一个东西：建目录 → 页面左上角放 `<a class="back" href="/">` 返回按钮 → 在根目录 `index.html` 的 `ITEMS` 里加一行（type 用 game / toy / other）。
- 每个页面 `<head>` 都要有：apple-touch-icon、manifest、theme-color、apple-mobile-web-app-title（= 主屏幕上显示的名字）、og:* 分享信息（照抄已有页面）；`</body>` 前引用全站统计脚本 `<script src="https://vmadethis.com/t.js" defer></script>`。
- 手机端：键盘提示包在 `<span class="kbd-only">` 里（触屏设备自动隐藏）；用 iPhone 尺寸检查不横向溢出。
- 风格：米白底 `#f6f1e7`、墨黑 `#1d1b18`、橙红 `#ff5a36`，粗黑描边加硬阴影。
- 要同时能用鼠标、键盘、手机触屏玩。

## 目录
```
play/
├── wrangler.jsonc     Cloudflare 部署配置（静态文件只上传 public/）
├── src/worker.js      后端：只有留言板接口
├── schema.sql         D1 数据库 play 的表结构（只有留言 messages）
└── public/            网站本体：这里的所有文件都会公开
    ├── index.html     首页：所有东西的卡片入口
    ├── shared.css     共用样式（含手机端规则）
    ├── icon.svg / favicon.svg / icon-maskable.svg   Logo 源文件（橙底 + 米白描黑的 v + 小星星）
    ├── *.png          由 Logo 渲染的图标：apple-touch-icon(180)、icon-192/512、icon-maskable-512、favicon-32；og.png 是分享预览图
    ├── manifest.webmanifest   添加到主屏幕用的应用清单
    ├── golf/          引力高尔夫：每日一关（按北京时间日期生成，第 1 关 = 2026-12-04），生成时验证存在一杆进洞解
    ├── hehe/          合合：滑动合并游戏（经典 / 斐波那契 / 交通进化 / 生物进化 / 3×3 / 6×6）
    ├── mosquito/      夏夜灭蚊：黑暗里靠立体声找蚊子（Web Audio + StereoPanner），一晚 150 秒，进度存 localStorage
    ├── guestbook/     留言板（便利贴墙，数据在 D1）
    ├── van/           小面包车（跑酷小游戏）
    ├── beats/         叮咚格子：16 步音序器（Web Audio 现场合成，五声音阶），曲谱编码在链接 # 后面，可分享
    ├── gravity/       引力弹弓（改写自 becoming 的 gravity_vis / nbody_vis）
    ├── life/          生命游戏（改写自 becoming 的 conway）
    └── patterns/      斑纹生成器（Gray-Scott 反应扩散，对应 becoming 的 reaction_diffusion）
```

## 留言板
- 公开接口只有 `GET /api/messages`、`POST /api/messages`；看和删留言在主域名后台（vmadethis.com/admin）里做。
- 防刷：同一 IP 30 秒一条、一天 20 条；只存加盐后的 IP 哈希；隐藏字段 `website` 拦机器人。
- 页面上一律用 textContent 渲染留言，不能改成 innerHTML。

## 引力高尔夫的约定
- 关卡生成和 step() 只能用加减乘除和 Math.sqrt（不能用 sin/cos/hypot），否则不同设备可能生成不同的“每日关卡”。
- 改 step() 的物理参数会改变所有历史关卡和别人分享过的成绩，改之前想清楚。

## 后台与统计（不在本仓库）
- 访问统计和后台属于全站，在主域名项目 `../home`（vmadethis.com/admin）；共用规则见 `../AGENTS.md`。
- 本仓库只负责：每个页面引用 `https://vmadethis.com/t.js`；游戏里有意义的事件用 `window.vtrack('名字')` 记录。
- 首页和留言板有英文隐私说明（记录 IP，30 天删除），保留期改了要同步改文案。
- `window.vtrack('名字')` 的事件名是给后台看的，保持中文，不用翻译。

## 命令
- 本地预览（含留言板接口和本地数据库）：
  `npx wrangler d1 execute play --local --file schema.sql` 一次，然后 `npx wrangler dev --local --port 8799 --ip 127.0.0.1`
  （8787 端口本机常被别的程序占用）
- 部署：推送到 GitHub 的 main 分支，Cloudflare Workers Builds 自动构建上线（2026-12-05 起）。本机 `npx wrangler deploy` 仍可用作应急。

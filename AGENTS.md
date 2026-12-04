# vmadethis · 协作规则

## 用途
`vmadethis.com` 的全部内容：v 做的奇奇怪怪的东西（小游戏、小玩具、什么都往里放）。纯静态站，用 Cloudflare Workers 的静态资源托管（即新版 Cloudflare Pages）。

## 约定
- 全程简体中文；页面文案也用中文。
- 网站文件只放 `public/`。每个东西一个目录，自带 `index.html`，不依赖构建工具，打开就能跑；共用样式只放 `shared.css`。
- 新加一个东西：建目录 → 页面左上角放 `<a class="back" href="/">` 返回按钮 → 在根目录 `index.html` 的 `ITEMS` 里加一行（type 用 game / toy / other）。
- 风格：米白底 `#f6f1e7`、墨黑 `#1d1b18`、橙红 `#ff5a36`，粗黑描边加硬阴影。
- 要同时能用鼠标、键盘、手机触屏玩。

## 目录
```
vmadethis/
├── wrangler.jsonc     Cloudflare 部署配置（静态文件只上传 public/）
├── src/worker.js      后端：只处理 /api/*（目前是留言板接口）
├── schema.sql         D1 数据库表结构
└── public/            网站本体：这里的所有文件都会公开
    ├── index.html     首页：所有东西的卡片入口
    ├── shared.css     共用样式
    ├── hehe/          合合：滑动合并游戏（经典 / 斐波那契 / 交通进化 / 生物进化 / 3×3 / 6×6）
    ├── guestbook/     留言板（便利贴墙，数据在 D1）
    ├── van/           小面包车（跑酷小游戏）
    ├── gravity/       引力弹弓（改写自 becoming 的 gravity_vis / nbody_vis）
    ├── life/          生命游戏（改写自 becoming 的 conway）
    └── patterns/      斑纹生成器（Gray-Scott 反应扩散，对应 becoming 的 reaction_diffusion）
```

## 留言板
- 接口只有 `GET /api/messages`、`POST /api/messages`。**故意不做删除接口和管理页面**，网站上不留管理入口。
- 删留言：Cloudflare 后台 → D1 → vmadethis → messages 表里删行；或
  `npx wrangler d1 execute vmadethis --remote --command "DELETE FROM messages WHERE id = <id>"`。
- 防刷：同一 IP 30 秒一条、一天 20 条；只存加盐后的 IP 哈希；隐藏字段 `website` 拦机器人。
- 页面上一律用 textContent 渲染留言，不能改成 innerHTML。

## 命令
- 本地预览（含留言板接口和本地数据库）：
  `npx wrangler d1 execute vmadethis --local --file schema.sql` 一次，然后 `npx wrangler dev --local --port 8799 --ip 127.0.0.1`
  （8787 端口本机常被别的程序占用）
- 部署：`env -u HTTPS_PROXY -u https_proxy npx wrangler deploy`（只上传 `public/`；私有文件绝不能放进 `public/`）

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
├── wrangler.jsonc     Cloudflare 部署配置（只上传 public/）
└── public/            网站本体：这里的所有文件都会公开
    ├── index.html     首页：所有东西的卡片入口
    ├── shared.css     共用样式
    ├── van/           小面包车（跑酷小游戏）
    ├── gravity/       引力弹弓（改写自 becoming 的 gravity_vis / nbody_vis）
    ├── life/          生命游戏（改写自 becoming 的 conway）
    └── patterns/      斑纹生成器（Gray-Scott 反应扩散，对应 becoming 的 reaction_diffusion）
```

## 命令
- 本地预览：`python3 -m http.server 8765 -d public`，打开 http://127.0.0.1:8765/
- 部署：`env -u HTTPS_PROXY -u https_proxy npx wrangler deploy`（只上传 `public/`；私有文件绝不能放进 `public/`）

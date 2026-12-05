// play.vmadethis.com 的后端：静态页面由 public/ 提供，这里只处理 /api/* 和 /admin
//
// 公开接口：
//   GET  /api/messages?before=<id>   最新留言，每次 50 条，before 用来翻页
//   POST /api/messages               发留言 { name, body, color, website(防机器人的隐藏字段) }
//   POST /api/t                      统计：浏览 / 点击（public/t.js 发来）
//
// 后台（必须通过 Cloudflare Access 登录，后端再校验 Access 签发的 JWT；没配置门禁时一律拒绝）：
//   GET    /admin                     后台页面
//   GET    /api/admin/stats?days=7    统计数据
//   DELETE /api/admin/messages/<id>   删留言
//
// 定时任务：每天删除 30 天前的访问记录。
//
// 绑定：DB（D1）。变量：ACCESS_TEAM_DOMAIN（如 xxx.cloudflareaccess.com）、ACCESS_AUD（Access 应用的 AUD 标签）。
// 可选密钥：IP_SALT。本地开发可在 .dev.vars 里设 DEV_ADMIN=1 跳过门禁（线上绝不能设）。

import ADMIN_HTML from './admin.html';

const MAX_NAME = 20;
const MAX_BODY = 300;
const COOLDOWN_MS = 30_000;      // 同一个人 30 秒内只能发一条留言
const DAILY_LIMIT = 20;          // 同一个人一天最多 20 条留言
const PAGE = 50;
const KEEP_DAYS = 30;            // 访问记录保留天数
const DAY = 86_400_000;
const BJ = 8 * 3_600_000;        // 北京时间偏移

const BOT_RE = /bot|crawl|spider|slurp|bingpreview|headless|lighthouse|python|curl|wget|go-http|java\/|httpclient|axios|node-fetch|scrapy|facebookexternalhit|preview/i;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    try {
      if (p === '/admin' || p === '/admin/') return adminPage(request, env);
      if (p.startsWith('/api/admin/')) {
        const who = await verifyAccess(request, env);
        if (!who) return json({ error: '需要登录后台' }, 403);
        if (p === '/api/admin/stats' && request.method === 'GET') return stats(url, env);
        const m = p.match(/^\/api\/admin\/messages\/(\d+)$/);
        if (m && request.method === 'DELETE') return deleteMessage(env, Number(m[1]));
        return json({ error: '没有这个接口' }, 404);
      }
      if (p === '/api/t' && request.method === 'POST') return track(request, env, ctx);
      if (p === '/api/messages' && request.method === 'GET') return list(url, env);
      if (p === '/api/messages' && request.method === 'POST') return create(request, env);
      if (p.startsWith('/api/')) return json({ error: '没有这个接口' }, 404);
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);
      return json({ error: '服务器出错了，等会儿再试' }, 500);
    }
  },

  async scheduled(event, env) {
    await env.DB.prepare('DELETE FROM events WHERE ts < ?').bind(Date.now() - KEEP_DAYS * DAY).run();
  },
};

// ---------------- 留言板 ----------------

async function list(url, env) {
  const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
  const { results } = await env.DB.prepare(
    'SELECT id, name, body, color, created_at FROM messages WHERE id < ? ORDER BY id DESC LIMIT ?',
  ).bind(before, PAGE).all();
  return json({ messages: results, more: results.length === PAGE });
}

async function create(request, env) {
  let data;
  try { data = await request.json(); } catch { return json({ error: '格式不对' }, 400); }

  // 隐藏字段被填了，基本就是机器人：假装成功，不入库
  if (data.website) return json({ ok: true });

  const name = clean(data.name, MAX_NAME) || '匿名';
  const body = clean(data.body, MAX_BODY, true);
  const color = Math.max(0, Math.min(5, Number(data.color) | 0));
  if (!body) return json({ error: '写点什么再发吧' }, 400);

  const now = Date.now();
  const ipHash = await sha(`${env.IP_SALT || 'vmadethis'}:${request.headers.get('CF-Connecting-IP') || 'unknown'}`);
  const recent = await env.DB.prepare(
    'SELECT MAX(created_at) AS last, COUNT(*) AS n FROM messages WHERE ip_hash = ? AND created_at > ?',
  ).bind(ipHash, now - DAY).first();
  if (recent && recent.last && now - recent.last < COOLDOWN_MS) {
    return json({ error: `慢一点，${Math.ceil((COOLDOWN_MS - (now - recent.last)) / 1000)} 秒后再发` }, 429);
  }
  if (recent && recent.n >= DAILY_LIMIT) return json({ error: '今天发得够多了，明天再来' }, 429);

  const row = await env.DB.prepare(
    'INSERT INTO messages (name, body, color, ip_hash, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id, name, body, color, created_at',
  ).bind(name, body, color, ipHash, now).first();
  return json({ ok: true, message: row }, 201);
}

async function deleteMessage(env, id) {
  await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(id).run();
  return json({ ok: true });
}

// ---------------- 统计 ----------------

async function track(request, env, ctx) {
  const done = new Response(null, { status: 204 });
  const ua = request.headers.get('User-Agent') || '';
  if (!ua || BOT_RE.test(ua)) return done;

  let d;
  try { d = JSON.parse(await request.text()); } catch { return done; }
  const type = d.t === 'click' ? 'click' : 'view';
  const path = clean(d.p, 120) || '/';
  if (!path.startsWith('/') || path.startsWith('/admin')) return done;
  const name = type === 'click' ? clean(d.n, 40) || null : null;

  let referrer = null;
  try {
    if (typeof d.r === 'string' && d.r) {
      const host = new URL(d.r).hostname;
      if (host && host !== new URL(request.url).hostname) referrer = host.slice(0, 80);
    }
  } catch { /* 来源不是合法网址就当没有 */ }

  const now = Date.now();
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const day = new Date(now + BJ).toISOString().slice(0, 10);
  const visitor = await sha(`${env.IP_SALT || 'vmadethis'}:${day}:${ip}:${ua}`);
  const cf = request.cf || {};
  const { device, os, browser } = parseUA(ua);

  ctx.waitUntil(env.DB.prepare(
    `INSERT INTO events (ts, type, path, name, referrer, visitor, ip, country, region, city, org, device, os, browser)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(now, type, path, name, referrer, visitor, ip,
    cf.country || null, cf.region || null, cf.city || null, cf.asOrganization || null, device, os, browser).run());
  return done;
}

function parseUA(ua) {
  const device = /iPad|Tablet/i.test(ua) ? '平板' : /Mobi|Android|iPhone/i.test(ua) ? '手机' : '电脑';
  const os = /iPhone|iPad|iOS/i.test(ua) ? 'iOS' : /Android/i.test(ua) ? 'Android' : /HarmonyOS/i.test(ua) ? '鸿蒙'
    : /Windows/i.test(ua) ? 'Windows' : /Mac OS X|Macintosh/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : '其他';
  const browser = /MicroMessenger/i.test(ua) ? '微信' : /QQ\//i.test(ua) ? 'QQ' : /DingTalk/i.test(ua) ? '钉钉'
    : /Edg\//i.test(ua) ? 'Edge' : /Firefox\//i.test(ua) ? 'Firefox' : /UCBrowser/i.test(ua) ? 'UC'
    : /Quark/i.test(ua) ? '夸克' : /Chrome\//i.test(ua) ? 'Chrome' : /Safari\//i.test(ua) ? 'Safari' : '其他';
  return { device, os, browser };
}

async function stats(url, env) {
  const days = Math.max(1, Math.min(KEEP_DAYS, Number(url.searchParams.get('days')) || 7));
  const now = Date.now();
  const todayStart = Math.floor((now + BJ) / DAY) * DAY - BJ;
  const since = todayStart - (days - 1) * DAY;
  const dayExpr = "strftime('%Y-%m-%d', (ts + 28800000) / 1000, 'unixepoch')";
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args);

  const res = await env.DB.batch([
    q("SELECT COUNT(*) AS pv, COUNT(DISTINCT visitor) AS uv FROM events WHERE type = 'view' AND ts >= ?", todayStart),
    q(`SELECT COUNT(*) AS pv, (SELECT COUNT(*) FROM (SELECT DISTINCT ${dayExpr}, visitor FROM events WHERE type = 'view' AND ts >= ?)) AS uv
       FROM events WHERE type = 'view' AND ts >= ?`, since, since),
    q(`SELECT ${dayExpr} AS day, COUNT(*) AS pv, COUNT(DISTINCT visitor) AS uv FROM events WHERE type = 'view' AND ts >= ? GROUP BY day ORDER BY day`, since),
    q("SELECT path, COUNT(*) AS pv, COUNT(DISTINCT visitor) AS uv FROM events WHERE type = 'view' AND ts >= ? GROUP BY path ORDER BY pv DESC LIMIT 20", since),
    q("SELECT COALESCE(referrer, '直接打开') AS referrer, COUNT(DISTINCT visitor) AS uv FROM events WHERE type = 'view' AND ts >= ? GROUP BY 1 ORDER BY uv DESC LIMIT 15", since),
    q("SELECT COALESCE(country, '?') AS country, COALESCE(region, '') AS region, COALESCE(city, '') AS city, COUNT(DISTINCT visitor) AS uv FROM events WHERE ts >= ? GROUP BY 1, 2, 3 ORDER BY uv DESC LIMIT 20", since),
    q("SELECT device AS k, COUNT(DISTINCT visitor) AS uv FROM events WHERE ts >= ? GROUP BY 1 ORDER BY uv DESC", since),
    q("SELECT os AS k, COUNT(DISTINCT visitor) AS uv FROM events WHERE ts >= ? GROUP BY 1 ORDER BY uv DESC", since),
    q("SELECT browser AS k, COUNT(DISTINCT visitor) AS uv FROM events WHERE ts >= ? GROUP BY 1 ORDER BY uv DESC", since),
    q("SELECT path, name, COUNT(*) AS n FROM events WHERE type = 'click' AND ts >= ? GROUP BY 1, 2 ORDER BY n DESC LIMIT 30", since),
    q('SELECT ts, type, path, name, referrer, ip, country, region, city, org, device, os, browser FROM events ORDER BY id DESC LIMIT 100'),
    q('SELECT id, name, body, created_at FROM messages ORDER BY id DESC LIMIT 50'),
  ]);
  const r = i => res[i].results;
  return json({
    days,
    today: r(0)[0], range: r(1)[0], daily: r(2), pages: r(3), referrers: r(4), places: r(5),
    devices: r(6), oses: r(7), browsers: r(8), clicks: r(9), recent: r(10), messages: r(11),
  });
}

// ---------------- 后台门禁 ----------------

async function adminPage(request, env) {
  const who = await verifyAccess(request, env);
  if (!who) {
    return new Response('<!DOCTYPE html><meta charset="utf-8"><title>后台</title><p style="font:16px sans-serif;padding:40px">需要登录后台。（如果你是站长：Cloudflare Access 还没配置好，或者登录已过期。）</p>',
      { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  return new Response(ADMIN_HTML, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  });
}

// 校验 Cloudflare Access 签发的 JWT：签名、签发方、受众、过期时间。任何一项不对都拒绝。
let certCache = { at: 0, keys: [] };
async function verifyAccess(request, env) {
  if (env.DEV_ADMIN === '1') return { email: 'local-dev' };
  const team = env.ACCESS_TEAM_DOMAIN, aud = env.ACCESS_AUD;
  if (!team || !aud) return null;

  const cookie = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  const token = request.headers.get('Cf-Access-Jwt-Assertion') || (cookie && cookie[1]);
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  let header, payload;
  try {
    header = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
  } catch { return null; }
  if (header.alg !== 'RS256') return null;
  if (payload.iss !== `https://${team}`) return null;
  if (!(Array.isArray(payload.aud) ? payload.aud : [payload.aud]).includes(aud)) return null;
  if (!payload.exp || payload.exp * 1000 < Date.now()) return null;

  if (Date.now() - certCache.at > 3_600_000 || !certCache.keys.some(k => k.kid === header.kid)) {
    const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
    if (!r.ok) return null;
    certCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const jwk = certCache.keys.find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  return ok ? { email: payload.email } : null;
}

function b64url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

// ---------------- 工具 ----------------

// 去掉控制字符和首尾空白，压缩多余空行，按字符（不是字节）截断
function clean(value, max, multiline = false) {
  if (typeof value !== 'string') return '';
  let s = value.replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');
  if (multiline) s = s.replace(/\n{3,}/g, '\n\n');
  s = s.trim();
  return [...s].slice(0, max).join('');
}

async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

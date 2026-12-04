// vmadethis.com 的后端：静态页面由 public/ 提供，这里只处理 /api/*
//
// 接口：
//   GET    /api/messages?before=<id>   最新留言，每次 50 条，before 用来翻页
//   POST   /api/messages               发留言 { name, body, color, website(防机器人的隐藏字段) }
//   DELETE /api/messages/<id>          删留言，需要请求头 Authorization: Bearer <ADMIN_TOKEN>
//
// 需要的绑定：DB（D1 数据库）。可选密钥：ADMIN_TOKEN（删留言用）、IP_SALT（IP 哈希的盐）。

const MAX_NAME = 20;
const MAX_BODY = 300;
const COOLDOWN_MS = 30_000;      // 同一个人 30 秒内只能发一条
const DAILY_LIMIT = 20;          // 同一个人一天最多 20 条
const PAGE = 50;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    try {
      if (url.pathname === '/api/messages' && request.method === 'GET') return list(url, env);
      if (url.pathname === '/api/messages' && request.method === 'POST') return create(request, env);
      const m = url.pathname.match(/^\/api\/messages\/(\d+)$/);
      if (m && request.method === 'DELETE') return remove(request, env, Number(m[1]));
      return json({ error: '没有这个接口' }, 404);
    } catch (err) {
      console.error(err);
      return json({ error: '服务器出错了，等会儿再试' }, 500);
    }
  },
};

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
  const ipHash = await hashIp(request.headers.get('CF-Connecting-IP') || 'unknown', env.IP_SALT || 'vmadethis');
  const recent = await env.DB.prepare(
    'SELECT MAX(created_at) AS last, COUNT(*) AS n FROM messages WHERE ip_hash = ? AND created_at > ?',
  ).bind(ipHash, now - 86_400_000).first();
  if (recent && recent.last && now - recent.last < COOLDOWN_MS) {
    return json({ error: `慢一点，${Math.ceil((COOLDOWN_MS - (now - recent.last)) / 1000)} 秒后再发` }, 429);
  }
  if (recent && recent.n >= DAILY_LIMIT) return json({ error: '今天发得够多了，明天再来' }, 429);

  const row = await env.DB.prepare(
    'INSERT INTO messages (name, body, color, ip_hash, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id, name, body, color, created_at',
  ).bind(name, body, color, ipHash, now).first();
  return json({ ok: true, message: row }, 201);
}

async function remove(request, env, id) {
  const token = env.ADMIN_TOKEN;
  const auth = request.headers.get('Authorization') || '';
  if (!token || auth !== `Bearer ${token}`) return json({ error: '没有权限' }, 403);
  await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(id).run();
  return json({ ok: true });
}

// 去掉控制字符和首尾空白，压缩多余空行，按字符（不是字节）截断
function clean(value, max, multiline = false) {
  if (typeof value !== 'string') return '';
  let s = value.replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');
  if (multiline) s = s.replace(/\n{3,}/g, '\n\n');
  s = s.trim();
  return [...s].slice(0, max).join('');
}

async function hashIp(ip, salt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${ip}`));
  return [...new Uint8Array(buf)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

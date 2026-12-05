// play.vmadethis.com 的后端：静态页面由 public/ 提供，这里只处理留言板接口。
//
// 公开接口：
//   GET  /api/messages?before=<id>   最新留言，每次 50 条，before 用来翻页
//   POST /api/messages               发留言 { name, body, color, website(防机器人的隐藏字段) }
//
// 访问统计和后台（看统计、删留言）不在这里，在主域名项目 vmadethis（vmadethis.com/admin）。
// 绑定：DB（D1 play）。可选密钥：IP_SALT。

const MAX_NAME = 20;
const MAX_BODY = 300;
const COOLDOWN_MS = 30_000;      // 同一个人 30 秒内只能发一条留言
const DAILY_LIMIT = 20;          // 同一个人一天最多 20 条留言
const PAGE = 50;
const DAY = 86_400_000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;
    try {
      if (p === '/api/messages' && request.method === 'GET') return list(url, env);
      if (p === '/api/messages' && request.method === 'POST') return create(request, env);
      if (p.startsWith('/api/')) return json({ error: 'Not found' }, 404);
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);
      return json({ error: 'Server error, try again later' }, 500);
    }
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
  try { data = await request.json(); } catch { return json({ error: 'Bad request' }, 400); }

  // 隐藏字段被填了，基本就是机器人：假装成功，不入库
  if (data.website) return json({ ok: true });

  const name = clean(data.name, MAX_NAME) || 'Anonymous';
  const body = clean(data.body, MAX_BODY, true);
  const color = Math.max(0, Math.min(5, Number(data.color) | 0));
  if (!body) return json({ error: 'Write something first' }, 400);

  const now = Date.now();
  const ipHash = await sha(`${env.IP_SALT || 'vmadethis'}:${request.headers.get('CF-Connecting-IP') || 'unknown'}`);
  const recent = await env.DB.prepare(
    'SELECT MAX(created_at) AS last, COUNT(*) AS n FROM messages WHERE ip_hash = ? AND created_at > ?',
  ).bind(ipHash, now - DAY).first();
  if (recent && recent.last && now - recent.last < COOLDOWN_MS) {
    return json({ error: `Slow down — try again in ${Math.ceil((COOLDOWN_MS - (now - recent.last)) / 1000)} s` }, 429);
  }
  if (recent && recent.n >= DAILY_LIMIT) return json({ error: 'That\'s enough notes for today. Come back tomorrow' }, 429);

  const row = await env.DB.prepare(
    'INSERT INTO messages (name, body, color, ip_hash, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id, name, body, color, created_at',
  ).bind(name, body, color, ipHash, now).first();
  return json({ ok: true, message: row }, 201);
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

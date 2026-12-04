-- 留言板的表。初始化：npx wrangler d1 execute vmadethis --remote --file schema.sql
CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  body       TEXT    NOT NULL,
  color      INTEGER NOT NULL DEFAULT 0,
  ip_hash    TEXT    NOT NULL,          -- 只存加盐哈希，用来限制刷屏，不存原始 IP
  created_at INTEGER NOT NULL           -- 毫秒时间戳
);
CREATE INDEX IF NOT EXISTS idx_messages_created ON messages (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_ip ON messages (ip_hash, created_at);

-- 访问统计。记录 30 天后由定时任务自动删除（src/worker.js 的 scheduled）。
CREATE TABLE IF NOT EXISTS events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  ts       INTEGER NOT NULL,      -- 毫秒时间戳
  type     TEXT    NOT NULL,      -- view 浏览 / click 点击
  path     TEXT    NOT NULL,      -- 页面路径
  name     TEXT,                  -- 点击了什么（按钮文字）
  referrer TEXT,                  -- 从哪个网站来的（只存域名）
  visitor  TEXT    NOT NULL,      -- 当日访客指纹：IP+浏览器+日期 的哈希，第二天就变，用来数“多少人”
  ip       TEXT,
  country  TEXT,
  region   TEXT,
  city     TEXT,
  org      TEXT,                  -- 网络运营商
  device   TEXT,                  -- 手机 / 平板 / 电脑
  os       TEXT,
  browser  TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_ts ON events (ts);
CREATE INDEX IF NOT EXISTS idx_events_type_ts ON events (type, ts);

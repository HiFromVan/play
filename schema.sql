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

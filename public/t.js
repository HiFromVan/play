// 访问统计：记录浏览和点击，发给 /api/t。不用 Cookie，不读取页面上填写的内容。
(() => {
  const send = (t, n) => {
    const body = JSON.stringify({ t, p: location.pathname, n, r: document.referrer });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/t', body);
    else fetch('/api/t', { method: 'POST', body, keepalive: true }).catch(() => {});
  };
  send('view');
  // 只记按钮 / 链接 / 带 data-track 的元素上显示的文字，例如“随便来一个”“斐波那契”
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('a, button, [data-track]');
    if (!el) return;
    const name = (el.dataset.track || el.getAttribute('aria-label') || el.textContent || el.title || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (name) send('click', name);
  }, true);
  // 游戏里可以手动记事件：window.vtrack('撞了')
  window.vtrack = name => send('click', String(name).slice(0, 40));
})();

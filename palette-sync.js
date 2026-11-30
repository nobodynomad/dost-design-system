(() => {
  const sheet = document.querySelector('link[rel="stylesheet"][href*="morph/assets/styles/main.css"]');
  if (!sheet) return;
  function showSwatchValues() {
    const theme = getComputedStyle(document.documentElement);
    for (const label of document.querySelectorAll('[data-swatch-token]')) {
      const value = theme.getPropertyValue(label.dataset.swatchToken).trim();
      if (value) (label.querySelector('a') || label).textContent = value.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3').toUpperCase();
    }
  }
  showSwatchValues();
  sheet.addEventListener('load', showSwatchValues);
  if (location.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) return;

  function applyRevision(revision) {
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) return;
    const url = new URL(sheet.href);
    if (url.searchParams.get('palette') === revision) return;
    url.searchParams.set('palette', revision);
    sheet.href = url.href;
  }
  async function checkVersion() {
    try {
      const response = await fetch('/api/palette', { cache: 'no-store' });
      if (response.ok) applyRevision((await response.json()).revision);
    } catch { /* A static copy already contains its saved colors. */ }
  }
  if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel('dost-project-palette');
    channel.onmessage = event => applyRevision(event.data);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
  checkVersion();
})();

/* Built by Olivia — https://discord.gg/ojailbreaks */
(function () {
  'use strict';
  const reference = window.REFERENCE_COMMUNITY;
  const ids = ['streamer-widget-mobile'];
  let latest = reference;
  const badge = '<svg class="badge" aria-label="Trusted" role="img"><use href="#vb"/></svg>';
  function card(data, mobile) {
    const link = document.createElement('a');
    link.className = 'streamer' + (data.live ? ' live' : '') + (data.highlight ? ' highlight' : '');
    link.href = /^https:\/\/www\.tiktok\.com\/@[\w.\-]+(?:\/live)?\/?$/.test(data.href) ? data.href : '#';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const avatar = document.createElement('div');
    avatar.className = 'streamer-avatar';
    const fallback = document.createElement('span');
    fallback.textContent = (data.name || data.handle || '?').slice(0, 1).toUpperCase();
    fallback.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(255,255,255,.2);font:bold 18px Arial,sans-serif;';
    fallback.setAttribute('aria-hidden', 'true');
    avatar.append(fallback);
    const image = document.createElement('img');
    if (data.image.startsWith('https://www.online-dice.com/images/streamers/')) image.src = data.image;
    image.alt = '';
    image.style.position = 'relative';
    image.onerror = () => { image.style.visibility = 'hidden'; };
    image.width = image.height = mobile ? 32 : 50;
    if (data.live) image.className = 'live';
    avatar.append(image);
    if (data.live) {
      const live = document.createElement('div');
      live.className = 'live-indicator';
      live.textContent = 'Live';
      avatar.append(live);
    }
    const nickname = document.createElement('div');
    nickname.className = 'streamer-nickname';
    const name = document.createElement('span');
    name.style.verticalAlign = 'middle';
    name.textContent = data.name;
    nickname.append(name);
    if (data.verified) nickname.insertAdjacentHTML('beforeend', badge);
    const handle = document.createElement('span');
    handle.className = 'streamer-handle';
    handle.textContent = data.handle;
    if (mobile) handle.style.cssText = 'display:inline-block;vertical-align:middle;margin-left:5px';
    nickname.append(handle);
    link.append(avatar, nickname);
    return link;
  }
  function apply(data, stale) {
    if (!data || !Number.isInteger(data.usersOnline) || data.usersOnline < 0 ||
        !ids.every(id => Array.isArray(data.widgets?.[id]) && data.widgets[id].length)) {
      throw new Error('Invalid community feed');
    }
    for (const id of ids) {
      const widget = document.getElementById(id);
      const mobile = id === 'streamer-widget-mobile';
      const heading = document.createElement('h4');
      heading.textContent = 'Our Top Streamers';
      if (mobile) heading.className = 'section-title';
      widget.replaceChildren(heading);
      if (mobile) {
        const close = document.createElement('div');
        close.className = 'close-x';
        close.textContent = 'x';
        close.onclick = () => toggleMobile(false);
        widget.prepend(close);
      }
      for (const entry of data.widgets[id]) widget.append(card(entry, mobile));
    }
    document.getElementById('online-number').textContent = data.usersOnline.toLocaleString();
    const source = document.getElementById('community-source');
    source.textContent = stale ? 'on Online-Dice · reference snapshot' : 'on Online-Dice · updated ' + new Date(data.fetchedAt).toLocaleTimeString();
    source.title = 'Source: ' + data.source + (stale ? '\nLive feed unavailable; saved reference values shown.' : '');
    document.getElementById('user-count').title = source.title;
    latest = data;
  }
  let refreshing = false;
  async function refresh() {
    if (refreshing || !/^https?:$/.test(location.protocol)) return;
    refreshing = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('/api/community', { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('Community feed unavailable');
      const data = await response.json();
      apply(data, Boolean(data.stale));
    } catch (_) { apply(latest, true); }
    finally { clearTimeout(timeout); refreshing = false; }
  }
  apply(reference, true);
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();

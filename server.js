const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const cheerio = require('cheerio');

const app = express();

app.use(cors());
app.use(express.json());

// Add valid keys here — never exposed to the browser
const VALID_KEYS = new Set([
  'mamukavarbozo',
  'kutuylapia',
  'nanetavarbiwo',
  // 'ANOTHER-KEY-HERE',
]);

app.post('/validate-key', (req, res) => {
  const { key } = req.body || {};
  if (!key) {
    return res.status(400).json({ valid: false, error: 'No key provided' });
  }
  if (VALID_KEYS.has(key.trim())) {
    return res.json({ valid: true });
  }
  res.json({ valid: false });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// ---------- SPONSORS SCRAPER ----------
let sponsorsCache = { data: null, expires: 0 };
let sponsorsDebugCache = { data: null, expires: 0 };

async function fetchSponsors(debug = false) {
  const now = Date.now();
  const cache = debug ? sponsorsDebugCache : sponsorsCache;
  if (cache.data && now < cache.expires) return cache.data;

  // Try jina.ai first (bypasses Cloudflare)
  let html;
  try {
    const jinaRes = await fetch('https://r.jina.ai/http://www.online-dice.com/roll-color-dice/4/');
    html = await jinaRes.text();
    if (!html || html.length < 500) throw new Error('Jina response too small');
  } catch (e) {
    console.log('[Sponsors] Jina failed, trying direct:', e.message);
    // Fallback to direct with headers
    const res = await fetch('https://www.online-dice.com/roll-color-dice/4/', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
        'Sec-Ch-Ua': '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
        'Sec-Ch-Ua-Mobile': '?0',
        'Sec-Ch-Ua-Platform': '"Windows"',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-User': '?1',
        'Upgrade-Insecure-Requests': '1'
      }
    });
    html = await res.text();
  }
  const $ = cheerio.load(html);

  // Debug: log what widgets exist
  if (debug) {
    console.log('[Sponsors] Page title:', $('title').text());
    console.log('[Sponsors] All widget IDs:', $('[id*="widget"]').map((i, el) => $(el).attr('id')).get());
    console.log('[Sponsors] All streamer links:', $('a[href*="tiktok"], a[href*="twitch"]').map((i, el) => ({ class: $(el).attr('class'), href: $(el).attr('href') })).get());
  }

  // Try multiple possible widget selectors
  const widgetSelectors = [
    '#streamer-widget-left',
    '#streamer-widget-right',
    '[id*="streamer-widget"]',
    '.streamer-widget',
    '#left-sponsors', '#right-sponsors',
    '#sponsors-left', '#sponsors-right'
  ];

  const parseWidget = ($widget) => {
    if (!$widget || !$widget.length) return [];
    // Try multiple streamer link selectors
    const streamerLinks = $widget.find('a.streamer, a[href*="tiktok"], a[href*="twitch"]').filter((i, el) => {
      const $el = $(el);
      return $el.find('img').length > 0 || $el.find('.streamer-avatar').length > 0 || $el.text().includes('@');
    });

    if (debug) console.log('[Sponsors] Found streamer links:', streamerLinks.length);

    return streamerLinks.map((i, el) => {
      const $el = $(el);
      const avatar = $el.find('.streamer-avatar img, img').first();
      const nicknameEl = $el.find('.streamer-nickname, .nickname, [class*="nick"]').first();
      const handleEl = $el.find('.streamer-handle, .handle, [class*="handle"]').first();

      let name = nicknameEl.find('span').first().text().trim();
      if (!name) name = nicknameEl.clone().children().remove().end().text().trim();
      if (!name && $el.text().includes('@')) {
        // Extract from text like "name @handle"
        const text = $el.text().trim();
        const parts = text.split('@');
        name = parts[0].trim();
      }

      let handle = handleEl.text().trim();
      if (!handle && $el.text().includes('@')) {
        const match = $el.text().match(/@[\w.]+/);
        handle = match ? match[0] : '';
      }

      return {
        name: name || 'Unknown',
        handle: handle || '',
        href: $el.attr('href') || '',
        image: avatar.attr('src') || avatar.attr('data-src') || '',
        live: $el.hasClass('live') || avatar.hasClass('live') || $el.find('.live-indicator').length > 0,
        highlight: $el.hasClass('highlight') || $el.hasClass('live')
      };
    }).get();
  };

  // Try to find left/right widgets
  let leftWidget = null, rightWidget = null;

  for (const sel of widgetSelectors) {
    const widgets = $(sel);
    if (widgets.length >= 2) {
      leftWidget = widgets.first();
      rightWidget = widgets.last();
      break;
    } else if (widgets.length === 1) {
      const id = widgets.attr('id') || '';
      const cls = widgets.attr('class') || '';
      if (id.includes('left') || cls.includes('left') || widgets.prevAll().length < widgets.nextAll().length) {
        leftWidget = widgets;
      } else {
        rightWidget = widgets;
      }
    }
  }

  // Fallback: try to find any two distinct widget areas
  if (!leftWidget || !rightWidget) {
    const allWidgets = $('[id*="widget"], .widget, [class*="sponsor"]').filter((i, el) => {
      return $(el).find('a[href*="tiktok"], a[href*="twitch"]').length > 0;
    });
    if (allWidgets.length >= 2) {
      leftWidget = allWidgets.first();
      rightWidget = allWidgets.last();
    }
  }

  const left = parseWidget(leftWidget);
  const right = parseWidget(rightWidget);

  if (debug) {
    console.log('[Sponsors] Left count:', left.length, 'Right count:', right.length);
    console.log('[Sponsors] Left:', JSON.stringify(left));
    console.log('[Sponsors] Right:', JSON.stringify(right));
  }

  const data = {
    left,
    right,
    lastUpdated: new Date().toISOString(),
    debug: debug ? { leftCount: left.length, rightCount: right.length } : undefined
  };

  const targetCache = debug ? sponsorsDebugCache : sponsorsCache;
  targetCache.data = data;
  targetCache.expires = now + 60000; // 60s cache
  return data;
}

app.get('/api/sponsors', async (req, res) => {
  try {
    const debug = req.query.debug === '1';
    const data = await fetchSponsors(debug);
    res.json(data);
  } catch (e) {
    console.error('[Sponsors] fetch failed:', e);
    res.status(500).json({ error: 'Failed to fetch sponsors', details: e.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Key validation service running on port ${PORT}`);
});

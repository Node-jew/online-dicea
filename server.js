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

async function fetchSponsors() {
  const now = Date.now();
  if (sponsorsCache.data && now < sponsorsCache.expires) return sponsorsCache.data;

  const res = await fetch('https://www.online-dice.com/roll-color-dice/4/');
  const html = await res.text();
  const $ = cheerio.load(html);

  const parseWidget = (id) => {
    const widget = $(`#${id}`);
    if (!widget.length) return [];
    return widget.find('a.streamer').map((i, el) => {
      const $el = $(el);
      const avatar = $el.find('.streamer-avatar img');
      return {
        name: $el.find('.streamer-nickname span').first().text().trim(),
        handle: $el.find('.streamer-handle').text().trim(),
        href: $el.attr('href'),
        image: avatar.attr('src'),
        live: $el.hasClass('live') || avatar.hasClass('live'),
        highlight: $el.hasClass('highlight')
      };
    }).get();
  };

  const data = {
    left: parseWidget('streamer-widget-left'),
    right: parseWidget('streamer-widget-right'),
    lastUpdated: new Date().toISOString()
  };

  sponsorsCache = { data, expires: now + 60000 }; // 60s cache
  return data;
}

app.get('/api/sponsors', async (req, res) => {
  try {
    const data = await fetchSponsors();
    res.json(data);
  } catch (e) {
    console.error('[Sponsors] fetch failed:', e);
    res.status(500).json({ error: 'Failed to fetch sponsors' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Key validation service running on port ${PORT}`);
});

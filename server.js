const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const cheerio = require('cheerio');
const { createServer } = require('http');
const { Server } = require('socket.io');

const app = express();

app.use(cors());
app.use(express.json());

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

// Add valid keys here — never exposed to the browser
const VALID_KEYS = new Set([
  'mamukavarbozo',
  'kutuylapia',
  'nanetavarbiwo',
  // 'ANOTHER-KEY-HERE',
]);

// HWID storage: key -> hwid
const KEY_HWID = new Map();

app.post('/validate-key', (req, res) => {
  const { key, hwid } = req.body || {};
  if (!key) {
    return res.status(400).json({ valid: false, error: 'No key provided' });
  }
  const cleanKey = key.trim();
  if (!VALID_KEYS.has(cleanKey)) {
    return res.json({ valid: false, error: 'Invalid key' });
  }
  
  // Check HWID
  const existingHwid = KEY_HWID.get(cleanKey);
  if (existingHwid && existingHwid !== hwid) {
    return res.json({ valid: false, error: 'Key already used on another device' });
  }
  
  // Bind HWID on first use
  if (!existingHwid && hwid) {
    KEY_HWID.set(cleanKey, hwid);
  }
  
  res.json({ valid: true });
});

// Optional: admin endpoint to reset HWID for a key
app.post('/admin/reset-hwid', (req, res) => {
  const { key, adminSecret } = req.body || {};
  if (adminSecret !== 'YOUR_ADMIN_SECRET') {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (key && KEY_HWID.has(key)) {
    KEY_HWID.delete(key);
    return res.json({ success: true, message: 'HWID reset' });
  }
  res.json({ success: false, message: 'Key not found' });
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

  // Try multiple text extraction services to bypass Cloudflare
  let html, isJina = false, jinaText = '';
  
  // Multiple text extraction services (some may work without auth)
  const services = [
    // r.jina.ai direct with target URL
    'https://r.jina.ai/http://www.online-dice.com/roll-color-dice/4/',
    'https://r.jina.ai/https://www.online-dice.com/roll-color-dice/4/',
    // textise dot iitty via jina.ai (textise dot iitty = textise dot iitty)
    'https://r.jina.ai/http://textise dot iitty.com/https://www.online-dice.com/roll-color-dice/4/',
    'https://r.jina.ai/https://textise dot iitty.com/https://www.online-dice.com/roll-color-dice/4/',
    // textise dot iitty direct
    'http://textise dot iitty.com/https://www.online-dice.com/roll-color-dice/4/',
    'https://textise dot iitty.com/https://www.online-dice.com/roll-color-dice/4/',
    // r.jina.ai with textise dot iitty
    'https://r.jina.ai/http://r.jina.ai/http://textise dot iitty.com',
    // Bing cache via jina.ai
    'https://r.jina.ai/http://cc.bingj.com/cache.aspx?d=503-1405-2025&u=www.online-dice.com/roll-color-dice/4/',
  ];
  
  for (const svc of services) {
    try {
      console.log('[Sponsors] Trying:', svc);
      const res = await fetch(svc);
      const text = await res.text();
      console.log('[Sponsors] Response preview:', text.slice(0, 300));
      if (text && text.length > 1000 && !text.includes('Just a moment') && !text.includes('AuthenticationRequiredError')) {
        jinaText = text;
        isJina = true;
        console.log('[Sponsors] Success with:', svc, 'length:', text.length);
        break;
      } else {
        console.log('[Sponsors] Failed:', svc, 'length:', text.length, 'has challenge:', text.includes('Just a moment') || text.includes('AuthenticationRequiredError'));
      }
    } catch (e) {
      console.log('[Sponsors] Error with', svc, ':', e.message);
    }
  }
  
  let $;
  if (isJina) {
    $ = null;
  } else {
    // Fallback to direct with headers
    console.log('[Sponsors] All text services failed, trying direct...');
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
    $ = cheerio.load(html);
  }

  // Debug: log what widgets exist
  if (debug) {
    if ($) {
      console.log('[Sponsors] Page title:', $('title').text());
      console.log('[Sponsors] All widget IDs:', $('[id*="widget"]').map((i, el) => $(el).attr('id')).get());
      console.log('[Sponsors] All streamer links:', $('a[href*="tiktok"], a[href*="twitch"]').map((i, el) => ({ class: $(el).attr('class'), href: $(el).attr('href') })).get());
    } else {
      console.log('[Sponsors] Jina text length:', jinaText.length);
      console.log('[Sponsors] Jina preview:', jinaText.slice(0, 2000));
    }
  }

  // Parse jina.ai markdown if no Cheerio
  let left = [], right = [];
  if (!$ && jinaText) {
    const lines = jinaText.split('\n');
    let inLeft = false, inRight = false;
    
    for (const line of lines) {
      const l = line.toLowerCase();
      if (l.includes('trusted sponsors') || l.includes('left')) { inLeft = true; inRight = false; }
      if (l.includes('right') && l.includes('sponsor')) { inRight = true; inLeft = false; }
      
      const linkMatch = line.match(/\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/);
      const imgMatch = line.match(/!\[[^\]]*\]\((https?:\/\/[^\)]+)\)/);
      const handleMatch = line.match(/@[\w.]+/);
      
      if (linkMatch && (handleMatch || imgMatch)) {
        const name = linkMatch[1].trim();
        const href = linkMatch[2].trim();
        const handle = handleMatch ? handleMatch[0] : '';
        const image = imgMatch ? imgMatch[1] : '';
        const live = line.toLowerCase().includes('live');
        const highlight = line.toLowerCase().includes('highlight') || live;
        
        const entry = { name, handle, href, image, live, highlight };
        if (inLeft) left.push(entry);
        else if (inRight) right.push(entry);
        else left.push(entry);
      }
    }
    
    if (debug) console.log('[Sponsors] Jina parsed - Left:', left.length, 'Right:', right.length);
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

  // Try to find left/right widgets (Cheerio only)
  let leftWidget = null, rightWidget = null;

  if ($) {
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
  }

  // Use jina.ai parsed data if available, otherwise Cheerio
  let finalLeft = left.length > 0 ? left : (leftWidget ? parseWidget(leftWidget) : []);
  let finalRight = right.length > 0 ? right : (rightWidget ? parseWidget(rightWidget) : []);

  if (debug) {
    console.log('[Sponsors] Left count:', finalLeft.length, 'Right count:', finalRight.length);
    console.log('[Sponsors] Left:', JSON.stringify(finalLeft));
    console.log('[Sponsors] Right:', JSON.stringify(finalRight));
  }

  const data = {
    left: finalLeft,
    right: finalRight,
    lastUpdated: new Date().toISOString(),
    debug: debug ? { leftCount: finalLeft.length, rightCount: finalRight.length } : undefined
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

// ---------- REMOTE EXCLUSION CONTROL ----------
const rooms = new Map(); // roomId -> { colors: string[] }
const roomExclusions = new Map(); // roomId -> Set<string>

io.on('connection', (socket) => {
  socket.on('join-room', ({ room, role }) => {
    if (!room) return;
    socket.join(room);
    if (!rooms.has(room)) rooms.set(room, { colors: [] });
    if (!roomExclusions.has(room)) roomExclusions.set(room, new Set());
    socket.emit('room-colors', { colors: rooms.get(room).colors });
    socket.emit('exclusions-updated', { excluded: Array.from(roomExclusions.get(room)) });
  });

  socket.on('set-colors', ({ room, colors }) => {
    if (!room || !Array.isArray(colors)) return;
    const r = rooms.get(room) || { colors: [] };
    rooms.set(room, r);
    r.colors = colors;
    io.to(room).emit('dice-colors', { colors });
  });

  socket.on('set-exclusions', ({ room, excluded }) => {
    if (!room || !Array.isArray(excluded)) return;
    roomExclusions.set(room, new Set(excluded));
    io.to(room).emit('exclusions-updated', { excluded });
  });
});

// HTTP fallback endpoints
app.get('/api/room-colors', (req, res) => {
  const { room } = req.query;
  const r = rooms.get(room);
  res.json({ success: true, colors: r ? r.colors : [] });
});

app.post('/api/set-colors', (req, res) => {
  const { room, colors } = req.body || {};
  if (!room || !Array.isArray(colors)) return res.status(400).json({ success: false });
  const r = rooms.get(room) || { colors: [] };
  rooms.set(room, r);
  r.colors = colors;
  io.to(room).emit('dice-colors', { colors });
  res.json({ success: true });
});

app.get('/api/get-exclusions', (req, res) => {
  const { room } = req.query;
  const s = roomExclusions.get(room);
  res.json({ success: true, excluded: s ? Array.from(s) : [] });
});

app.post('/api/set-exclusions', (req, res) => {
  const { room, excluded } = req.body || {};
  if (!room || !Array.isArray(excluded)) return res.status(400).json({ success: false });
  roomExclusions.set(room, new Set(excluded));
  io.to(room).emit('exclusions-updated', { excluded });
  res.json({ success: true });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`Dice remote server running on port ${PORT}`);
});

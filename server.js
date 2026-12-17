const express = require('express');
const cors = require('cors');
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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Key validation service running on port ${PORT}`);
});

